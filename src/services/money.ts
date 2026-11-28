import type { MoneyEntry } from '../db/types';
import * as repo from '../db/repos/money';
import type { MoneyEntryInput, TemplateInput } from '../db/repos/money';
import { addMonths, startOfMonth } from '../lib/dates';
import { emitChange } from '../lib/events';
import { cancelMoney, scheduleMoney } from './notifications';

async function syncReminder(entry: MoneyEntry) {
  if (entry.kind !== 'fixed') return cancelMoney(entry);
  const t = entry.templateId ? await repo.getTemplate(entry.templateId) : null;
  if (t && !t.remind) return cancelMoney(entry);
  return scheduleMoney(entry);
}

export async function saveEntry(input: MoneyEntryInput, id?: string): Promise<void> {
  if (!input.concept.trim()) throw new Error('El concepto es obligatorio');
  if (!(input.amountCents >= 0)) throw new Error('Monto inválido');
  if (id) await repo.updateEntry(id, input);
  const entry = id ? await repo.getEntry(id) : await repo.insertEntry(input);
  if (entry) await syncReminder(entry);
  emitChange();
}

export async function toggleEntry(entry: MoneyEntry): Promise<void> {
  const status = entry.status === 'done' ? 'pending' : 'done';
  await repo.setEntryStatus(entry.id, status);
  await syncReminder({ ...entry, status });
  emitChange();
}

export async function removeEntry(entry: MoneyEntry): Promise<void> {
  await cancelMoney(entry);
  await repo.deleteEntry(entry.id);
  emitChange();
}

export async function saveTemplate(input: TemplateInput, id?: string): Promise<void> {
  if (!input.concept.trim()) throw new Error('El concepto es obligatorio');
  if (input.dueDay < 1 || input.dueDay > 31) throw new Error('El día de pago debe estar entre 1 y 31');
  const tid = await repo.upsertTemplate(input, id);
  await ensureMonth(new Date());
  // Refresca recordatorios de las entradas pendientes de esta plantilla.
  const now = new Date();
  const entries = await repo.listEntries('fixed', startOfMonth(now).getTime(), startOfMonth(addMonths(now, 2)).getTime());
  for (const e of entries.filter((x) => x.templateId === tid && x.status === 'pending')) await syncReminder(e);
  emitChange();
}

export async function removeTemplate(id: string): Promise<void> {
  const now = new Date();
  const entries = await repo.listEntries('fixed', startOfMonth(addMonths(now, -12)).getTime(), startOfMonth(addMonths(now, 12)).getTime());
  for (const e of entries.filter((x) => x.templateId === id && x.status === 'pending')) await cancelMoney(e);
  await repo.deleteTemplate(id);
  emitChange();
}

/** Genera los gastos fijos del mes (idempotente) y programa sus recordatorios. */
export async function ensureMonth(month: Date): Promise<void> {
  const created = await repo.ensureFixedForMonth(startOfMonth(month));
  for (const e of created) await syncReminder(e);
  if (created.length) emitChange();
}
