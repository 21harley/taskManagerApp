import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import type { Item, ItemInput, ItemKind, Recurrence } from '@/db/types';
import { getItem } from '@/db/repos/items';
import { listTimeForItem } from '@/db/repos/time';
import { getCalendarLink, listQueue } from '@/db/repos/misc';
import { listEntriesForItem } from '@/db/repos/money';
import { formatClock, formatDuration, formatShortDate, formatTime, HOUR, MIN } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { useQuery } from '@/lib/useQuery';
import * as items from '@/services/items';
import { eventCode, hasCalendarPermission, requestCalendarPermission } from '@/services/calendarSync';
import { Body, Button, Card, Chips, DateTimeField, Field, Label, Loading, Screen, SectionHeader, Segmented, SwitchRow, styles } from '@/ui/components';
import { useCategories, useRunningTimer, useTick } from '@/ui/hooks';
import { space, useColors } from '@/ui/theme';

const REMIND = [0, 5, 10, 15, 30, 60];
const DURATIONS = [15, 30, 45, 60, 90, 120];

function defaultStart(param?: string): Date {
  if (param && !Number.isNaN(Number(param))) return new Date(Number(param));
  return new Date(Math.ceil((Date.now() + 1) / HOUR) * HOUR);
}

export default function ItemScreen() {
  const c = useColors();
  const params = useLocalSearchParams<{ id: string; start?: string; kind?: ItemKind }>();
  const isNew = params.id === 'nuevo';
  const { list: categories } = useCategories('task');
  const running = useRunningTimer();

  const [loaded, setLoaded] = useState<Item | null>(null);
  const [ready, setReady] = useState(isNew);
  const [kind, setKind] = useState<ItemKind>(params.kind ?? 'task');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [start, setStart] = useState(defaultStart(params.start));
  const [end, setEnd] = useState(new Date(defaultStart(params.start).getTime() + HOUR));
  const [estimated, setEstimated] = useState(30);
  const [priority, setPriority] = useState<0 | 1 | 2>(1);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [remind, setRemind] = useState(10);
  const [backup, setBackup] = useState(false);
  const [recurrence, setRecurrence] = useState<Recurrence | null>(null);
  const [manualMin, setManualMin] = useState('');

  useEffect(() => {
    if (isNew) return;
    getItem(params.id).then((it) => {
      if (it) {
        setLoaded(it);
        setKind(it.kind);
        setTitle(it.title);
        setDescription(it.description);
        setStart(new Date(it.startAt));
        setEnd(new Date(it.endAt ?? it.startAt + HOUR));
        setEstimated(it.estimatedMin);
        setPriority(it.priority);
        setCategoryId(it.categoryId);
        setRemind(it.remindBeforeMin);
        setBackup(it.backupCalendar);
        setRecurrence(it.recurrence);
      }
      setReady(true);
    });
  }, [params.id, isNew]);

  const extra = useQuery(async () => {
    if (isNew) return null;
    const [entries, link, queue, income] = await Promise.all([
      listTimeForItem(params.id),
      getCalendarLink(params.id),
      listQueue(),
      listEntriesForItem(params.id),
    ]);
    const current = await getItem(params.id);
    return { entries, link, queued: queue.find((q) => q.itemId === params.id), income, current };
  }, [params.id, running?.id]);

  const isRunning = running?.itemId === params.id;
  useTick(1000, isRunning);

  if (!ready) return <Loading />;
  if (!isNew && !loaded) {
    return (
      <Screen edges={['bottom']}>
        <Body>Esta tarea ya no existe.</Body>
        <Button title="Volver" onPress={() => router.back()} />
      </Screen>
    );
  }

  const input = (): ItemInput => ({
    kind,
    title,
    description,
    startAt: start.getTime(),
    endAt: kind === 'event' ? end.getTime() : null,
    estimatedMin: kind === 'task' ? estimated : Math.round((end.getTime() - start.getTime()) / MIN),
    priority,
    categoryId,
    remindBeforeMin: remind,
    backupCalendar: backup,
    recurrence,
  });

  const save = async () => {
    try {
      await items.saveItem(input(), isNew ? undefined : params.id);
      router.back();
    } catch (e) {
      Alert.alert('Revisa los datos', e instanceof Error ? e.message : String(e));
    }
  };

  const remove = () =>
    Alert.alert('Eliminar', '¿Eliminar esta tarea y su tiempo registrado?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await items.removeItem(params.id);
          router.back();
        },
      },
    ]);

  const addManual = async () => {
    try {
      await items.addManualTime(params.id, Date.now() - Number(manualMin) * MIN, Number(manualMin));
      setManualMin('');
    } catch (e) {
      Alert.alert('Tiempo manual', e instanceof Error ? e.message : String(e));
    }
  };

  const ex = extra.data;
  const current = ex?.current;
  const totalSecs = (ex?.entries ?? []).reduce(
    (s, e) => s + (e.endAt == null ? (Date.now() - e.startAt) / 1000 : e.seconds),
    0
  );

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: isNew ? 'Nueva' : kind === 'task' ? 'Tarea' : 'Evento' }} />

      {current && (
        <Card>
          <View style={styles.row}>
            <Body style={{ flex: 1 }}>
              Estado:{' '}
              <Text style={{ fontWeight: '700', color: current.status === 'done' ? c.success : current.status === 'failed' ? c.danger : c.text }}>
                {current.status === 'done' ? 'Lograda' : current.status === 'failed' ? 'No lograda' : 'Pendiente'}
              </Text>
            </Body>
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            {current.status !== 'done' && <Button small title="Lograda" icon="checkmark" onPress={() => items.setStatus(params.id, 'done')} />}
            {current.status !== 'failed' && <Button small variant="secondary" title="No lograda" icon="close" onPress={() => items.setStatus(params.id, 'failed')} />}
            {current.status !== 'pending' && <Button small variant="secondary" title="Pendiente" icon="refresh" onPress={() => items.setStatus(params.id, 'pending')} />}
          </View>
        </Card>
      )}

      {!isNew && kind === 'task' && (
        <Card>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Label>Tiempo invertido</Label>
              <Text style={{ color: isRunning ? c.primary : c.text, fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                {formatClock(totalSecs)}
              </Text>
              {estimated > 0 && <Body muted>Estimado: {formatDuration(estimated * 60)}</Body>}
            </View>
            {isRunning ? (
              <Button title="Detener" icon="stop" onPress={() => items.stopTimer()} />
            ) : (
              <Button title="Iniciar" icon="play" onPress={() => items.startTimer(params.id)} />
            )}
          </View>
          <View style={[styles.row, { gap: space.sm }]}>
            <View style={{ flex: 1 }}>
              <Field label="Agregar minutos a mano" value={manualMin} onChangeText={setManualMin} keyboardType="number-pad" placeholder="Ej. 25" />
            </View>
            <View style={{ paddingTop: 20 }}>
              <Button small variant="secondary" title="Agregar" onPress={addManual} />
            </View>
          </View>
          {(ex?.entries ?? []).slice(0, 8).map((e) => (
            <View key={e.id} style={styles.row}>
              <Body muted style={{ flex: 1, fontSize: 13 }}>
                {formatShortDate(e.startAt)} {formatTime(e.startAt)} · {e.source === 'timer' ? 'cronómetro' : 'manual'}
              </Body>
              <Body style={{ fontSize: 13 }}>{e.endAt == null ? 'en curso' : formatDuration(e.seconds)}</Body>
              {e.endAt != null && (
                <Text onPress={() => items.deleteTimeEntry(e.id)} style={{ color: c.danger, marginLeft: 12, fontSize: 13 }}>
                  Quitar
                </Text>
              )}
            </View>
          ))}
        </Card>
      )}

      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'task', label: 'Tarea' },
          { value: 'event', label: 'Evento' },
        ]}
      />
      <Field label="Título" value={title} onChangeText={setTitle} placeholder={kind === 'task' ? 'Ej. Preparar informe' : 'Ej. Reunión con el equipo'} autoFocus={isNew} />
      <Field label="Descripción" value={description} onChangeText={setDescription} multiline placeholder="Opcional" />

      <DateTimeField
        label={kind === 'task' ? 'Fecha y hora' : 'Inicio'}
        value={start}
        onChange={(d) => {
          const dur = end.getTime() - start.getTime();
          setStart(d);
          setEnd(new Date(d.getTime() + Math.max(dur, 15 * MIN)));
        }}
      />
      {kind === 'event' ? (
        <DateTimeField label="Fin" value={end} onChange={setEnd} />
      ) : (
        <>
          <Label>Duración estimada</Label>
          <Chips value={estimated} onChange={setEstimated} options={DURATIONS.map((m) => ({ value: m, label: formatDuration(m * 60) }))} />
        </>
      )}

      <Label>Categoría</Label>
      <Chips
        value={categoryId}
        onChange={setCategoryId}
        options={[{ value: null, label: 'Ninguna' }, ...categories.map((x) => ({ value: x.id as string | null, label: x.name, color: x.color }))]}
      />

      <Label>Prioridad</Label>
      <Chips value={priority} onChange={setPriority} options={[{ value: 0 as const, label: 'Baja' }, { value: 1 as const, label: 'Media' }, { value: 2 as const, label: 'Alta' }]} />

      <Label>Aviso</Label>
      <Chips value={remind} onChange={setRemind} options={REMIND.map((m) => ({ value: m, label: m === 0 ? 'A la hora' : `${m} min antes` }))} />

      <Label>Repetir</Label>
      <Chips
        value={recurrence}
        onChange={setRecurrence}
        options={[
          { value: null, label: 'No' },
          { value: 'daily' as const, label: 'Cada día' },
          { value: 'weekly' as const, label: 'Cada semana' },
          { value: 'monthly' as const, label: 'Cada mes' },
        ]}
      />

      <Card>
        <SwitchRow
          label="Respaldar en Google Calendar"
          hint="Crea un evento único con la hora y un código. No incluye el contenido de la tarea. Si no hay internet, queda en la lista temporal."
          value={backup}
          onChange={async (v) => {
            setBackup(v);
            if (v && !(await hasCalendarPermission())) {
              const ok = await requestCalendarPermission();
              if (!ok) Alert.alert('Calendario', 'Sin permiso de calendario el respaldo queda en la lista temporal. Puedes activarlo en Ajustes.');
            }
          }}
        />
        {ex?.link && current && <Body muted style={{ fontSize: 13 }}>Respaldado: {eventCode(current)}</Body>}
        {ex?.queued && (
          <Body muted style={{ fontSize: 13 }}>
            En lista temporal{ex.queued.lastError ? ` · último error: ${ex.queued.lastError}` : ' · se enviará al haber conexión'}
          </Body>
        )}
      </Card>

      {(ex?.income ?? []).length > 0 && (
        <Card>
          <Label>Ingresos vinculados</Label>
          {ex!.income.map((m) => (
            <View key={m.id} style={styles.row}>
              <Body style={{ flex: 1 }}>{m.concept}</Body>
              <Body>{formatMoney(m.amountCents)}</Body>
            </View>
          ))}
        </Card>
      )}

      <Button title={isNew ? 'Crear' : 'Guardar cambios'} icon="save-outline" onPress={save} />
      {!isNew && (
        <>
          <Button
            variant="secondary"
            title="Registrar ingreso de esta tarea"
            icon="cash-outline"
            onPress={() => router.push({ pathname: '/dinero/[id]', params: { id: 'nuevo', kind: 'income', itemId: params.id } })}
          />
          <Button variant="ghost" title="Eliminar" icon="trash-outline" onPress={remove} />
        </>
      )}
      <SectionHeader>{' '}</SectionHeader>
    </Screen>
  );
}
