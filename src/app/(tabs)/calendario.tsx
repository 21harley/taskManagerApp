import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Calendar, LocaleConfig } from 'react-native-calendars';
import type { Item } from '@/db/types';
import { listItemsInRange } from '@/db/repos/items';
import { addDays, addMonths, dayKey, endOfDay, formatDate, formatMonth, formatShortDate, fromDayKey, startOfDay, startOfMonth, startOfWeek } from '@/lib/dates';
import { useQuery } from '@/lib/useQuery';
import { Body, Empty, Fab, IconButton, Screen, Segmented, SectionHeader, Title, styles } from '@/ui/components';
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

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of items) {
      const k = dayKey(i.startAt);
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return m;
  }, [items]);

  const marked = useMemo(() => {
    const out: Record<string, object> = {};
    byDay.forEach((list, k) => {
      const pending = list.some((i) => i.status === 'pending');
      out[k] = { marked: true, dotColor: pending ? c.primary : c.success };
    });
    out[selected] = { ...(out[selected] ?? {}), selected: true, selectedColor: c.primary };
    return out;
  }, [byDay, selected, c]);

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
            {(byDay.get(selected) ?? []).length === 0 ? (
              <Empty icon="calendar-clear-outline" text="Nada agendado este día." />
            ) : (
              byDay.get(selected)!.map((i) => row(i))
            )}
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
            const list = byDay.get(k) ?? [];
            return (
              <View key={k} style={{ gap: space.sm }}>
                <SectionHeader right={<IconButton icon="add" label="Agregar" onPress={() => newAt(d)} />}>
                  {formatDate(d)}{k === dayKey(Date.now()) ? ' · hoy' : ''}
                </SectionHeader>
                {list.length === 0 ? <Body muted>—</Body> : list.map((i) => row(i))}
              </View>
            );
          })}

        {mode === 'day' && (
          <View style={{ gap: 2 }}>
            {Array.from({ length: 24 }, (_, h) => h).map((h) => {
              const list = items.filter((i) => new Date(i.startAt).getHours() === h);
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
