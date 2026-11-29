import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar';
import * as Network from 'expo-network';
import type { Item } from '../db/types';
import * as itemsRepo from '../db/repos/items';
import * as misc from '../db/repos/misc';
import type { Settings } from '../db/repos/misc';
import { formatTime, hhmm, MIN } from '../lib/dates';
import { shortCode } from '../lib/ids';
import { emitChange } from '../lib/events';
import { getNotificationState } from './notifications';

export type WritableCalendar = {
  id: string;
  title: string;
  account: string;
  isGoogle: boolean;
  isPrimary: boolean;
};

export async function hasCalendarPermission(): Promise<boolean> {
  return (await Calendar.getCalendarPermissions()).granted;
}

export async function requestCalendarPermission(): Promise<boolean> {
  return (await Calendar.requestCalendarPermissions()).granted;
}

/** Calendarios donde la app puede escribir. Los de Google aparecen primero. */
export async function listWritableCalendars(): Promise<WritableCalendar[]> {
  if (!(await hasCalendarPermission())) return [];
  const cals = await Calendar.getCalendars();
  return cals
    .filter((c) => c.allowsModifications)
    .map((c) => ({
      id: c.id,
      title: c.title,
      account: c.ownerAccount ?? c.source?.name ?? '',
      // En Android el tipo de cuenta de Google es "com.google".
      isGoogle: c.source?.type === 'com.google' || /@gmail\.com$|@googlemail\.com$/.test(c.ownerAccount ?? ''),
      isPrimary: c.isPrimary ?? false,
    }))
    .sort((a, b) => Number(b.isGoogle) - Number(a.isGoogle) || Number(b.isPrimary) - Number(a.isPrimary));
}

/** Decide, al guardar, si el elemento necesita respaldo en el calendario. */
export async function shouldBackup(item: Item, settings: Settings): Promise<boolean> {
  if (item.status !== 'pending' || item.startAt <= Date.now()) return false;
  if (settings.calendarBackup === 'never') return false;
  if (settings.calendarBackup === 'always' || item.backupCalendar) return true;
  return !(await getNotificationState()).reliable;
}

export function eventCode(item: Item): string {
  return `GT-${hhmm(item.startAt)}-${shortCode(item.id)}`;
}

/** Evento único, sin repeticiones y sin el contenido real de la tarea. */
function eventDetails(item: Item) {
  const what = item.kind === 'task' ? 'tarea' : 'evento';
  const What = item.kind === 'task' ? 'Tarea' : 'Evento';
  const link = `gestortiempo://tarea/${item.id}`;
  return {
    title: `[${eventCode(item)}] Abrir app: ${what} pendiente (${formatTime(item.startAt)})`,
    notes: `Abrir Gestor de Tiempo. ${What} pendiente.\n${link}`,
    url: link,
    startDate: new Date(item.startAt),
    endDate: new Date(item.startAt + 15 * MIN),
    alarms: [{ relativeOffset: -item.remindBeforeMin }],
    recurrenceRule: null,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

async function isOnline(): Promise<boolean> {
  try {
    const s = await Network.getNetworkStateAsync();
    return !!s.isConnected && s.isInternetReachable !== false;
  } catch {
    return false;
  }
}

async function upsertEvent(item: Item, calendarId: string) {
  const details = eventDetails(item);
  const link = await misc.getCalendarLink(item.id);
  if (link) {
    try {
      const ev = await Calendar.ExpoCalendarEvent.get(link.eventId);
      await ev.update(details);
      await misc.setCalendarLink({ ...link, code: eventCode(item), syncedAt: Date.now() });
      return;
    } catch {
      // El evento ya no existe (borrado a mano o en otro calendario): se crea de nuevo.
    }
  }
  const cal = await Calendar.ExpoCalendar.get(calendarId);
  const ev = await cal.createEvent(details);
  await misc.setCalendarLink({
    itemId: item.id,
    eventId: ev.id,
    calendarId,
    code: eventCode(item),
    syncedAt: Date.now(),
  });
}

async function deleteEvent(itemId: string) {
  const link = await misc.getCalendarLink(itemId);
  if (!link) return;
  try {
    const ev = await Calendar.ExpoCalendarEvent.get(link.eventId);
    await ev.delete();
  } catch {
    // Ya no existe: nada que borrar.
  }
  await misc.deleteCalendarLink(itemId);
}

export type ExternalEvent = {
  id: string;
  title: string;
  startAt: number;
  endAt: number;
  allDay: boolean;
  color?: string;
  calendar: string;
};

const BACKUP_PREFIX = '[GT-';

/**
 * Eventos de los calendarios del teléfono (Google, etc.) en el rango, solo lectura.
 * Se excluyen los eventos de respaldo que crea esta app.
 */
export async function listExternalEvents(from: number, to: number): Promise<ExternalEvent[]> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return [];
  if (!(await hasCalendarPermission())) return [];
  const cals = (await Calendar.getCalendars()).filter((c) => c.isVisible !== false);
  if (cals.length === 0) return [];
  const byId = new Map(cals.map((c) => [c.id, c]));
  const events = await Calendar.listEvents(cals.map((c) => c.id), new Date(from), new Date(to));
  return events
    .filter((e) => !(e.title ?? '').startsWith(BACKUP_PREFIX))
    .map((e) => {
      const cal = byId.get(e.calendarId);
      return {
        id: e.id,
        title: e.title || '(Sin título)',
        startAt: new Date(e.startDate).getTime(),
        endAt: new Date(e.endDate).getTime(),
        allDay: !!e.allDay,
        color: cal?.color,
        calendar: cal?.title ?? '',
      };
    })
    .sort((a, b) => a.startAt - b.startAt);
}

/**
 * Activa el respaldo "Siempre" y envía a la lista temporal todas las tareas y eventos
 * pendientes a futuro. Se procesa enseguida si hay internet.
 */
export async function sendAllToCalendar(): Promise<SyncResult & { queued: number }> {
  await misc.setSetting('calendarBackup', 'always');
  const pending = await itemsRepo.listPendingFuture(Date.now());
  for (const item of pending) await misc.enqueue(item.id, 'upsert');
  const r = await processQueue();
  return { ...r, queued: pending.length };
}

export function describeSync(r: SyncResult): string {
  if (r.skipped === 'offline') return 'Sin conexión. Se enviará al recuperar internet.';
  if (r.skipped === 'noPermission') return 'Falta el permiso de calendario.';
  if (r.skipped === 'noCalendar') return 'No hay un calendario de Google con escritura. Agrega tu cuenta en el teléfono.';
  if (r.processed === 0 && r.failed === 0) return 'Todo está al día.';
  return `Enviados: ${r.processed}.${r.failed ? ` Con error: ${r.failed}.` : ''}`;
}

let running: Promise<SyncResult> | null = null;

export type SyncResult = { processed: number; failed: number; skipped?: 'offline' | 'noPermission' | 'noCalendar' };

/**
 * Procesa la lista temporal. Solo actúa con conexión: sin internet todo queda en cola
 * y se reintenta al reconectar, al abrir la app o en segundo plano.
 */
export function processQueue(): Promise<SyncResult> {
  if (!running) {
    running = doProcess().finally(() => {
      running = null;
    });
  }
  return running;
}

async function doProcess(): Promise<SyncResult> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return { processed: 0, failed: 0 };
  const queue = await misc.listQueue();
  if (queue.length === 0) return { processed: 0, failed: 0 };
  if (!(await isOnline())) return { processed: 0, failed: 0, skipped: 'offline' };
  if (!(await hasCalendarPermission())) return { processed: 0, failed: 0, skipped: 'noPermission' };
  const settings = await misc.getSettings();
  if (!settings.calendarId) {
    // Sin elección del usuario: se usa el primer calendario de Google con escritura.
    const first = (await listWritableCalendars())[0];
    if (!first) return { processed: 0, failed: 0, skipped: 'noCalendar' };
    settings.calendarId = first.id;
    await misc.setSetting('calendarId', first.id);
  }
  const calendarId = settings.calendarId;

  let processed = 0;
  let failed = 0;
  for (const q of queue) {
    try {
      const item = await itemsRepo.getItem(q.itemId);
      const stillNeeded = q.op === 'upsert' && item && item.status === 'pending' && item.startAt > Date.now();
      if (stillNeeded) await upsertEvent(item, calendarId);
      else await deleteEvent(q.itemId);
      await misc.dequeue(q.id);
      processed++;
    } catch (e) {
      failed++;
      await misc.markQueueError(q.id, e instanceof Error ? e.message : String(e));
    }
  }
  emitChange();
  return { processed, failed };
}
