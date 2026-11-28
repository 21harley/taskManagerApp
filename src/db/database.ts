import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { migrations } from './migrations';

export const DB_NAME = 'gestor.db';
const KEY_NAME = 'gestor_db_key_v1';

export class EncryptionUnavailableError extends Error {
  constructor() {
    super(
      'Este binario no incluye SQLCipher. Usa una development build (npx expo run:android); Expo Go no sirve.'
    );
  }
}

export class DatabaseKeyError extends Error {}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Clave aleatoria de 256 bits guardada en SecureStore (respaldado por Android Keystore). */
async function getOrCreateKey(): Promise<{ key: string; created: boolean }> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return { key: existing, created: false };
  const key = toHex(await Crypto.getRandomBytesAsync(32));
  await SecureStore.setItemAsync(KEY_NAME, key);
  return { key, created: true };
}

/** PRAGMA key con clave binaria (formato x'..'), sin derivación por contraseña. */
export function rawKeyPragma(hexKey: string): string {
  if (!/^[0-9a-f]{64}$/.test(hexKey)) throw new DatabaseKeyError('Formato de clave inválido');
  return `PRAGMA key = "x'${hexKey}'";`;
}

async function migrate(db: SQLite.SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < migrations.length) {
    const sql = migrations[version];
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}

async function open(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);

  // Sin SQLCipher, PRAGMA key se ignora sin error: se comprueba antes de continuar.
  const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
  if (!cipher?.cipher_version) {
    await db.closeAsync();
    throw new EncryptionUnavailableError();
  }

  const { key } = await getOrCreateKey();
  await db.execAsync(rawKeyPragma(key));
  try {
    // Falla con "file is not a database" si la clave no corresponde.
    await db.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
  } catch {
    await db.closeAsync();
    throw new DatabaseKeyError(
      'No se pudo descifrar la base de datos. La clave del dispositivo no coincide.'
    );
  }

  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  await migrate(db);
  return db;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Conexión única compartida por la app y las tareas en segundo plano. */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = open().catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}

/** Cierra la conexión (se usa antes de restaurar una copia de seguridad). */
export async function closeDb() {
  if (!dbPromise) return;
  const db = await dbPromise.catch(() => null);
  dbPromise = null;
  await db?.closeAsync();
}

export async function getDbKey(): Promise<string> {
  return (await getOrCreateKey()).key;
}
