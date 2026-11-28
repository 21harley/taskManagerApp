import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { Item, MoneyEntry } from '../db/types';
import * as itemsRepo from '../db/repos/items';
import * as moneyRepo from '../db/repos/money';
import { getSettings } from '../db/repos/misc';
import { DAY, formatTime, MIN } from '../lib/dates';
import { formatMoney } from '../lib/money';

export const CHANNEL_ID = 'recordatorios';
export const CATEGORY_ITEM = 'tarea';
export const ACTION_DONE = 'completar';
export const ACTION_SNOOZE = 'posponer';
const SNOOZE_MIN = 10;
// Android limita las alarmas por app (~500): se programan solo las próximas.
const MAX_SCHEDULED = 200;
const HORIZON_MS = 30 * DAY;

export type NotificationData =
  | { type: 'item'; itemId: string }
  | { type: 'money'; entryId: string }
  | { type: 'dayReview' };

export async function setupNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Recordatorios de tareas y eventos',
      importance: Notifications.AndroidImportance.HIGH,
      // En pantalla bloqueada se oculta el contenido si el usuario lo tiene configurado así.
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      vibrationPattern: [0, 250, 250, 250],
    });
  }

  await Notifications.setNotificationCategoryAsync(CATEGORY_ITEM, [
    { identifier: ACTION_DONE, buttonTitle: 'Completar', options: { opensAppToForeground: true } },
    // Abre la app para que el JS procese la acción aunque estuviera cerrada.
    { identifier: ACTION_SNOOZE, buttonTitle: `Posponer ${SNOOZE_MIN} min`, options: { opensAppToForeground: true } },
  ]);
}

export type NotificationState = {
  granted: boolean;
  canAskAgain: boolean;
  exactAlarms: boolean;
  /** true si las notificaciones locales son fiables (permiso + alarmas exactas). */
  reliable: boolean;
};

export async function getNotificationState(): Promise<NotificationState> {
  const perm = await Notifications.getPermissionsAsync();
  let exactAlarms = true;
  if (Platform.OS === 'android') {
    try {
      exactAlarms = (await Notifications.getExactAlarmPermissionsAsync()).granted;
    } catch {
      exactAlarms = false;
    }
  }
  return { granted: perm.granted, canAskAgain: perm.canAskAgain, exactAlarms, reliable: perm.granted && exactAlarms };
}

export async function requestNotificationPermission(): Promise<boolean> {
  const r = await Notifications.requestPermissionsAsync();
  return r.granted;
}

/** Abre la pantalla del sistema; el resultado se lee de nuevo al volver a la app. */
export function requestExactAlarms(): void {
  Notifications.requestExactAlarmPermissionsAsync().catch(() => {});
}

function triggerTime(item: Item): number {
  return item.startAt - item.remindBeforeMin * MIN;
}

async function delivery(): Promise<Notifications.NotificationDelivery> {
  const s = await getSettings();
  return s.preciseAlarms ? 'alarmClock' : 'bestEffort';
}

async function cancel(id: string | null) {
  if (id) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}

/** Programa (o reprograma) el aviso de un elemento. */
export async function scheduleItem(item: Item, mode?: Notifications.NotificationDelivery): Promise<void> {
  await cancel(item.notificationId);
  const at = triggerTime(item);
  if (item.status !== 'pending' || at <= Date.now() + 2000 || at > Date.now() + HORIZON_MS) {
    if (item.notificationId) await itemsRepo.setNotificationId(item.id, null);
    return;
  }
  const kind = item.kind === 'task' ? 'Tarea' : 'Evento';
  const when = item.remindBeforeMin > 0 ? ` · en ${item.remindBeforeMin} min` : '';
  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `${kind}: ${item.title}`,
        body: `${formatTime(item.startAt)}${when}`,
        data: { type: 'item', itemId: item.id } satisfies NotificationData,
        categoryIdentifier: CATEGORY_ITEM,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: CHANNEL_ID,
        delivery: mode ?? (await delivery()),
      },
    });
    await itemsRepo.setNotificationId(item.id, id);
  } catch (e) {
    console.warn('No se pudo programar la notificación', e);
    await itemsRepo.setNotificationId(item.id, null);
  }
}

export async function cancelItem(item: Pick<Item, 'id' | 'notificationId'>): Promise<void> {
  await cancel(item.notificationId);
  if (item.notificationId) await itemsRepo.setNotificationId(item.id, null);
}

export async function snoozeItem(itemId: string): Promise<void> {
  const item = await itemsRepo.getItem(itemId);
  if (!item || item.status !== 'pending') return;
  await cancel(item.notificationId);
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: `Tarea: ${item.title}`,
      body: 'Recordatorio pospuesto',
      data: { type: 'item', itemId: item.id } satisfies NotificationData,
      categoryIdentifier: CATEGORY_ITEM,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: Date.now() + SNOOZE_MIN * MIN,
      channelId: CHANNEL_ID,
      delivery: await delivery(),
    },
  });
  await itemsRepo.setNotificationId(item.id, id);
}

/** Recordatorio de un gasto fijo pendiente (el día de pago a las 9:00). */
export async function scheduleMoney(entry: MoneyEntry): Promise<void> {
  await cancel(entry.notificationId);
  if (entry.status !== 'pending' || entry.date <= Date.now() || entry.date > Date.now() + HORIZON_MS) {
    if (entry.notificationId) await moneyRepo.setEntryNotification(entry.id, null);
    return;
  }
  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `Pago pendiente: ${entry.concept}`,
        body: formatMoney(entry.amountCents),
        data: { type: 'money', entryId: entry.id } satisfies NotificationData,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: entry.date,
        channelId: CHANNEL_ID,
      },
    });
    await moneyRepo.setEntryNotification(entry.id, id);
  } catch (e) {
    console.warn('No se pudo programar el recordatorio de pago', e);
  }
}

export async function cancelMoney(entry: Pick<MoneyEntry, 'id' | 'notificationId'>): Promise<void> {
  await cancel(entry.notificationId);
  if (entry.notificationId) await moneyRepo.setEntryNotification(entry.id, null);
}

/** Aviso diario para revisar las tareas que quedaron sin marcar. */
async function scheduleDayReview(hour: number) {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Revisa tu día',
      body: 'Marca las tareas logradas y no logradas.',
      data: { type: 'dayReview' } satisfies NotificationData,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute: 0,
      channelId: CHANNEL_ID,
    },
  });
}

/**
 * Reconstruye todas las notificaciones a partir de la base de datos.
 * Se usa al arrancar, al cambiar ajustes y tras restaurar una copia.
 */
export async function rescheduleAll(): Promise<void> {
  const state = await getNotificationState();
  if (!state.granted) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const settings = await getSettings();
  const mode: Notifications.NotificationDelivery = settings.preciseAlarms ? 'alarmClock' : 'bestEffort';
  const now = Date.now();

  const items = (await itemsRepo.listPendingFuture(now)).slice(0, MAX_SCHEDULED);
  for (const it of items) await scheduleItem({ ...it, notificationId: null }, mode);

  const fixed = (await moneyRepo.listEntries('fixed', now, now + HORIZON_MS)).filter(
    (e) => e.status === 'pending'
  );
  const templates = new Map((await moneyRepo.listTemplates()).map((t) => [t.id, t]));
  for (const e of fixed) {
    const t = e.templateId ? templates.get(e.templateId) : undefined;
    if (!t || t.remind) await scheduleMoney({ ...e, notificationId: null });
  }

  await scheduleDayReview(settings.dayReviewHour);
}
