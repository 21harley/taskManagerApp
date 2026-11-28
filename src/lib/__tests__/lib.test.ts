import { describe, expect, it } from '@jest/globals';
import { addMonths, dayKey, formatClock, formatDuration, hhmm, overlapMs, startOfWeek } from '../dates';
import { parseMoney } from '../money';

describe('dates', () => {
  it('startOfWeek empieza en lunes', () => {
    const sunday = new Date(2026, 10, 29, 15, 0); // domingo 29 nov 2026
    const monday = startOfWeek(sunday);
    expect(monday.getDay()).toBe(1);
    expect(dayKey(monday)).toBe('2026-11-23');
  });

  it('addMonths no se desborda a fin de mes', () => {
    expect(dayKey(addMonths(new Date(2026, 0, 31), 1))).toBe('2026-02-28');
  });

  it('formatea duraciones y horas', () => {
    expect(formatDuration(3725)).toBe('1 h 02 min');
    expect(formatDuration(59)).toBe('0 min');
    expect(formatClock(3725)).toBe('01:02:05');
    expect(hhmm(new Date(2026, 0, 1, 9, 5))).toBe('0905');
  });

  it('calcula la intersección de intervalos', () => {
    expect(overlapMs(0, 10, 5, 20)).toBe(5);
    expect(overlapMs(0, 10, 10, 20)).toBe(0);
  });
});

describe('parseMoney', () => {
  it.each([
    ['1234.56', 123456],
    ['1,234.56', 123456],
    ['1.234,56', 123456],
    ['$ 20', 2000],
    ['0,5', 50],
  ])('%s -> %d centavos', (input, cents) => {
    expect(parseMoney(input)).toBe(cents);
  });

  it('rechaza entradas vacías', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
  });
});
