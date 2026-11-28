export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export function startOfDay(d: Date | number): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfDay(d: Date | number): Date {
  const x = startOfDay(d);
  x.setDate(x.getDate() + 1);
  return x; // exclusivo
}

export function startOfWeek(d: Date | number): Date {
  const x = startOfDay(d);
  const dow = (x.getDay() + 6) % 7; // lunes = 0
  x.setDate(x.getDate() - dow);
  return x;
}

export function startOfMonth(d: Date | number): Date {
  const x = startOfDay(d);
  x.setDate(1);
  return x;
}

export function addDays(d: Date | number, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function addMonths(d: Date | number, n: number): Date {
  const x = new Date(d);
  const day = x.getDate();
  x.setDate(1);
  x.setMonth(x.getMonth() + n);
  x.setDate(Math.min(day, daysInMonth(x)));
  return x;
}

export function daysInMonth(d: Date | number): number {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
}

const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD en hora local. */
export function dayKey(d: Date | number): string {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

/** YYYY-MM en hora local. */
export function monthKey(d: Date | number): string {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}`;
}

export function fromDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatTime(d: Date | number): string {
  const x = new Date(d);
  return `${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

export function hhmm(d: Date | number): string {
  const x = new Date(d);
  return `${pad(x.getHours())}${pad(x.getMinutes())}`;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function formatDate(d: Date | number): string {
  const x = new Date(d);
  return `${WEEKDAYS[x.getDay()]} ${x.getDate()} de ${MONTHS[x.getMonth()]}`;
}

export function formatShortDate(d: Date | number): string {
  const x = new Date(d);
  return `${x.getDate()} ${MONTHS[x.getMonth()].slice(0, 3)}`;
}

export function formatMonth(d: Date | number): string {
  const x = new Date(d);
  const m = MONTHS[x.getMonth()];
  return `${m[0].toUpperCase()}${m.slice(1)} ${x.getFullYear()}`;
}

/** 3725 s -> "1 h 02 min" */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${pad(m)} min`;
}

/** 3725 s -> "01:02:05" */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function isSameDay(a: Date | number, b: Date | number): boolean {
  return dayKey(a) === dayKey(b);
}

/** Intersección en ms de dos intervalos [a1,a2) y [b1,b2). */
export function overlapMs(a1: number, a2: number, b1: number, b2: number): number {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}
