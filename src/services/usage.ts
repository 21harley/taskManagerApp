import { getUsage, hasUsagePermission, isUsageStatsAvailable } from '../../modules/usage-stats';
import * as misc from '../db/repos/misc';
import * as timeRepo from '../db/repos/time';
import { addDays, dayKey, startOfDay } from '../lib/dates';

export { hasUsagePermission, isUsageStatsAvailable, openUsageSettings } from '../../modules/usage-stats';

export function usageReady(): boolean {
  return isUsageStatsAvailable && hasUsagePermission();
}

let lastFullSnapshot = 0;
const FULL_SNAPSHOT_EVERY_MS = 10 * 60 * 1000;

/**
 * Guarda el histórico diario de los últimos `days` días (incluido hoy).
 * Android conserva el detalle de eventos solo unos días, por eso se guarda una copia propia.
 * Las capturas de varios días se limitan a una cada 10 minutos; hoy se actualiza siempre.
 */
export async function snapshotUsage(days = 7): Promise<void> {
  if (!usageReady()) return;
  if (days > 1) {
    if (Date.now() - lastFullSnapshot < FULL_SNAPSHOT_EVERY_MS) days = 1;
    else lastFullSnapshot = Date.now();
  }
  const today = startOfDay(Date.now());
  for (let i = 0; i < days; i++) {
    const start = addDays(today, -i);
    const end = addDays(start, 1);
    const apps = await getUsage(start, Math.min(end.getTime(), Date.now()));
    // Un día antiguo sin eventos significa que Android ya los borró: se conserva lo guardado.
    if (apps.length === 0 && i > 0) continue;
    await misc.saveDailyUsage(
      dayKey(start),
      apps.map((a) => ({ packageName: a.packageName, appName: a.appName, seconds: a.totalMs / 1000 }))
    );
  }
}

export type TaskUsage = {
  itemId: string;
  title: string;
  taskSeconds: number;
  phoneSeconds: number;
  distractingSeconds: number;
  topApps: { appName: string; seconds: number; distracting: boolean }[];
};

/**
 * Cruza el registro del cronómetro con el uso del teléfono: cuánto se usó el teléfono
 * (y las apps distractoras) mientras corría cada tarea.
 */
export async function usageDuringTasks(start: number, end: number): Promise<TaskUsage[]> {
  if (!usageReady()) return [];
  const entries = (await timeRepo.listTimeInRange(start, end)).filter((e) => e.seconds > 0);
  const distracting = await misc.listDistracting();
  const byItem = new Map<string, TaskUsage & { apps: Map<string, { appName: string; seconds: number; distracting: boolean }> }>();

  for (const e of entries) {
    const from = e.startAt;
    const to = e.endAt ?? Date.now();
    const apps = await getUsage(from, to);
    let acc = byItem.get(e.itemId);
    if (!acc) {
      acc = { itemId: e.itemId, title: e.title, taskSeconds: 0, phoneSeconds: 0, distractingSeconds: 0, topApps: [], apps: new Map() };
      byItem.set(e.itemId, acc);
    }
    acc.taskSeconds += e.seconds;
    for (const a of apps) {
      const s = a.totalMs / 1000;
      const isD = distracting.has(a.packageName);
      acc.phoneSeconds += s;
      if (isD) acc.distractingSeconds += s;
      const prev = acc.apps.get(a.packageName) ?? { appName: a.appName, seconds: 0, distracting: isD };
      prev.seconds += s;
      acc.apps.set(a.packageName, prev);
    }
  }

  return [...byItem.values()]
    .map(({ apps, ...rest }) => ({
      ...rest,
      topApps: [...apps.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 3),
    }))
    .sort((a, b) => b.taskSeconds - a.taskSeconds);
}
