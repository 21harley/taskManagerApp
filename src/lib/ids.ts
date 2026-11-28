import * as Crypto from 'expo-crypto';

export function newId(): string {
  return Crypto.randomUUID();
}

/** Código corto en mayúsculas, p. ej. "A7F3". */
export function shortCode(id: string): string {
  return id.replace(/-/g, '').slice(0, 4).toUpperCase();
}
