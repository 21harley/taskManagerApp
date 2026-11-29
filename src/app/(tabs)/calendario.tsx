import React, { useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Calendar, LocaleConfig } from 'react-native-calendars';
import type { Item } from '@/db/types';
import { listItemsInRange } from '@/db/repos/items';
import { getSettings, listQueue } from '@/db/repos/misc';
import { addDays, addMonths, dayKey, endOfDay, formatDate, formatShortDate, formatTime, fromDayKey, startOfDay, startOfMonth, startOfWeek } from '@/lib/dates';
import { emitChange } from '@/lib/events';
import { useQuery } from '@/lib/useQuery';
import {
  describeSync,
  hasCalendarPermission,
  listExternalEvents,
  listWritableCalendars,
  processQueue,
  requestCalendarPermission,
  sendAllToCalendar,
  type ExternalEvent,
} from '@/services/calendarSync';
import { Body, Button, Card, Empty, Fab, IconButton, Screen, Segmented, SectionHeader, Title, styles } from '@/ui/components';
import { ItemRow } from '@/ui/ItemRow';
import { useCategories } from '@/ui/hooks';
import { radius, space, useColors } from '@/ui/theme';

LocaleConfig.locales.es = {
  monthNames: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
  monthNamesShort: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
  dayNames: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
  dayNamesShort: ['D', 'L', 'M', 'X', 'J', 'V', 'S'],
  today: 'Hoy',
};
LocaleConfig.defaultLocale = 'es';

type Mode = 'month' | 'week' | 'day';

export default function CalendarioScreen() {
  const c = useColors();
  const [mode, setMode] = useState<Mode>('month');
  const [selected, setSelected] = useState(dayKey(Date.now()));
  const [visibleMonth, setVisibleMonth] = useState(startOfMonth(Date.now()));
  const { byId } = useCategories();
  const sel = fromDayKey(selected);

  const range = useMemo(() => {
    if (mode === 'month') {
      // Incluye los días visibles del mes anterior y siguiente.
      return { from: addDays(visibleMonth, -7).getTime(), to: addDays(addMonths(visibleMonth, 1), 14).getTime() };
    }
    if (mode === 'week') {
      const w = startOfWeek(sel);
      return { from: w.getTime(), to: addDays(w, 7).getTime() };
    }
    return { from: startOfDay(sel).getTime(), to: endOfDay(sel).getTime() };
  }, [mode, selected, visibleMonth.getTime()]);

  const { data: items = [] } = useQuery(() => listItemsInRange(range.from, range.to), [range.from, range.to]);

  // Estado de Google Calendar y eventos del teléfono (solo lectura).
  const { data: google, reload: reloadGoogle } = useQuery(async () => {
    const granted = await hasCalendarPermission();
    if (!granted) return { granted, events: [] as ExternalEvent[], queue: 0, always: false, hasGoogle: false };
    const [events, queue, settings, cals] = await Promise.all([
      listExternalEvents(range.from, range.to).catch(() => [] as ExternalEvent[]),
      listQueue(),
      getSettings(),
      listWritableCalendars(),
    ]);
    return { granted, events, queue: queue.length, always: settings.calendarBackup === 'always', hasGoogle: cals.some((x) => x.isGoogle) };
  }, [range.from, range.to]);
  const [syncing, setSyncing] = useState(false);
  const events = google?.events ?? [];

  const connect = async () => {
    const ok = await requestCalendarPermission();
    if (!ok) {
      Alert.alert('Calendario', 'Permite el acceso al calendario en los ajustes del teléfono.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Abrir ajustes', onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    await processQueue().catch(() => {});
    emitChange();
    reloadGoogle();
  };

  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await processQueue();
      Alert.alert('Google Calendar', `${describeSync(r)}\nLos eventos de Google se actualizan cuando el teléfono sincroniza la cuenta.`);
    } finally {
      setSyncing(false);
      emitChange();
    }
  };

  const sendAll = () =>
    Alert.alert(
      'Enviar tareas a Google Calendar',
      'Se creará un evento por cada tarea o evento pendiente, y también por los nuevos. Por privacidad, el evento solo dice "Abrir app: tarea pendiente" con la hora.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Enviar',
          onPress: async () => {
            setSyncing(true);
            try {
              const r = await sendAllToCalendar();
              Alert.alert('Google Calendar', `${r.queued} elemento(s) en la lista. ${describeSync(r)}`);
            } finally {
              setSyncing(false);
              emitChange();
            }
          },
        },
      ]
    );

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of items) {
      const k = dayKey(i.startAt);
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return m;
  }, [items]);

  const eventsByDay = useMemo(() => {
    const m = new Map<string, ExternalEvent[]>();
    for (const e of events) {
      // Un evento de varios días aparece en cada día que cubre.
      let d = startOfDay(e.startAt);
      const last = e.endAt > e.startAt ? e.endAt - 1 : e.startAt;
      for (let n = 0; d.getTime() <= last && n < 62; n++) {
        const k = dayKey(d);
        m.set(k, [...(m.get(k) ?? []), e]);
        d = addDays(d, 1);
      }
    }
    return m;
  }, [events]);

  const marked = useMemo(() => {
    const out: Record<string, object> = {};
    const keys = new Set([...byDay.keys(), ...eventsByDay.keys()]);
    keys.forEach((k) => {
      const list = byDay.get(k) ?? [];
      const color = list.length === 0 ? c.muted : list.some((i) => i.status === 'pending') ? c.primary : c.success;
      out[k] = { marked: true, dotColor: color };
    });
    out[selected] = { ...(out[selected] ?? {}), selected: true, selectedColor: c.primary };
    return out;
  }, [byDay, eventsByDay, selected, c]);

  const openEvent = (e: ExternalEvent) => {
    if (Platform.OS === 'android') Linking.openURL(`content://com.android.calendar/events/${e.id}`).catch(() => {});
  };

  const eventRow = (e: ExternalEvent) => (
    <Pressable
      key={`g-${e.id}-${e.startAt}`}
      onPress={() => openEvent(e)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.card }}
    >
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: e.color ?? c.muted }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 15 }} numberOfLines={2}>{e.title}</Text>
        <Text style={{ color: c.muted, fontSize: 12 }}>
          {e.allDay ? 'Todo el día' : `${formatTime(e.startAt)} – ${formatTime(e.endAt)}`} · {e.calendar || 'Calendario'}
        </Text>
      </View>
    </Pressable>
  );

  const dayContent = (k: string, emptyText?: string) => {
    const list = byDay.get(k) ?? [];
    const evs = eventsByDay.get(k) ?? [];
    if (list.length === 0 && evs.length === 0) return emptyText ? <Empty icon="calendar-clear-outline" text={emptyText} /> : <Body muted>—</Body>;
    return (
      <>
        {list.map((i) => row(i))}
        {evs.map(eventRow)}
      </>
    );
  };

  const syncCard = !google ? null : !google.granted ? (
    <Card>
      <Body>Conecta Google Calendar para ver aquí tus eventos y respaldar tus tareas.</Body>
      <Button small icon="logo-google" title="Conectar Google Calendar" onPress={connect} />
    </Card>
  ) : (
    <Card>
      <View style={[styles.row, { gap: space.sm }]}>
        <Body style={{ flex: 1 }}>
          {google.hasGoogle ? 'Google Calendar conectado' : 'Calendario conectado'}
          {google.queue > 0 ? ` · ${google.queue} por enviar` : ''}
        </Body>
        <Button small variant="secondary" icon="sync" title={syncing ? 'Enviando…' : 'Sincronizar'} onPress={syncNow} disabled={syncing} />
      </View>
      {!google.hasGoogle && <Body muted style={{ fontSize: 12 }}>No hay una cuenta de Google en el teléfono. Agrégala en Ajustes del teléfono → Cuentas.</Body>}
      {!google.always && (
        <Button small variant="ghost" icon="cloud-upload-outline" title="Enviar mis tareas a Google Calendar" onPress={sendAll} disabled={syncing} />
      )}
    </Card>
  );

  const shift = (n: number) => {
    const d = mode === 'week' ? addDays(sel, 7 * n) : addDays(sel, n);
    setSelected(dayKey(d));
  };

  const newAt = (d: Date, hour?: number) => {
    const x = new Date(d);
    x.setHours(hour ?? Math.min(23, new Date().getHours() + 1), 0, 0, 0);
    router.push({ pathname: '/tarea/nuevo', params: { start: String(x.getTime()) } });
  };

  const row = (i: Item, showDate = false) => <ItemRow key={i.id} item={i} category={byId.get(i.categoryId ?? '')} showDate={showDate} />;

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Title>Calendario</Title>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'month', label: 'Mes' },
            { value: 'week', label: 'Semana' },
            { value: 'day', label: 'Día' },
          ]}
        />
        {syncCard}

        {mode === 'month' && (
          <>
            <Calendar
              key={c.bg}
              current={selected}
              firstDay={1}
              markedDates={marked}
              onDayPress={(d) => setSelected(d.dateString)}
              onMonthChange={(m) => setVisibleMonth(new Date(m.year, m.month - 1, 1))}
              style={{ borderRadius: radius.md, borderWidth: 1, borderColor: c.border, overflow: 'hidden' }}
              theme={{
                calendarBackground: c.card,
                dayTextColor: c.text,
                monthTextColor: c.text,
                textSectionTitleColor: c.muted,
                todayTextColor: c.primary,
                arrowColor: c.primary,
                textDisabledColor: c.border,
                selectedDayTextColor: c.primaryText,
              }}
            />
            <SectionHeader>{formatDate(sel)}</SectionHeader>
            {dayContent(selected, 'Nada agendado este día.')}
          </>
        )}

        {mode !== 'month' && (
          <View style={styles.row}>
            <IconButton icon="chevron-back" label="Anterior" onPress={() => shift(-1)} />
            <Pressable style={{ flex: 1, alignItems: 'center' }} onPress={() => setSelected(dayKey(Date.now()))}>
              <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }}>
                {mode === 'week'
                  ? `${formatShortDate(startOfWeek(sel))} – ${formatShortDate(addDays(startOfWeek(sel), 6))}`
                  : formatDate(sel)}
              </Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>Tocar para ir a hoy</Text>
            </Pressable>
            <IconButton icon="chevron-forward" label="Siguiente" onPress={() => shift(1)} />
          </View>
        )}

        {mode === 'week' &&
          Array.from({ length: 7 }, (_, n) => addDays(startOfWeek(sel), n)).map((d) => {
            const k = dayKey(d);
            return (
              <View key={k} style={{ gap: space.sm }}>
                <SectionHeader right={<IconButton icon="add" label="Agregar" onPress={() => newAt(d)} />}>
                  {formatDate(d)}{k === dayKey(Date.now()) ? ' · hoy' : ''}
                </SectionHeader>
                {dayContent(k)}
              </View>
            );
          })}

        {mode === 'day' && (
          <View style={{ gap: 2 }}>
            {(eventsByDay.get(selected) ?? []).filter((e) => e.allDay || e.startAt < startOfDay(sel).getTime()).map(eventRow)}
            {Array.from({ length: 24 }, (_, h) => h).map((h) => {
              const list = items.filter((i) => new Date(i.startAt).getHours() === h);
              const evs = (eventsByDay.get(selected) ?? []).filter(
                (e) => !e.allDay && e.startAt >= startOfDay(sel).getTime() && new Date(e.startAt).getHours() === h
              );
              const nowHour = dayKey(sel) === dayKey(Date.now()) && new Date().getHours() === h;
              return (
                <View key={h} style={{ flexDirection: 'row', gap: space.sm, minHeight: 44 }}>
                  <Pressable onPress={() => newAt(sel, h)} style={{ width: 52, paddingTop: 4 }}>
                    <Text style={{ color: nowHour ? c.primary : c.muted, fontWeight: nowHour ? '700' : '400', fontVariant: ['tabular-nums'] }}>
                      {String(h).padStart(2, '0')}:00
                    </Text>
                  </Pressable>
                  <View style={{ flex: 1, gap: 4, borderTopWidth: 1, borderTopColor: nowHour ? c.primary : c.border, paddingTop: 4 }}>
                    {list.map((i) => row(i))}
                    {evs.map(eventRow)}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </Screen>
      <Fab onPress={() => newAt(sel)} />
    </View>
  );
}
