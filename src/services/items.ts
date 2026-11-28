import type { Item, ItemInput, ItemStatus } from '../db/types';
import * as repo from '../db/repos/items';
import * as timeRepo from '../db/repos/time';
import * as misc from '../db/repos/misc';
import { addDays, addMonths } from '../lib/dates';
import { emitChange } from '../lib/events';
import { cancelItem, scheduleItem } from './notifications';
import { processQueue, shouldBackup } from './calendarSync';

/** Efectos secundarios tras crear o modificar: aviso local y respaldo en calendario. */
async function afterChange(item: Item) {
  await scheduleItem(item);
  const settings = await misc.getSettings();
  if (await shouldBackup(item, settings)) {
    await misc.enqueue(item.id, 'upsert');
  } else if (await misc.getCalendarLink(item.id)) {
    await misc.enqueue(item.id, 'delete');
  }
  processQueue().catch(() => {});
}

export async function saveItem(input: ItemInput, id?: string): Promise<Item> {
  if (!input.title.trim()) throw new Error('El título es obligatorio');
  if (input.endAt != null && input.endAt < input.startAt) throw new Error('La hora de fin es anterior al inicio');
  const item = id ? await repo.updateItem(id, input) : await repo.insertItem(input);
  await afterChange(item);
  emitChange();
  return item;
}

function nextStart(item: Item): number {
  const d = new Date(item.startAt);
  if (item.recurrence === 'daily') return addDays(d, 1).getTime();
  if (item.recurrence === 'weekly') return addDays(d, 7).getTime();
  return addMonths(d, 1).getTime();
}

export async function setStatus(id: string, status: ItemStatus): Promise<void> {
  const item = await repo.getItem(id);
  if (!item || item.status === status) return;
  const running = await timeRepo.getRunningTimer();
  if (running?.itemId === id && status !== 'pending') await timeRepo.stopTimer();

  await repo.setItemStatus(id, status);
  const updated = (await repo.getItem(id))!;
  if (status === 'pending') {
    await afterChange(updated);
  } else {
    await cancelItem(updated);
    if (await misc.getCalendarLink(id)) {
      await misc.enqueue(id, 'delete');
      processQueue().catch(() => {});
    }
    // Elementos repetitivos: al cerrar una ocurrencia se crea la siguiente.
    if (item.status === 'pending' && item.recurrence) {
      const start = nextStart(item);
      const shift = start - item.startAt;
      const next = await repo.insertItem({
        kind: item.kind,
        title: item.title,
        description: item.description,
        startAt: start,
        endAt: item.endAt != null ? item.endAt + shift : null,
        estimatedMin: item.estimatedMin,
        priority: item.priority,
        categoryId: item.categoryId,
        remindBeforeMin: item.remindBeforeMin,
        backupCalendar: item.backupCalendar,
        recurrence: item.recurrence,
      });
      await afterChange(next);
    }
  }
  emitChange();
}

/** Cambia la fecha/hora conservando la duración y vuelve a dejarla pendiente. */
export async function reschedule(id: string, newStart: number): Promise<void> {
  const item = await repo.getItem(id);
  if (!item) return;
  const endAt = item.endAt != null ? newStart + (item.endAt - item.startAt) : null;
  await repo.moveItem(id, newStart, endAt);
  await afterChange((await repo.getItem(id))!);
  emitChange();
}

export async function removeItem(id: string): Promise<void> {
  const item = await repo.getItem(id);
  if (!item) return;
  await cancelItem(item);
  if (await misc.getCalendarLink(id)) await misc.enqueue(id, 'delete');
  await repo.deleteItem(id);
  processQueue().catch(() => {});
  emitChange();
}

export async function startTimer(itemId: string) {
  await timeRepo.startTimer(itemId);
  emitChange();
}

export async function stopTimer() {
  await timeRepo.stopTimer();
  emitChange();
}

export async function addManualTime(itemId: string, startAt: number, minutes: number) {
  if (!(minutes > 0)) throw new Error('Indica los minutos');
  await timeRepo.addManualTime(itemId, startAt, minutes * 60);
  emitChange();
}

export async function deleteTimeEntry(id: string) {
  await timeRepo.deleteTimeEntry(id);
  emitChange();
}
