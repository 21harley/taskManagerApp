export type ItemKind = 'task' | 'event';
export type ItemStatus = 'pending' | 'done' | 'failed';
export type Recurrence = 'daily' | 'weekly' | 'monthly';

export type Item = {
  id: string;
  kind: ItemKind;
  title: string;
  description: string;
  startAt: number;
  endAt: number | null;
  estimatedMin: number;
  priority: 0 | 1 | 2;
  status: ItemStatus;
  categoryId: string | null;
  remindBeforeMin: number;
  backupCalendar: boolean;
  recurrence: Recurrence | null;
  notificationId: string | null;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export type ItemInput = Omit<
  Item,
  'id' | 'status' | 'notificationId' | 'completedAt' | 'createdAt' | 'updatedAt'
>;

export type Category = {
  id: string;
  name: string;
  color: string;
  kind: 'task' | 'money';
};

export type TimeEntry = {
  id: string;
  itemId: string;
  startAt: number;
  endAt: number | null;
  seconds: number;
  source: 'timer' | 'manual';
};

export type MoneyKind = 'income' | 'fixed' | 'variable';

export type MoneyEntry = {
  id: string;
  kind: MoneyKind;
  concept: string;
  amountCents: number;
  expectedCents: number | null;
  date: number;
  status: 'pending' | 'done';
  categoryId: string | null;
  itemId: string | null;
  templateId: string | null;
  period: string | null;
  notificationId: string | null;
  createdAt: number;
};

export type MoneyTemplate = {
  id: string;
  concept: string;
  amountCents: number;
  dueDay: number;
  categoryId: string | null;
  remind: boolean;
  active: boolean;
  createdAt: number;
};

export type QueueEntry = {
  id: number;
  itemId: string;
  op: 'upsert' | 'delete';
  status: 'pending' | 'error';
  attempts: number;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
};

export type CalendarLink = {
  itemId: string;
  eventId: string;
  calendarId: string;
  code: string;
  syncedAt: number;
};
