import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { countByStatus } from '@/db/repos/items';
import { listTimeInRange } from '@/db/repos/time';
import * as moneyRepo from '@/db/repos/money';
import { setDistracting, usageInRange } from '@/db/repos/misc';
import { addDays, addMonths, dayKey, formatDuration, formatMonth, formatShortDate, HOUR, startOfDay, startOfMonth, startOfWeek } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { emitChange } from '@/lib/events';
import { useQuery } from '@/lib/useQuery';
import { isUsageStatsAvailable, openUsageSettings, snapshotUsage, usageDuringTasks, usageReady } from '@/services/usage';
import { BarList, Body, Button, Card, IconButton, Screen, Segmented, SectionHeader, Stat, Title, styles } from '@/ui/components';
import { useCategories } from '@/ui/hooks';
import { space, useColors } from '@/ui/theme';

type Period = 'day' | 'week' | 'month';

function rangeFor(period: Period, anchor: Date) {
  if (period === 'day') {
    const from = startOfDay(anchor);
    return { from, to: addDays(from, 1), label: formatShortDate(from) };
  }
  if (period === 'week') {
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 7), label: `${formatShortDate(from)} – ${formatShortDate(addDays(from, 6))}` };
  }
  const from = startOfMonth(anchor);
  return { from, to: addMonths(from, 1), label: formatMonth(from) };
}

export default function ControlScreen() {
  const c = useColors();
  const [period, setPeriod] = useState<Period>('week');
  const [anchor, setAnchor] = useState(new Date());
  const { byId } = useCategories();
  const r = rangeFor(period, anchor);
  const from = r.from.getTime();
  const to = r.to.getTime();

  const { data } = useQuery(async () => {
    const [counts, time, totals, linkedIncome, linkedSecs, spendByCat] = await Promise.all([
      countByStatus(from, to),
      listTimeInRange(from, to),
      moneyRepo.totalsInRange(from, to),
      moneyRepo.linkedIncomeInRange(from, to),
      moneyRepo.secondsOnLinkedTasks(from, to),
      moneyRepo.variableByCategory(from, to),
    ]);
    const ready = usageReady();
    if (ready) await snapshotUsage(7).catch(() => {});
    const usage = ready ? await usageInRange(dayKey(from), dayKey(to)) : [];
    const duringTasks = ready && period !== 'month' ? await usageDuringTasks(from, to).catch(() => []) : [];
    return { counts, time, totals, linkedIncome, linkedSecs, spendByCat, usage, duringTasks, ready };
  }, [from, to, period]);

  const shift = (n: number) => {
    setAnchor(period === 'day' ? addDays(anchor, n) : period === 'week' ? addDays(anchor, 7 * n) : addMonths(anchor, n));
  };

  const d = data;
  const taskSecs = (d?.time ?? []).reduce((s, e) => s + e.seconds, 0);
  const closed = (d?.counts.done ?? 0) + (d?.counts.failed ?? 0);
  const rate = closed ? (d!.counts.done / closed) * 100 : 0;
  const perHour = d && d.linkedSecs > 0 ? Math.round(d.linkedIncome / (d.linkedSecs / 3600)) : null;

  const byCat = new Map<string, number>();
  (d?.time ?? []).forEach((e) => byCat.set(e.categoryId ?? '', (byCat.get(e.categoryId ?? '') ?? 0) + e.seconds));
  const catRows = [...byCat.entries()]
    .map(([id, s]) => ({ label: byId.get(id)?.name ?? 'Sin categoría', value: s, color: byId.get(id)?.color }))
    .sort((a, b) => b.value - a.value);

  const phoneSecs = (d?.usage ?? []).reduce((s, u) => s + u.seconds, 0);
  const distractingSecs = (d?.usage ?? []).filter((u) => u.distracting === 1).reduce((s, u) => s + u.seconds, 0);

  const toggleDistracting = (pkg: string, name: string, current: boolean) =>
    Alert.alert(name, current ? '¿Quitar de apps distractoras?' : '¿Marcar como app distractora?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: current ? 'Quitar' : 'Marcar',
        onPress: async () => {
          await setDistracting(pkg, !current);
          emitChange();
        },
      },
    ]);

  return (
    <Screen>
      <Title>Control</Title>
      <Segmented
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'day', label: 'Día' },
          { value: 'week', label: 'Semana' },
          { value: 'month', label: 'Mes' },
        ]}
      />
      <View style={styles.row}>
        <IconButton icon="chevron-back" label="Anterior" onPress={() => shift(-1)} />
        <Pressable style={{ flex: 1 }} onPress={() => setAnchor(new Date())}>
          <Text style={{ textAlign: 'center', color: c.text, fontWeight: '600', fontSize: 16 }}>{r.label}</Text>
        </Pressable>
        <IconButton icon="chevron-forward" label="Siguiente" onPress={() => shift(1)} />
      </View>

      <SectionHeader>Dinero</SectionHeader>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Stat label="Dinero generado" value={formatMoney(d?.totals.incomeDone ?? 0)} tone="success" />
        <Stat label="Gasto" value={formatMoney((d?.totals.fixedDone ?? 0) + (d?.totals.variable ?? 0))} tone="danger" />
        <Stat label="Balance" value={formatMoney(d?.totals.balance ?? 0)} tone={(d?.totals.balance ?? 0) >= 0 ? 'success' : 'danger'} />
        <Stat label="Ingreso por hora" value={perHour != null ? formatMoney(perHour) : '—'} />
      </View>
      {perHour == null && <Body muted style={{ fontSize: 13 }}>El ingreso por hora aparece al vincular ingresos recibidos con tareas que tengan tiempo registrado.</Body>}

      <SectionHeader>Tiempo y tareas</SectionHeader>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Stat label="Tiempo en tareas" value={formatDuration(taskSecs)} />
        <Stat label="Cumplimiento" value={closed ? `${Math.round(rate)} %` : '—'} />
        <Stat label="Tareas logradas" value={String(d?.counts.done ?? 0)} tone="success" />
        <Stat label="Tareas no logradas" value={String(d?.counts.failed ?? 0)} tone="danger" />
      </View>
      {(d?.counts.pending ?? 0) > 0 && <Body muted style={{ fontSize: 13 }}>{d!.counts.pending} tarea(s) del periodo siguen pendientes.</Body>}

      {catRows.length > 0 && (
        <Card>
          <Body muted>Tiempo por categoría</Body>
          <BarList rows={catRows} format={formatDuration} />
        </Card>
      )}

      {(d?.spendByCat ?? []).length > 0 && (
        <Card>
          <Body muted>Gasto por categoría</Body>
          <BarList
            rows={d!.spendByCat.map((s) => ({ label: byId.get(s.categoryId ?? '')?.name ?? 'Sin categoría', value: s.cents, color: byId.get(s.categoryId ?? '')?.color }))}
            format={formatMoney}
          />
        </Card>
      )}

      <SectionHeader>Uso del teléfono</SectionHeader>
      {!isUsageStatsAvailable ? (
        <Body muted>El módulo de uso no está en este binario. Compila la app con `npx expo run:android`.</Body>
      ) : !d?.ready ? (
        <Card>
          <Body>Para unir tus tareas con el tiempo de uso del teléfono, permite el “Acceso a datos de uso”.</Body>
          <Body muted style={{ fontSize: 13 }}>
            En la lista busca “Gestor de Tiempo” (no Bienestar digital), entra y activa “Permitir acceso de uso”. Al volver, esta sección se actualiza sola.
          </Body>
          <Body muted style={{ fontSize: 13 }}>
            Bienestar digital y Family Link no ofrecen una API a otras apps. Se usan los mismos datos del sistema, así que las cifras pueden diferir un poco.
          </Body>
          <Button title="Abrir ajustes de acceso" icon="open-outline" onPress={openUsageSettings} />
        </Card>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Stat label="Uso total" value={formatDuration(phoneSecs)} />
            <Stat label="En apps distractoras" value={formatDuration(distractingSecs)} tone={distractingSecs > taskSecs ? 'danger' : undefined} />
          </View>
          <Card>
            <Body muted>Tareas vs. distracciones</Body>
            <BarList
              rows={[
                { label: 'Tiempo en tareas', value: taskSecs, color: c.success },
                { label: 'Apps distractoras', value: distractingSecs, color: c.danger },
              ]}
              format={formatDuration}
            />
          </Card>
          <Card>
            <Body muted>Apps más usadas (mantén pulsada para marcar como distractora)</Body>
            {(d.usage ?? []).slice(0, 10).map((u) => (
              <Pressable key={u.package} onLongPress={() => toggleDistracting(u.package, u.app_name, u.distracting === 1)} style={[styles.row, { paddingVertical: 4 }]}>
                <Body style={{ flex: 1, color: u.distracting === 1 ? c.danger : c.text }}>
                  {u.distracting === 1 ? '⚠ ' : ''}
                  {u.app_name}
                </Body>
                <Body muted>{formatDuration(u.seconds)}</Body>
              </Pressable>
            ))}
            {d.usage.length === 0 && <Body muted>Sin datos todavía.</Body>}
          </Card>
          {d.duringTasks.length > 0 && (
            <Card>
              <Body muted>Uso del teléfono mientras corría el cronómetro</Body>
              {d.duringTasks.slice(0, 8).map((t) => (
                <View key={t.itemId} style={{ gap: 2, paddingVertical: 4 }}>
                  <View style={styles.row}>
                    <Body style={{ flex: 1 }}>{t.title}</Body>
                    <Body muted>{formatDuration(t.taskSeconds)}</Body>
                  </View>
                  <Body muted style={{ fontSize: 13 }}>
                    Teléfono: {formatDuration(t.phoneSeconds)}
                    {t.distractingSeconds > 0 ? ` · distracción: ${formatDuration(t.distractingSeconds)}` : ''}
                    {t.topApps.length ? ` · ${t.topApps.map((a) => a.appName).join(', ')}` : ''}
                  </Body>
                </View>
              ))}
            </Card>
          )}
          {period === 'month' && <Body muted style={{ fontSize: 13 }}>El cruce con cada tarea se muestra en las vistas de día y semana. Android guarda el detalle de uso solo unos días.</Body>}
        </>
      )}
      <Body muted style={{ fontSize: 12 }}>Datos al {new Date(Math.min(Date.now(), to - HOUR)).toLocaleDateString()}</Body>
    </Screen>
  );
}
