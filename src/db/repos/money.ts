import { getDb } from '../database';
import type { MoneyEntry, MoneyKind, MoneyTemplate } from '../types';
import { newId } from '../../lib/ids';
import { daysInMonth, monthKey } from '../../lib/dates';

type EntryRow = {
  id: string;
  kind: MoneyKind;
  concept: string;
  amount_cents: number;
  expected_cents: number | null;
  date: number;
  status: MoneyEntry['status'];
  category_id: string | null;
  item_id: string | null;
  template_id: string | null;
  period: string | null;
  notification_id: string | null;
  created_at: number;
};

const mapEntry = (r: EntryRow): MoneyEntry => ({
  id: r.id,
  kind: r.kind,
  concept: r.concept,
  amountCents: r.amount_cents,
  expectedCents: r.expected_cents,
  date: r.date,
  status: r.status,
  categoryId: r.category_id,
  itemId: r.item_id,
  templateId: r.template_id,
  period: r.period,
  notificationId: r.notification_id,
  createdAt: r.created_at,
});

type TemplateRow = {
  id: string;
  concept: string;
  amount_cents: number;
  due_day: number;
  category_id: string | null;
  remind: number;
  active: number;
  created_at: number;
};

const mapTemplate = (r: TemplateRow): MoneyTemplate => ({
  id: r.id,
  concept: r.concept,
  amountCents: r.amount_cents,
  dueDay: r.due_day,
  categoryId: r.category_id,
  remind: r.remind === 1,
  active: r.active === 1,
  createdAt: r.created_at,
});

export type MoneyEntryInput = Pick<
  MoneyEntry,
  'kind' | 'concept' | 'amountCents' | 'expectedCents' | 'date' | 'status' | 'categoryId' | 'itemId'
>;

export async function getEntry(id: string): Promise<MoneyEntry | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<EntryRow>('SELECT * FROM money_entries WHERE id = ?', id);
  return r ? mapEntry(r) : null;
}

export async function listEntries(kind: MoneyKind, start: number, end: number): Promise<MoneyEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<EntryRow>(
    'SELECT * FROM money_entries WHERE kind = ? AND date >= ? AND date < ? ORDER BY date, concept',
    kind,
    start,
    end
  );
  return rows.map(mapEntry);
}

export async function listEntriesForItem(itemId: string): Promise<MoneyEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<EntryRow>(
    'SELECT * FROM money_entries WHERE item_id = ? ORDER BY date',
    itemId
  );
  return rows.map(mapEntry);
}

export async function insertEntry(input: MoneyEntryInput): Promise<MoneyEntry> {
  const db = await getDb();
  const id = newId();
  await db.runAsync(
    `INSERT INTO money_entries (id, kind, concept, amount_cents, expected_cents, date, status, category_id, item_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.kind,
    input.concept.trim(),
    input.amountCents,
    input.expectedCents,
    input.date,
    input.status,
    input.categoryId,
    input.itemId,
    Date.now()
  );
  return (await getEntry(id))!;
}

export async function updateEntry(id: string, input: MoneyEntryInput): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE money_entries SET kind = ?, concept = ?, amount_cents = ?, expected_cents = ?, date = ?,
       status = ?, category_id = ?, item_id = ? WHERE id = ?`,
    input.kind,
    input.concept.trim(),
    input.amountCents,
    input.expectedCents,
    input.date,
    input.status,
    input.categoryId,
    input.itemId,
    id
  );
}

export async function setEntryStatus(id: string, status: MoneyEntry['status']): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE money_entries SET status = ? WHERE id = ?', status, id);
}

export async function setEntryNotification(id: string, notificationId: string | null): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE money_entries SET notification_id = ? WHERE id = ?', notificationId, id);
}

export async function deleteEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM money_entries WHERE id = ?', id);
}

// ---------- Plantillas de gastos fijos ----------

export async function listTemplates(): Promise<MoneyTemplate[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<TemplateRow>('SELECT * FROM money_templates ORDER BY due_day, concept');
  return rows.map(mapTemplate);
}

export async function getTemplate(id: string): Promise<MoneyTemplate | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<TemplateRow>('SELECT * FROM money_templates WHERE id = ?', id);
  return r ? mapTemplate(r) : null;
}

export type TemplateInput = Pick<MoneyTemplate, 'concept' | 'amountCents' | 'dueDay' | 'categoryId' | 'remind' | 'active'>;

export async function upsertTemplate(input: TemplateInput, id?: string): Promise<string> {
  const db = await getDb();
  const tid = id ?? newId();
  await db.runAsync(
    `INSERT INTO money_templates (id, concept, amount_cents, due_day, category_id, remind, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET concept = excluded.concept, amount_cents = excluded.amount_cents,
       due_day = excluded.due_day, category_id = excluded.category_id, remind = excluded.remind, active = excluded.active`,
    tid,
    input.concept.trim(),
    input.amountCents,
    input.dueDay,
    input.categoryId,
    input.remind ? 1 : 0,
    input.active ? 1 : 0,
    Date.now()
  );
  // Actualiza la entrada pendiente del mes en curso para reflejar los cambios.
  await db.runAsync(
    "UPDATE money_entries SET concept = ?, amount_cents = ?, category_id = ? WHERE template_id = ? AND status = 'pending'",
    input.concept.trim(),
    input.amountCents,
    input.categoryId,
    tid
  );
  return tid;
}

export async function deleteTemplate(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM money_entries WHERE template_id = ? AND status = 'pending'", id);
    await db.runAsync('DELETE FROM money_templates WHERE id = ?', id);
  });
}

/**
 * Crea, para el mes indicado, la entrada de cada gasto fijo activo que aún no exista.
 * Devuelve las entradas creadas (para programar sus recordatorios).
 */
export async function ensureFixedForMonth(month: Date): Promise<MoneyEntry[]> {
  const db = await getDb();
  const period = monthKey(month);
  const templates = (await listTemplates()).filter((t) => t.active);
  const created: MoneyEntry[] = [];
  for (const t of templates) {
    const day = Math.min(t.dueDay, daysInMonth(month));
    const date = new Date(month.getFullYear(), month.getMonth(), day, 9, 0, 0).getTime();
    const id = newId();
    const res = await db.runAsync(
      `INSERT OR IGNORE INTO money_entries (id, kind, concept, amount_cents, date, status, category_id, template_id, period, created_at)
       VALUES (?, 'fixed', ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      id,
      t.concept,
      t.amountCents,
      date,
      t.categoryId,
      t.id,
      period,
      Date.now()
    );
    if (res.changes > 0) {
      const e = await getEntry(id);
      if (e) created.push(e);
    }
  }
  return created;
}

export type MoneyTotals = {
  incomeDone: number;
  incomeExpected: number;
  fixedDone: number;
  fixedPending: number;
  variable: number;
  balance: number;
};

export async function totalsInRange(start: number, end: number): Promise<MoneyTotals> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ kind: MoneyKind; status: string; s: number; e: number }>(
    `SELECT kind, status, SUM(amount_cents) AS s, SUM(COALESCE(expected_cents, amount_cents)) AS e
     FROM money_entries WHERE date >= ? AND date < ? GROUP BY kind, status`,
    start,
    end
  );
  const t: MoneyTotals = { incomeDone: 0, incomeExpected: 0, fixedDone: 0, fixedPending: 0, variable: 0, balance: 0 };
  for (const r of rows) {
    if (r.kind === 'income') {
      if (r.status === 'done') t.incomeDone += r.s;
      t.incomeExpected += r.e;
    } else if (r.kind === 'fixed') {
      if (r.status === 'done') t.fixedDone += r.s;
      else t.fixedPending += r.s;
    } else {
      // Los gastos variables cuentan al registrarse (normalmente ya pagados).
      t.variable += r.s;
    }
  }
  t.balance = t.incomeDone - (t.fixedDone + t.variable);
  return t;
}

/** Ingresos recibidos vinculados a tareas, en el rango. */
export async function linkedIncomeInRange(start: number, end: number): Promise<number> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ s: number | null }>(
    "SELECT SUM(amount_cents) AS s FROM money_entries WHERE kind = 'income' AND status = 'done' AND item_id IS NOT NULL AND date >= ? AND date < ?",
    start,
    end
  );
  return r?.s ?? 0;
}

/** Segundos registrados en tareas que tienen ingresos vinculados en el rango. */
export async function secondsOnLinkedTasks(start: number, end: number): Promise<number> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ s: number | null }>(
    `SELECT SUM(t.seconds) AS s FROM time_entries t
     WHERE t.end_at IS NOT NULL AND t.item_id IN (
       SELECT item_id FROM money_entries WHERE kind = 'income' AND status = 'done' AND item_id IS NOT NULL AND date >= ? AND date < ?
     )`,
    start,
    end
  );
  return r?.s ?? 0;
}

export async function variableByCategory(start: number, end: number): Promise<{ categoryId: string | null; cents: number }[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ category_id: string | null; s: number }>(
    "SELECT category_id, SUM(amount_cents) AS s FROM money_entries WHERE kind IN ('variable', 'fixed') AND (kind = 'variable' OR status = 'done') AND date >= ? AND date < ? GROUP BY category_id ORDER BY s DESC",
    start,
    end
  );
  return rows.map((r) => ({ categoryId: r.category_id, cents: r.s }));
}
