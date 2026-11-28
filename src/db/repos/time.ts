import { getDb } from '../database';
import type { TimeEntry } from '../types';
import { newId } from '../../lib/ids';

type Row = {
  id: string;
  item_id: string;
  start_at: number;
  end_at: number | null;
  seconds: number;
  source: TimeEntry['source'];
};

const map = (r: Row): TimeEntry => ({
  id: r.id,
  itemId: r.item_id,
  startAt: r.start_at,
  endAt: r.end_at,
  seconds: r.seconds,
  source: r.source,
});

export async function getRunningTimer(): Promise<TimeEntry | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM time_entries WHERE end_at IS NULL LIMIT 1');
  return r ? map(r) : null;
}

/** Detiene el cronómetro activo (si existe). */
export async function stopTimer(at = Date.now()): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'UPDATE time_entries SET end_at = ?, seconds = CAST((? - start_at) / 1000 AS INTEGER) WHERE end_at IS NULL',
    at,
    at
  );
}

/** Inicia el cronómetro de una tarea. Solo puede haber uno activo. */
export async function startTimer(itemId: string): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await stopTimer(now);
    await db.runAsync(
      "INSERT INTO time_entries (id, item_id, start_at, end_at, seconds, source) VALUES (?, ?, ?, NULL, 0, 'timer')",
      newId(),
      itemId,
      now
    );
  });
}

export async function addManualTime(itemId: string, startAt: number, seconds: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "INSERT INTO time_entries (id, item_id, start_at, end_at, seconds, source) VALUES (?, ?, ?, ?, ?, 'manual')",
    newId(),
    itemId,
    startAt,
    startAt + seconds * 1000,
    Math.round(seconds)
  );
}

export async function deleteTimeEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM time_entries WHERE id = ?', id);
}

export async function listTimeForItem(itemId: string): Promise<TimeEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    'SELECT * FROM time_entries WHERE item_id = ? ORDER BY start_at DESC',
    itemId
  );
  return rows.map(map);
}

/** Segundos registrados por tarea (incluye el cronómetro en curso). */
export async function secondsByItem(itemIds: string[]): Promise<Record<string, number>> {
  if (itemIds.length === 0) return {};
  const db = await getDb();
  const now = Date.now();
  const rows = await db.getAllAsync<{ item_id: string; s: number }>(
    `SELECT item_id, SUM(CASE WHEN end_at IS NULL THEN (? - start_at) / 1000 ELSE seconds END) AS s
     FROM time_entries WHERE item_id IN (${itemIds.map(() => '?').join(',')}) GROUP BY item_id`,
    now,
    ...itemIds
  );
  return Object.fromEntries(rows.map((r) => [r.item_id, Math.round(r.s)]));
}

/** Entradas de tiempo que empiezan en [start, end), con la categoría de su tarea. */
export async function listTimeInRange(
  start: number,
  end: number
): Promise<(TimeEntry & { categoryId: string | null; title: string })[]> {
  const db = await getDb();
  const now = Date.now();
  const rows = await db.getAllAsync<Row & { category_id: string | null; title: string }>(
    `SELECT t.id, t.item_id, t.start_at, t.end_at, t.source,
            CASE WHEN t.end_at IS NULL THEN CAST((? - t.start_at) / 1000 AS INTEGER) ELSE t.seconds END AS seconds,
            i.category_id, i.title
     FROM time_entries t JOIN items i ON i.id = t.item_id
     WHERE t.start_at >= ? AND t.start_at < ? ORDER BY t.start_at`,
    now,
    start,
    end
  );
  return rows.map((r) => ({ ...map(r), categoryId: r.category_id, title: r.title }));
}
