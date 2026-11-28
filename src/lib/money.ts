let currency = 'USD';

export function setCurrency(code: string) {
  currency = code;
}

export function getCurrency() {
  return currency;
}

/** 123456 -> "$1,234.56" según la moneda configurada. */
export function formatMoney(cents: number): string {
  try {
    return new Intl.NumberFormat('es', { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/** "1.234,5" o "1234.50" -> centavos. Devuelve null si no es un número válido. */
export function parseMoney(input: string): number | null {
  let s = input.trim().replace(/[^\d.,-]/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}
