import React, { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import type { Item, MoneyKind } from '@/db/types';
import { getEntry } from '@/db/repos/money';
import { getItem, listItemsInRange } from '@/db/repos/items';
import { addDays, formatShortDate, isSameDay, startOfMonth } from '@/lib/dates';
import { centsToInput, parseMoney } from '@/lib/money';
import * as money from '@/services/money';
import { Body, Button, Card, Chips, DateTimeField, Field, Label, Loading, Screen, Segmented, SwitchRow, styles } from '@/ui/components';
import { useCategories } from '@/ui/hooks';
import { useColors } from '@/ui/theme';

const KIND_LABEL: Record<MoneyKind, string> = { income: 'Ingreso', fixed: 'Gasto fijo', variable: 'Gasto variable' };

export default function MoneyEntryScreen() {
  const c = useColors();
  const params = useLocalSearchParams<{ id: string; kind?: MoneyKind; itemId?: string; month?: string }>();
  const isNew = params.id === 'nuevo';
  const { list: categories } = useCategories('money');

  const initialDate = () => {
    if (params.month) {
      const m = new Date(Number(params.month));
      // En el mes actual se usa hoy; en otro mes, el día 1.
      return isSameDay(startOfMonth(Date.now()), m) ? new Date() : m;
    }
    return new Date();
  };

  const [ready, setReady] = useState(isNew);
  const [kind, setKind] = useState<MoneyKind>(params.kind ?? 'variable');
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [expected, setExpected] = useState('');
  const [date, setDate] = useState(initialDate);
  const [done, setDone] = useState(params.kind !== 'fixed');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [itemId, setItemId] = useState<string | null>(params.itemId ?? null);
  const [linked, setLinked] = useState<Item | null>(null);
  const [picking, setPicking] = useState(false);
  const [recentTasks, setRecentTasks] = useState<Item[]>([]);
  const [fromTemplate, setFromTemplate] = useState(false);

  useEffect(() => {
    if (isNew) return;
    getEntry(params.id).then((e) => {
      if (e) {
        setKind(e.kind);
        setConcept(e.concept);
        setAmount(centsToInput(e.amountCents));
        setExpected(e.expectedCents != null ? centsToInput(e.expectedCents) : '');
        setDate(new Date(e.date));
        setDone(e.status === 'done');
        setCategoryId(e.categoryId);
        setItemId(e.itemId);
        setFromTemplate(!!e.templateId);
      }
      setReady(true);
    });
  }, [params.id, isNew]);

  useEffect(() => {
    if (itemId) getItem(itemId).then(setLinked);
    else setLinked(null);
  }, [itemId]);

  const openPicker = async () => {
    const tasks = await listItemsInRange(addDays(Date.now(), -45).getTime(), addDays(Date.now(), 2).getTime());
    setRecentTasks(tasks.filter((t) => t.kind === 'task').reverse());
    setPicking(true);
  };

  if (!ready) return <Loading />;

  const save = async () => {
    const cents = parseMoney(amount);
    if (cents == null) return Alert.alert('Monto', 'Escribe un monto válido.');
    const exp = expected.trim() ? parseMoney(expected) : null;
    try {
      await money.saveEntry(
        {
          kind,
          concept,
          amountCents: cents,
          expectedCents: kind === 'income' ? exp : null,
          date: date.getTime(),
          status: done ? 'done' : 'pending',
          categoryId,
          itemId: kind === 'income' ? itemId : null,
        },
        isNew ? undefined : params.id
      );
      router.back();
    } catch (e) {
      Alert.alert('Revisa los datos', e instanceof Error ? e.message : String(e));
    }
  };

  const remove = () =>
    Alert.alert('Eliminar', '¿Eliminar este movimiento?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          const e = await getEntry(params.id);
          if (e) await money.removeEntry(e);
          router.back();
        },
      },
    ]);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: isNew ? `Nuevo ${KIND_LABEL[kind].toLowerCase()}` : KIND_LABEL[kind] }} />
      {!fromTemplate && (
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'income', label: 'Ingreso' },
            { value: 'fixed', label: 'Fijo (único)' },
            { value: 'variable', label: 'Variable' },
          ]}
        />
      )}
      {fromTemplate && <Body muted>Generado por un gasto fijo mensual. Para cambiar el monto de los próximos meses, edita el gasto fijo.</Body>}
      <Field label="Concepto" value={concept} onChangeText={setConcept} placeholder={kind === 'income' ? 'Ej. Diseño de logo' : 'Ej. Supermercado'} autoFocus={isNew} />
      <Field label={kind === 'income' ? 'Monto recibido' : 'Monto'} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      {kind === 'income' && <Field label="Monto esperado (opcional)" value={expected} onChangeText={setExpected} keyboardType="decimal-pad" placeholder="0.00" />}
      <DateTimeField label="Fecha" value={date} onChange={setDate} mode="date" />
      <SwitchRow label={kind === 'income' ? 'Recibido' : 'Pagado'} value={done} onChange={setDone} />

      <Label>Categoría</Label>
      <Chips
        value={categoryId}
        onChange={setCategoryId}
        options={[{ value: null, label: 'Ninguna' }, ...categories.map((x) => ({ value: x.id as string | null, label: x.name, color: x.color }))]}
      />

      {kind === 'income' && (
        <Card>
          <Label>Tarea vinculada</Label>
          <Body muted style={{ fontSize: 13 }}>Vincula el ingreso con la tarea que lo generó para calcular cuánto rinde tu tiempo.</Body>
          {linked ? (
            <View style={styles.row}>
              <Body style={{ flex: 1 }}>{linked.title}</Body>
              <Button small variant="ghost" title="Quitar" onPress={() => setItemId(null)} />
            </View>
          ) : (
            <Button small variant="secondary" title="Elegir tarea" icon="link-outline" onPress={openPicker} />
          )}
          {picking &&
            (recentTasks.length === 0 ? (
              <Body muted>No hay tareas recientes.</Body>
            ) : (
              recentTasks.slice(0, 30).map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    setItemId(t.id);
                    setPicking(false);
                  }}
                  style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border }}
                >
                  <Body>{t.title}</Body>
                  <Body muted style={{ fontSize: 12 }}>{formatShortDate(t.startAt)}</Body>
                </Pressable>
              ))
            ))}
        </Card>
      )}

      <Button title={isNew ? 'Guardar' : 'Guardar cambios'} icon="save-outline" onPress={save} />
      {!isNew && <Button variant="ghost" title="Eliminar" icon="trash-outline" onPress={remove} />}
    </Screen>
  );
}
