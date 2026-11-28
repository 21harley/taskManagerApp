import React, { useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as itemsRepo from '@/db/repos/items';
import { getItem } from '@/db/repos/items';
import { secondsByItem } from '@/db/repos/time';
import { getSettings, listQueue } from '@/db/repos/misc';
import { endOfDay, formatClock, formatDate, HOUR, startOfDay } from '@/lib/dates';
import { useQuery } from '@/lib/useQuery';
import { getNotificationState } from '@/services/notifications';
import * as items from '@/services/items';
import { Banner, Body, Button, Card, Empty, Fab, IconButton, ProgressBar, Screen, SectionHeader, Subtitle, Title, styles } from '@/ui/components';
import { ItemRow } from '@/ui/ItemRow';
import { useCategories, useRunningTimer, useTick } from '@/ui/hooks';
import { radius, useColors } from '@/ui/theme';

export default function HoyScreen() {
  const c = useColors();
  const [quick, setQuick] = useState('');
  const { byId } = useCategories();
  const running = useRunningTimer();
  useTick(1000, !!running);

  const { data } = useQuery(async () => {
    const now = Date.now();
    const from = startOfDay(now).getTime();
    const to = endOfDay(now).getTime();
    const [today, overdue, settings, notif, queue] = await Promise.all([
      itemsRepo.listItemsInRange(from, to),
      itemsRepo.listOverdue(from),
      getSettings(),
      getNotificationState(),
      listQueue(),
    ]);
    const secs = await secondsByItem([...today, ...overdue].map((i) => i.id));
    const runningItem = running ? await getItem(running.itemId) : null;
    return { today, overdue, settings, notif, queue, secs, runningItem };
  }, [running?.id]);

  if (!data) return <Screen>{null}</Screen>;

  const tasks = data.today.filter((i) => i.kind === 'task');
  const events = data.today.filter((i) => i.kind === 'event');
  const pending = tasks.filter((t) => t.status === 'pending');
  const closed = tasks.filter((t) => t.status !== 'pending');
  const done = tasks.filter((t) => t.status === 'done').length;
  const progress = tasks.length ? done / tasks.length : 0;
  const reviewTime = new Date().getHours() >= data.settings.dayReviewHour;

  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    // Próxima hora en punto, sin pasar de hoy.
    const start = new Date(Math.min(Math.ceil((Date.now() + 1) / HOUR) * HOUR, endOfDay(Date.now()).getTime() - 60_000));
    try {
      await items.saveItem({
        kind: 'task',
        title,
        description: '',
        startAt: start.getTime(),
        endAt: null,
        estimatedMin: 30,
        priority: 1,
        categoryId: null,
        remindBeforeMin: 10,
        backupCalendar: false,
        recurrence: null,
      });
      setQuick('');
    } catch (e) {
      Alert.alert('No se pudo crear', String(e instanceof Error ? e.message : e));
    }
  };

  const runningSecs = running ? (Date.now() - running.startAt) / 1000 : 0;

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Title right={<IconButton icon="settings-outline" label="Ajustes" onPress={() => router.push('/ajustes')} />}>Hoy</Title>
        <Subtitle>{formatDate(Date.now())}</Subtitle>

        {!data.notif.granted && (
          <Banner icon="notifications-off-outline" tone="danger" text="Las notificaciones están desactivadas. Los avisos se respaldan en el calendario." action={{ label: 'Revisar', onPress: () => router.push('/ajustes') }} />
        )}
        {data.notif.granted && !data.notif.exactAlarms && (
          <Banner icon="alarm-outline" text="Sin alarmas exactas los avisos pueden retrasarse." action={{ label: 'Activar', onPress: () => router.push('/ajustes') }} />
        )}
        {data.queue.length > 0 && (
          <Banner icon="cloud-offline-outline" tone="primary" text={`${data.queue.length} recordatorio(s) esperando para enviarse a Google Calendar.`} action={{ label: 'Ver', onPress: () => router.push('/ajustes') }} />
        )}

        {running && data.runningItem && (
          <Card style={{ borderColor: c.primary }}>
            <Body muted>En curso</Body>
            <Text style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>{data.runningItem.title}</Text>
            <View style={styles.row}>
              <Text style={{ color: c.primary, fontSize: 30, fontWeight: '700', flex: 1, fontVariant: ['tabular-nums'] }}>{formatClock(runningSecs)}</Text>
              <Button title="Detener" icon="stop" onPress={() => items.stopTimer()} />
            </View>
          </Card>
        )}

        <Card>
          <View style={styles.row}>
            <Body style={{ flex: 1 }}>Progreso del día</Body>
            <Body muted>{done} de {tasks.length}</Body>
          </View>
          <ProgressBar value={progress} color={c.success} />
        </Card>

        <View style={[styles.row, { gap: 8 }]}>
          <TextInput
            value={quick}
            onChangeText={setQuick}
            onSubmitEditing={addQuick}
            placeholder="Tarea rápida para hoy…"
            placeholderTextColor={c.muted}
            returnKeyType="done"
            style={{ flex: 1, backgroundColor: c.card, borderColor: c.border, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10, color: c.text, fontSize: 16 }}
          />
          <IconButton icon="add-circle" label="Agregar tarea rápida" onPress={addQuick} />
        </View>

        {reviewTime && pending.length > 0 && (
          <Banner icon="moon-outline" tone="primary" text={`Cierre del día: quedan ${pending.length} tarea(s) sin marcar. Mantén pulsada cada una para marcarla o reprogramarla.`} />
        )}

        {data.overdue.length > 0 && (
          <>
            <SectionHeader>Atrasadas</SectionHeader>
            {data.overdue.map((i) => (
              <ItemRow key={i.id} item={i} category={byId.get(i.categoryId ?? '')} seconds={data.secs[i.id]} running={running?.itemId === i.id} />
            ))}
          </>
        )}

        <SectionHeader>Eventos del día</SectionHeader>
        {events.length === 0 ? (
          <Body muted>Sin eventos hoy.</Body>
        ) : (
          events.map((i) => <ItemRow key={i.id} item={i} category={byId.get(i.categoryId ?? '')} />)
        )}

        <SectionHeader>Tareas pendientes</SectionHeader>
        {pending.length === 0 ? (
          <Empty icon="checkmark-done-outline" text={tasks.length ? '¡Todo listo por hoy!' : 'No hay tareas para hoy. Agrega una arriba o con el botón +.'} />
        ) : (
          pending.map((i) => (
            <ItemRow key={i.id} item={i} category={byId.get(i.categoryId ?? '')} seconds={data.secs[i.id]} running={running?.itemId === i.id} />
          ))
        )}

        {closed.length > 0 && (
          <>
            <SectionHeader>Cerradas</SectionHeader>
            {closed.map((i) => (
              <ItemRow key={i.id} item={i} category={byId.get(i.categoryId ?? '')} seconds={data.secs[i.id]} />
            ))}
          </>
        )}
        <Body muted style={{ fontSize: 13 }}>Consejo: mantén pulsada una tarea para marcarla, reprogramarla o iniciar el cronómetro.</Body>
      </Screen>
      <Fab onPress={() => router.push('/tarea/nuevo')} />
    </View>
  );
}
