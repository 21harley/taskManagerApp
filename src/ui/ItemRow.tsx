import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { Category, Item } from '../db/types';
import { addDays, formatDuration, formatShortDate, formatTime, isSameDay } from '../lib/dates';
import * as items from '../services/items';
import { radius, space, useColors } from './theme';

const PRIORITY = ['Baja', 'Media', 'Alta'];

export function showItemActions(item: Item, running: boolean) {
  // Mañana (respecto de hoy) a la misma hora.
  const original = new Date(item.startAt);
  const nextDay = addDays(Date.now(), 1);
  nextDay.setHours(original.getHours(), original.getMinutes(), 0, 0);
  Alert.alert(item.title, undefined, [
    item.status !== 'done'
      ? { text: 'Marcar lograda', onPress: () => items.setStatus(item.id, 'done') }
      : { text: 'Marcar pendiente', onPress: () => items.setStatus(item.id, 'pending') },
    item.status !== 'failed'
      ? { text: 'Marcar no lograda', onPress: () => items.setStatus(item.id, 'failed') }
      : { text: 'Marcar pendiente', onPress: () => items.setStatus(item.id, 'pending') },
    { text: 'Reprogramar a mañana', onPress: () => items.reschedule(item.id, nextDay.getTime()) },
    item.kind === 'task'
      ? running
        ? { text: 'Detener cronómetro', onPress: () => items.stopTimer() }
        : { text: 'Iniciar cronómetro', onPress: () => items.startTimer(item.id) }
      : { text: 'Editar', onPress: () => router.push(`/tarea/${item.id}`) },
    { text: 'Cancelar', style: 'cancel' },
  ]);
}

export function ItemRow({
  item,
  category,
  seconds,
  running,
  showDate,
}: {
  item: Item;
  category?: Category;
  seconds?: number;
  running?: boolean;
  showDate?: boolean;
}) {
  const c = useColors();
  const done = item.status === 'done';
  const failed = item.status === 'failed';
  const overdue = item.status === 'pending' && item.startAt < Date.now() && !isSameDay(item.startAt, Date.now());
  const icon = item.kind === 'event' ? 'calendar-outline' : done ? 'checkmark-circle' : failed ? 'close-circle' : 'ellipse-outline';
  const iconColor = done ? c.success : failed ? c.danger : c.muted;

  const toggle = () => {
    if (item.kind === 'event') return router.push(`/tarea/${item.id}`);
    items.setStatus(item.id, done ? 'pending' : 'done');
  };

  const meta = [
    showDate || overdue ? `${formatShortDate(item.startAt)} ${formatTime(item.startAt)}` : formatTime(item.startAt),
    item.endAt ? `– ${formatTime(item.endAt)}` : null,
    category?.name,
    item.priority === 2 ? 'Prioridad alta' : null,
    seconds ? `⏱ ${formatDuration(seconds)}` : null,
    item.recurrence ? '↻' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push(`/tarea/${item.id}`)}
      onLongPress={() => showItemActions(item, !!running)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        backgroundColor: c.card,
        borderRadius: radius.md,
        padding: space.md,
        borderWidth: 1,
        borderColor: running ? c.primary : c.border,
        borderLeftWidth: 4,
        borderLeftColor: category?.color ?? c.border,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Pressable
        hitSlop={10}
        onPress={toggle}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={`Marcar ${item.title}`}
      >
        <Ionicons name={icon} size={26} color={iconColor} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text
          style={{ color: c.text, fontSize: 16, fontWeight: '500', textDecorationLine: done ? 'line-through' : 'none', opacity: done || failed ? 0.6 : 1 }}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        <Text style={{ color: overdue ? c.danger : c.muted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {running && <Ionicons name="timer" size={20} color={c.primary} />}
    </Pressable>
  );
}

export { PRIORITY };
