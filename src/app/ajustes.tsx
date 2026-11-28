import React, { useState } from 'react';
import { Alert, Linking, Platform, Pressable, TextInput, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { getDb } from '@/db/database';
import { addCategory, clearQueue, deleteCategory, getSettings, listQueue, setSetting, type Settings } from '@/db/repos/misc';
import { setCurrency } from '@/lib/money';
import { emitChange } from '@/lib/events';
import { useQuery } from '@/lib/useQuery';
import { getNotificationState, requestExactAlarms, requestNotificationPermission, rescheduleAll } from '@/services/notifications';
import { hasCalendarPermission, listWritableCalendars, processQueue, requestCalendarPermission } from '@/services/calendarSync';
import { hasUsagePermission, isUsageStatsAvailable, openUsageSettings } from '@/services/usage';
import { exportBackup, importBackup } from '@/services/backup';
import { Body, Button, Card, Chips, Field, Label, Screen, SectionHeader, SwitchRow, styles } from '@/ui/components';
import { useCategories } from '@/ui/hooks';
import { radius, useColors } from '@/ui/theme';

const CURRENCIES = ['USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'BOB', 'VES', 'GTQ', 'DOP', 'UYU'];
const COLORS = ['#2563EB', '#7C3AED', '#059669', '#DC2626', '#D97706', '#DB2777', '#0891B2', '#6B7280'];

function PermissionRow({ label, ok, hint, action }: { label: string; ok: boolean; hint?: string; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  return (
    <View style={[styles.row, { paddingVertical: 4 }]}>
      <View style={{ flex: 1 }}>
        <Body>
          {ok ? '✅' : '⚠️'} {label}
        </Body>
        {hint && <Body muted style={{ fontSize: 12 }}>{hint}</Body>}
      </View>
      {!ok && action && (
        <Pressable onPress={action.onPress} hitSlop={8}>
          <Body style={{ color: c.primary, fontWeight: '700' }}>{action.label}</Body>
        </Pressable>
      )}
    </View>
  );
}

export default function AjustesScreen() {
  const c = useColors();
  const { list: categories } = useCategories();
  const [newCat, setNewCat] = useState('');
  const [newCatKind, setNewCatKind] = useState<'task' | 'money'>('task');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, reload } = useQuery(async () => {
    const [settings, notif, calPerm, queue, db] = await Promise.all([
      getSettings(),
      getNotificationState(),
      hasCalendarPermission(),
      listQueue(),
      getDb(),
    ]);
    const calendars = calPerm ? await listWritableCalendars() : [];
    const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    return { settings, notif, calPerm, calendars, queue, usage: hasUsagePermission(), cipher: cipher?.cipher_version };
  }, []);

  if (!data) return <Screen edges={['bottom']}>{null}</Screen>;
  const s = data.settings;

  const set = async <K extends keyof Settings>(k: K, v: Settings[K]) => {
    await setSetting(k, v);
    if (k === 'currency') setCurrency(v as string);
    if (k === 'preciseAlarms' || k === 'dayReviewHour') await rescheduleAll();
    emitChange();
    reload();
  };

  const askNotifications = async () => {
    const ok = await requestNotificationPermission();
    if (!ok) Linking.openSettings();
    await rescheduleAll();
    reload();
  };

  const askCalendar = async () => {
    const ok = await requestCalendarPermission();
    if (!ok) Linking.openSettings();
    else {
      const cals = await listWritableCalendars();
      if (!s.calendarId && cals[0]) await setSetting('calendarId', cals[0].id);
      processQueue().catch(() => {});
    }
    reload();
  };

  const toggleLock = async (v: boolean) => {
    if (v) {
      const hw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hw || !enrolled) return Alert.alert('Bloqueo', 'Configura una huella o un bloqueo de pantalla en el teléfono primero.');
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirma para activar el bloqueo' });
      if (!r.success) return;
    }
    set('biometricLock', v);
  };

  const syncNow = async () => {
    const r = await processQueue();
    reload();
    const why = r.skipped === 'offline' ? 'Sin conexión.' : r.skipped === 'noPermission' ? 'Falta permiso de calendario.' : r.skipped === 'noCalendar' ? 'Elige un calendario.' : '';
    Alert.alert('Sincronización', why || `Enviados: ${r.processed}. Con error: ${r.failed}.`);
  };

  const doExport = async () => {
    setBusy(true);
    try {
      await exportBackup(password);
      setPassword('');
    } catch (e) {
      Alert.alert('Copia de seguridad', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const doImport = () =>
    Alert.alert('Restaurar copia', 'Se reemplazarán TODOS los datos actuales por los de la copia. ¿Continuar?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Restaurar',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const ok = await importBackup(password);
            if (ok) {
              setPassword('');
              Alert.alert('Copia restaurada', 'Los datos se restauraron correctamente.');
            }
          } catch (e) {
            Alert.alert('No se pudo restaurar', e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
            reload();
          }
        },
      },
    ]);

  return (
    <Screen edges={['bottom']}>
      <SectionHeader>Permisos</SectionHeader>
      <Card>
        <PermissionRow label="Notificaciones" ok={data.notif.granted} action={{ label: 'Permitir', onPress: askNotifications }} />
        {Platform.OS === 'android' && (
          <PermissionRow
            label="Alarmas exactas"
            ok={data.notif.exactAlarms}
            hint="Para que los avisos lleguen a la hora exacta."
            action={{ label: 'Activar', onPress: () => { requestExactAlarms(); } }}
          />
        )}
        <PermissionRow label="Calendario" ok={data.calPerm} hint="Para respaldar avisos en Google Calendar." action={{ label: 'Permitir', onPress: askCalendar }} />
        {isUsageStatsAvailable && (
          <PermissionRow label="Acceso a datos de uso" ok={data.usage} hint="Tiempo de uso del teléfono en Control." action={{ label: 'Abrir', onPress: openUsageSettings }} />
        )}
        {Platform.OS === 'android' && (
          <Button
            small
            variant="secondary"
            icon="battery-charging-outline"
            title="Excluir del ahorro de batería"
            onPress={() => Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() => Linking.openSettings())}
          />
        )}
        <Body muted style={{ fontSize: 12 }}>Algunos fabricantes cierran las apps para ahorrar batería. Busca “Gestor de Tiempo” y elige “No optimizar” o “Sin restricciones”.</Body>
      </Card>

      <SectionHeader>Avisos</SectionHeader>
      <Card>
        <SwitchRow label="Modo alarma precisa" hint="Usa la alarma del sistema: no se retrasa por ahorro de batería. Muestra un icono de alarma en la barra." value={s.preciseAlarms} onChange={(v) => set('preciseAlarms', v)} />
        <Label>Revisión del día (hora)</Label>
        <Chips value={s.dayReviewHour} onChange={(v) => set('dayReviewHour', v)} options={[19, 20, 21, 22, 23].map((h) => ({ value: h, label: `${h}:00` }))} />
      </Card>

      <SectionHeader>Respaldo en Google Calendar</SectionHeader>
      <Card>
        <Label>Cuándo respaldar</Label>
        <Chips
          value={s.calendarBackup}
          onChange={(v) => set('calendarBackup', v)}
          options={[
            { value: 'whenNeeded' as const, label: 'Si fallan los avisos' },
            { value: 'always' as const, label: 'Siempre' },
            { value: 'never' as const, label: 'Nunca' },
          ]}
        />
        <Body muted style={{ fontSize: 12 }}>
          “Si fallan los avisos”: se respaldan las tareas cuando las notificaciones o las alarmas exactas están desactivadas, y las que tengan activado el respaldo. Puede haber avisos dobles (app y calendario).
        </Body>
        <Label>Calendario</Label>
        {!data.calPerm ? (
          <Button small variant="secondary" title="Permitir acceso al calendario" onPress={askCalendar} />
        ) : data.calendars.length === 0 ? (
          <Body muted>No hay calendarios con escritura. Agrega una cuenta de Google en el teléfono.</Body>
        ) : (
          <Chips
            value={s.calendarId}
            onChange={(v) => set('calendarId', v)}
            options={data.calendars.map((cal) => ({ value: cal.id as string | null, label: `${cal.isGoogle ? 'Google · ' : ''}${cal.title}${cal.account && cal.account !== cal.title ? ` (${cal.account})` : ''}` }))}
          />
        )}
        <View style={[styles.row, { gap: 8 }]}>
          <Body style={{ flex: 1 }}>Lista temporal: {data.queue.length} pendiente(s)</Body>
          <Button small variant="secondary" title="Sincronizar" icon="sync" onPress={syncNow} />
        </View>
        {data.queue.slice(0, 5).map((q) => (
          <Body key={q.id} muted style={{ fontSize: 12 }}>
            {q.op === 'upsert' ? 'Crear/actualizar' : 'Borrar'} · intentos {q.attempts}
            {q.lastError ? ` · ${q.lastError}` : ''}
          </Body>
        ))}
        {data.queue.length > 0 && (
          <Button small variant="ghost" title="Vaciar lista temporal" onPress={async () => { await clearQueue(); reload(); }} />
        )}
      </Card>

      <SectionHeader>Seguridad</SectionHeader>
      <Card>
        <Body>🔒 Base de datos cifrada (SQLCipher {data.cipher ?? '—'}). La clave está en el almacén seguro del teléfono.</Body>
        <SwitchRow label="Bloqueo con huella o PIN" value={s.biometricLock} onChange={toggleLock} />
      </Card>

      <SectionHeader>Copia de seguridad</SectionHeader>
      <Card>
        <Body muted style={{ fontSize: 13 }}>
          La copia se cifra con la contraseña que elijas. Sin ella no se puede abrir. Guárdala fuera del teléfono: al desinstalar la app se borran los datos.
        </Body>
        <Field label="Contraseña de la copia (mín. 8)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button small title="Exportar" icon="share-outline" onPress={doExport} disabled={busy || password.length < 8} />
          </View>
          <View style={{ flex: 1 }}>
            <Button small variant="secondary" title="Restaurar" icon="download-outline" onPress={doImport} disabled={busy || password.length < 8} />
          </View>
        </View>
      </Card>

      <SectionHeader>Moneda</SectionHeader>
      <Chips value={s.currency} onChange={(v) => set('currency', v)} options={CURRENCIES.map((x) => ({ value: x, label: x }))} />

      <SectionHeader>Categorías</SectionHeader>
      <Card>
        {categories.map((cat) => (
          <View key={cat.id} style={[styles.row, { paddingVertical: 4 }]}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: cat.color, marginRight: 10 }} />
            <Body style={{ flex: 1 }}>
              {cat.name} <Body muted style={{ fontSize: 12 }}>{cat.kind === 'task' ? '· tareas' : '· dinero'}</Body>
            </Body>
            <Pressable
              hitSlop={8}
              onPress={() =>
                Alert.alert('Eliminar categoría', `¿Eliminar “${cat.name}”? Los elementos quedan sin categoría.`, [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Eliminar', style: 'destructive', onPress: async () => { await deleteCategory(cat.id); emitChange(); } },
                ])
              }
            >
              <Body style={{ color: c.danger, fontSize: 13 }}>Eliminar</Body>
            </Pressable>
          </View>
        ))}
        <Chips value={newCatKind} onChange={setNewCatKind} options={[{ value: 'task' as const, label: 'Para tareas' }, { value: 'money' as const, label: 'Para dinero' }]} />
        <View style={[styles.row, { gap: 8 }]}>
          <TextInput
            value={newCat}
            onChangeText={setNewCat}
            placeholder="Nueva categoría"
            placeholderTextColor={c.muted}
            style={{ flex: 1, borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 8, color: c.text }}
          />
          <Button
            small
            title="Agregar"
            disabled={!newCat.trim()}
            onPress={async () => {
              await addCategory(newCat, COLORS[categories.length % COLORS.length], newCatKind);
              setNewCat('');
              emitChange();
            }}
          />
        </View>
      </Card>
    </Screen>
  );
}
