import { getDb } from '../database';
import type { Item, ItemInput, ItemStatus } from '../types';
import { newId } from '../../lib/ids';

type Row = {
  id: string;
  kind: Item['kind'];
  title: string;
  description: string;
  start_at: number;
  end_at: number | null;
  estimated_min: number;
  priority: number;
  status: ItemStatus;
  category_id: string | null;
  remind_before_min: number;
  backup_calendar: number;
  recurrence: Item['recurrence'];
  notification_id: string | null;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
};

function map(r: Row): Item {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    description: r.description,
    startAt: r.start_at,
    endAt: r.end_at,
    estimatedMin: r.estimated_min,
    priority: Math.min(2, Math.max(0, r.priority)) as Item['priority'],
    status: r.status,
    categoryId: r.category_id,
    remindBeforeMin: r.remind_before_min,
    backupCalendar: r.backup_calendar === 1,
    recurrence: r.recurrence,
    notificationId: r.notification_id,
    completedAt: r.completed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function getItem(id: string): Promise<Item | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM items WHERE id = ?', id);
  return r ? map(r) : null;
}

/** Elementos cuyo inicio está en [start, end). */
export async function listItemsInRange(start: number, end: number): Promise<Item[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    'SELECT * FROM items WHERE start_at >= ? AND start_at < ? ORDER BY start_at, priority DESC',
    start,
    end
  );
  return rows.map(map);
}

/** Pendientes con inicio anterior a `before` (atrasadas). */
export async function listOverdue(before: number): Promise<Item[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    "SELECT * FROM items WHERE status = 'pending' AND kind = 'task' AND start_at < ? ORDER BY start_at",
    before
  );
  return rows.map(map);
}

export async function listPendingFuture(from: number): Promise<Item[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    "SELECT * FROM items WHERE status = 'pending' AND start_at >= ? ORDER BY start_at",
    from
  );
  return rows.map(map);
}

export async function insertItem(input: ItemInput, id = newId()): Promise<Item> {
  const db = await getDb();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO items (id, kind, title, description, start_at, end_at, estimated_min, priority,
       status, category_id, remind_before_min, backup_calendar, recurrence, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
    id,
    input.kind,
    input.title.trim(),
    input.description.trim(),
    input.startAt,
    input.endAt,
    input.estimatedMin,
    input.priority,
    input.categoryId,
    input.remindBeforeMin,
    input.backupCalendar ? 1 : 0,
    input.recurrence,
    now,
    now
  );
  return (await getItem(id))!;
}

export async function updateItem(id: string, input: ItemInput): Promise<Item> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE items SET kind = ?, title = ?, description = ?, start_at = ?, end_at = ?, estimated_min = ?,
       priority = ?, category_id = ?, remind_before_min = ?, backup_calendar = ?, recurrence = ?, updated_at = ?
     WHERE id = ?`,
    input.kind,
    input.title.trim(),
    input.description.trim(),
    input.startAt,
    input.endAt,
    input.estimatedMin,
    input.priority,
    input.categoryId,
    input.remindBeforeMin,
    input.backupCalendar ? 1 : 0,
    input.recurrence,
    Date.now(),
    id
  );
  return (await getItem(id))!;
}

export async function setItemStatus(id: string, status: ItemStatus): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.runAsync(
    'UPDATE items SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?',
    status,
    status === 'pending' ? null : now,
    now,
    id
  );
}

export async function moveItem(id: string, startAt: number, endAt: number | null): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "UPDATE items SET start_at = ?, end_at = ?, status = 'pending', completed_at = NULL, updated_at = ? WHERE id = ?",
    startAt,
    endAt,
    Date.now(),
    id
  );
}

export async function setNotificationId(id: string, notificationId: string | null): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE items SET notification_id = ? WHERE id = ?', notificationId, id);
}

export async function deleteItem(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM items WHERE id = ?', id);
}

export async function countByStatus(
  start: number,
  end: number
): Promise<{ done: number; failed: number; pending: number }> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ status: ItemStatus; n: number }>(
    "SELECT status, count(*) AS n FROM items WHERE kind = 'task' AND start_at >= ? AND start_at < ? GROUP BY status",
    start,
    end
  );
  const out = { done: 0, failed: 0, pending: 0 };
  rows.forEach((r) => (out[r.status] = r.n));
  return out;
}
