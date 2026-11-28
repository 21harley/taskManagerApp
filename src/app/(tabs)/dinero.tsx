import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { MoneyEntry, MoneyKind } from '@/db/types';
import * as repo from '@/db/repos/money';
import { addMonths, formatMonth, formatShortDate, startOfMonth } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { useQuery } from '@/lib/useQuery';
import * as money from '@/services/money';
import { Body, Button, Card, Empty, Fab, IconButton, Screen, Segmented, SectionHeader, Stat, Title, styles } from '@/ui/components';
import { useCategories } from '@/ui/hooks';
import { radius, space, useColors } from '@/ui/theme';

const TABS: { value: MoneyKind; label: string }[] = [
  { value: 'income', label: 'Generación' },
  { value: 'fixed', label: 'Fijos' },
  { value: 'variable', label: 'Variables' },
];

function EntryRow({ e, color }: { e: MoneyEntry; color?: string }) {
  const c = useColors();
  const done = e.status === 'done';
  const doneLabel = e.kind === 'income' ? 'recibido' : 'pagado';
  return (
    <Pressable
      onPress={() => router.push(`/dinero/${e.id}`)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        backgroundColor: c.card,
        borderRadius: radius.md,
        padding: space.md,
        borderWidth: 1,
        borderColor: c.border,
        borderLeftWidth: 4,
        borderLeftColor: color ?? c.border,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Pressable hitSlop={10} onPress={() => money.toggleEntry(e)} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={`Marcar ${e.concept} como ${doneLabel}`}>
        <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={done ? c.success : c.muted} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 16 }} numberOfLines={1}>{e.concept}</Text>
        <Text style={{ color: c.muted, fontSize: 13 }}>
          {formatShortDate(e.date)} · {done ? doneLabel : 'pendiente'}
          {e.kind === 'income' && e.expectedCents != null && e.expectedCents !== e.amountCents ? ` · esperado ${formatMoney(e.expectedCents)}` : ''}
          {e.itemId ? ' · vinculado a tarea' : ''}
        </Text>
      </View>
      <Text style={{ color: e.kind === 'income' ? c.success : c.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
        {e.kind === 'income' ? '+' : '−'}{formatMoney(e.amountCents)}
      </Text>
    </Pressable>
  );
}

export default function DineroScreen() {
  const c = useColors();
  const [month, setMonth] = useState(startOfMonth(Date.now()));
  const [tab, setTab] = useState<MoneyKind>('income');
  const { byId } = useCategories();

  useEffect(() => {
    money.ensureMonth(month).catch(() => {});
  }, [month.getTime()]);

  const from = month.getTime();
  const to = addMonths(month, 1).getTime();
  const { data } = useQuery(async () => {
    const [entries, totals, templates] = await Promise.all([
      repo.listEntries(tab, from, to),
      repo.totalsInRange(from, to),
      tab === 'fixed' ? repo.listTemplates() : Promise.resolve([]),
    ]);
    return { entries, totals, templates };
  }, [tab, from]);

  const t = data?.totals;
  const listTotal = (data?.entries ?? []).reduce((s, e) => s + e.amountCents, 0);
  const listDone = (data?.entries ?? []).filter((e) => e.status === 'done').reduce((s, e) => s + e.amountCents, 0);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Title>Dinero</Title>
        <View style={styles.row}>
          <IconButton icon="chevron-back" label="Mes anterior" onPress={() => setMonth(addMonths(month, -1))} />
          <Text style={{ flex: 1, textAlign: 'center', color: c.text, fontSize: 17, fontWeight: '600' }}>{formatMonth(month)}</Text>
          <IconButton icon="chevron-forward" label="Mes siguiente" onPress={() => setMonth(addMonths(month, 1))} />
        </View>

        {t && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Stat label="Generado (recibido)" value={formatMoney(t.incomeDone)} tone="success" />
            <Stat label="Gastado" value={formatMoney(t.fixedDone + t.variable)} tone="danger" />
            <Stat label="Balance del mes" value={formatMoney(t.balance)} tone={t.balance >= 0 ? 'success' : 'danger'} />
            <Stat label="Fijos por pagar" value={formatMoney(t.fixedPending)} tone={t.fixedPending > 0 ? 'warning' : undefined} />
          </View>
        )}

        <Segmented value={tab} onChange={setTab} options={TABS} />

        <View style={styles.row}>
          <Body muted style={{ flex: 1 }}>
            Total de la lista: {formatMoney(listTotal)}
          </Body>
          <Body muted>
            {tab === 'income' ? 'Recibido' : 'Pagado'}: {formatMoney(listDone)}
          </Body>
        </View>

        {(data?.entries ?? []).length === 0 ? (
          <Empty
            icon="wallet-outline"
            text={
              tab === 'income'
                ? 'Registra lo que generas: trabajos, ventas, sueldo…'
                : tab === 'fixed'
                  ? 'Agrega tus gastos fijos (alquiler, servicios…). Se repiten cada mes.'
                  : 'Registra gastos del día a día.'
            }
          />
        ) : (
          data!.entries.map((e) => <EntryRow key={e.id} e={e} color={byId.get(e.categoryId ?? '')?.color} />)
        )}

        {tab === 'fixed' && (
          <Card>
            <SectionHeader right={<Button small variant="secondary" title="Nuevo fijo" icon="add" onPress={() => router.push('/plantilla/nuevo')} />}>
              Gastos fijos mensuales
            </SectionHeader>
            {(data?.templates ?? []).length === 0 ? (
              <Body muted>Sin gastos fijos configurados.</Body>
            ) : (
              data!.templates.map((tp) => (
                <Pressable key={tp.id} onPress={() => router.push(`/plantilla/${tp.id}`)} style={[styles.row, { paddingVertical: 6 }]}>
                  <Body style={{ flex: 1, opacity: tp.active ? 1 : 0.5 }}>
                    {tp.concept} · día {tp.dueDay}{tp.active ? '' : ' (pausado)'}
                  </Body>
                  <Body>{formatMoney(tp.amountCents)}</Body>
                </Pressable>
              ))
            )}
          </Card>
        )}
      </Screen>
      <Fab
        onPress={() =>
          tab === 'fixed'
            ? router.push('/plantilla/nuevo')
            : router.push({ pathname: '/dinero/[id]', params: { id: 'nuevo', kind: tab, month: String(from) } })
        }
      />
    </View>
  );
}
