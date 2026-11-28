import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { getDb } from '../db/database';
import { migrations } from '../db/migrations';
import { dayKey } from '../lib/dates';
import { emitChange } from '../lib/events';
import { rescheduleAll } from './notifications';

// Orden de inserción (padres primero). Se borra en orden inverso.
const TABLES = [
  'categories',
  'items',
  'time_entries',
  'money_templates',
  'money_entries',
  'sync_queue',
  'calendar_links',
  'app_usage_daily',
  'app_flags',
  'settings',
];

const MIN_PASSWORD = 8;

function sqlString(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

function dirOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

function toPath(uri: string): string {
  return decodeURIComponent(uri.replace(/^file:\/\//, ''));
}

function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD) {
    throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`);
  }
}

/**
 * Exporta una copia completa cifrada con la contraseña indicada (SQLCipher, independiente
 * de la clave del dispositivo) y abre el menú de compartir para guardarla fuera del teléfono.
 */
export async function exportBackup(password: string): Promise<void> {
  checkPassword(password);
  const db = await getDb();
  const path = `${dirOf(db.databasePath)}/gestor-copia-${dayKey(Date.now())}.gtbak`;
  const file = new File(`file://${path}`);
  if (file.exists) file.delete();

  await db.execAsync(`ATTACH DATABASE ${sqlString(path)} AS copia KEY ${sqlString(password)};`);
  try {
    await db.getFirstAsync("SELECT sqlcipher_export('copia')");
    await db.execAsync(`PRAGMA copia.user_version = ${migrations.length};`);
  } finally {
    await db.execAsync('DETACH DATABASE copia;');
  }

  if (!(await Sharing.isAvailableAsync())) {
    file.delete();
    throw new Error('Este dispositivo no permite compartir archivos');
  }
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/octet-stream',
      dialogTitle: 'Guardar copia de seguridad',
    });
  } finally {
    // La copia ya se entregó a otra app; no se deja en el almacenamiento interno.
    if (file.exists) file.delete();
  }
}

/** Reemplaza todos los datos por los de una copia. Devuelve false si se canceló. */
export async function importBackup(password: string): Promise<boolean> {
  checkPassword(password);
  const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' });
  if (picked.canceled || !picked.assets?.[0]) return false;
  const path = toPath(picked.assets[0].uri);

  const db = await getDb();
  await db.execAsync(`ATTACH DATABASE ${sqlString(path)} AS copia KEY ${sqlString(password)};`);
  try {
    let version: number;
    try {
      const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA copia.user_version');
      await db.getFirstAsync('SELECT count(*) FROM copia.sqlite_master');
      version = row?.user_version ?? 0;
    } catch {
      throw new Error('Contraseña incorrecta o archivo no válido');
    }
    if (version !== migrations.length) {
      throw new Error(`La copia es de otra versión del esquema (${version}); se esperaba ${migrations.length}.`);
    }

    await db.withTransactionAsync(async () => {
      for (const t of [...TABLES].reverse()) await db.execAsync(`DELETE FROM main.${t};`);
      for (const t of TABLES) await db.execAsync(`INSERT INTO main.${t} SELECT * FROM copia.${t};`);
      // Los IDs de notificaciones de otro dispositivo no sirven: se regeneran.
      await db.execAsync('UPDATE main.items SET notification_id = NULL; UPDATE main.money_entries SET notification_id = NULL;');
    });
  } finally {
    await db.execAsync('DETACH DATABASE copia;');
    try {
      new File(`file://${path}`).delete();
    } catch {
      // archivo temporal: no es crítico
    }
  }

  await rescheduleAll();
  emitChange();
  return true;
}
