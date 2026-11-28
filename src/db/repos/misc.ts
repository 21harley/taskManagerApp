import { getDb } from '../database';
import type { CalendarLink, Category, QueueEntry } from '../types';
import { newId } from '../../lib/ids';

// ---------- Categorías ----------

export async function listCategories(kind?: Category['kind']): Promise<Category[]> {
  const db = await getDb();
  return kind
    ? db.getAllAsync<Category>('SELECT * FROM categories WHERE kind = ? ORDER BY name', kind)
    : db.getAllAsync<Category>('SELECT * FROM categories ORDER BY kind, name');
}

export async function addCategory(name: string, color: string, kind: Category['kind']): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO categories (id, name, color, kind) VALUES (?, ?, ?, ?)', newId(), name.trim(), color, kind);
}

export async function deleteCategory(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM categories WHERE id = ?', id);
}

// ---------- Ajustes ----------

export type Settings = {
  currency: string;
  /** 'never' | 'whenNeeded' | 'always': cuándo respaldar en Google Calendar. */
  calendarBackup: 'never' | 'whenNeeded' | 'always';
  calendarId: string | null;
  /** Usa setAlarmClock (no se retrasa por ahorro de batería). */
  preciseAlarms: boolean;
  biometricLock: boolean;
  dayReviewHour: number;
  onboardingDone: boolean;
  lastDayReview: string | null;
};

const DEFAULTS: Settings = {
  currency: 'USD',
  calendarBackup: 'whenNeeded',
  calendarId: null,
  preciseAlarms: false,
  biometricLock: false,
  dayReviewHour: 21,
  onboardingDone: false,
  lastDayReview: null,
};

export async function getSettings(): Promise<Settings> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      // valor corrupto: se ignora y queda el predeterminado
    }
  }
  return out as Settings;
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    JSON.stringify(value)
  );
}

// ---------- Cola de sincronización con el calendario ----------

type QueueRow = {
  id: number;
  item_id: string;
  op: QueueEntry['op'];
  status: QueueEntry['status'];
  attempts: number;
  last_error: string | null;
  created_at: number;
  updated_at: number;
};

const mapQueue = (r: QueueRow): QueueEntry => ({
  id: r.id,
  itemId: r.item_id,
  op: r.op,
  status: r.status,
  attempts: r.attempts,
  lastError: r.last_error,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Encola una operación; reemplaza cualquier operación previa del mismo elemento. */
export async function enqueue(itemId: string, op: QueueEntry['op']): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM sync_queue WHERE item_id = ?', itemId);
    await db.runAsync(
      "INSERT INTO sync_queue (item_id, op, status, attempts, created_at, updated_at) VALUES (?, ?, 'pending', 0, ?, ?)",
      itemId,
      op,
      now,
      now
    );
  });
}

export async function listQueue(): Promise<QueueEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<QueueRow>('SELECT * FROM sync_queue ORDER BY id');
  return rows.map(mapQueue);
}

export async function dequeue(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM sync_queue WHERE id = ?', id);
}

export async function markQueueError(id: number, error: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "UPDATE sync_queue SET status = 'error', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?",
    error.slice(0, 500),
    Date.now(),
    id
  );
}

export async function clearQueue(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM sync_queue');
}

// ---------- Vínculos con eventos del calendario ----------

export async function getCalendarLink(itemId: string): Promise<CalendarLink | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ item_id: string; event_id: string; calendar_id: string; code: string; synced_at: number }>(
    'SELECT * FROM calendar_links WHERE item_id = ?',
    itemId
  );
  return r ? { itemId: r.item_id, eventId: r.event_id, calendarId: r.calendar_id, code: r.code, syncedAt: r.synced_at } : null;
}

export async function setCalendarLink(link: CalendarLink): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO calendar_links (item_id, event_id, calendar_id, code, synced_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(item_id) DO UPDATE SET event_id = excluded.event_id, calendar_id = excluded.calendar_id,
       code = excluded.code, synced_at = excluded.synced_at`,
    link.itemId,
    link.eventId,
    link.calendarId,
    link.code,
    link.syncedAt
  );
}

export async function deleteCalendarLink(itemId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM calendar_links WHERE item_id = ?', itemId);
}

// ---------- Uso de apps ----------

export async function saveDailyUsage(date: string, apps: { packageName: string; appName: string; seconds: number }[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM app_usage_daily WHERE date = ?', date);
    for (const a of apps) {
      await db.runAsync(
        'INSERT INTO app_usage_daily (date, package, app_name, seconds) VALUES (?, ?, ?, ?)',
        date,
        a.packageName,
        a.appName,
        Math.round(a.seconds)
      );
    }
  });
}

export async function usageInRange(fromKey: string, toKeyExclusive: string) {
  const db = await getDb();
  return db.getAllAsync<{ package: string; app_name: string; seconds: number; distracting: number | null }>(
    `SELECT u.package, MAX(u.app_name) AS app_name, SUM(u.seconds) AS seconds, f.distracting
     FROM app_usage_daily u LEFT JOIN app_flags f ON f.package = u.package
     WHERE u.date >= ? AND u.date < ? GROUP BY u.package ORDER BY seconds DESC`,
    fromKey,
    toKeyExclusive
  );
}

export async function listDistracting(): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ package: string }>('SELECT package FROM app_flags WHERE distracting = 1');
  return new Set(rows.map((r) => r.package));
}

export async function setDistracting(pkg: string, distracting: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO app_flags (package, distracting) VALUES (?, ?) ON CONFLICT(package) DO UPDATE SET distracting = excluded.distracting',
    pkg,
    distracting ? 1 : 0
  );
}
