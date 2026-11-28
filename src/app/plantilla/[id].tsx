import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { getTemplate } from '@/db/repos/money';
import { centsToInput, parseMoney } from '@/lib/money';
import * as money from '@/services/money';
import { Body, Button, Chips, Field, Label, Loading, Screen, SwitchRow } from '@/ui/components';
import { useCategories } from '@/ui/hooks';

export default function TemplateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'nuevo';
  const { list: categories } = useCategories('money');
  const [ready, setReady] = useState(isNew);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState(String(new Date().getDate()));
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [remind, setRemind] = useState(true);
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (isNew) return;
    getTemplate(id).then((t) => {
      if (t) {
        setConcept(t.concept);
        setAmount(centsToInput(t.amountCents));
        setDueDay(String(t.dueDay));
        setCategoryId(t.categoryId);
        setRemind(t.remind);
        setActive(t.active);
      }
      setReady(true);
    });
  }, [id, isNew]);

  if (!ready) return <Loading />;

  const save = async () => {
    const cents = parseMoney(amount);
    if (cents == null) return Alert.alert('Monto', 'Escribe un monto válido.');
    try {
      await money.saveTemplate({ concept, amountCents: cents, dueDay: Number(dueDay), categoryId, remind, active }, isNew ? undefined : id);
      router.back();
    } catch (e) {
      Alert.alert('Revisa los datos', e instanceof Error ? e.message : String(e));
    }
  };

  const remove = () =>
    Alert.alert('Eliminar gasto fijo', 'Se borran también sus pagos pendientes. Los pagos ya hechos se conservan.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await money.removeTemplate(id);
          router.back();
        },
      },
    ]);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: isNew ? 'Nuevo gasto fijo' : 'Gasto fijo' }} />
      <Body muted>Se repite cada mes. La app crea el pago del mes y te recuerda el día de pago a las 9:00.</Body>
      <Field label="Concepto" value={concept} onChangeText={setConcept} placeholder="Ej. Alquiler" autoFocus={isNew} />
      <Field label="Monto mensual" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      <Field label="Día de pago (1–31)" value={dueDay} onChangeText={setDueDay} keyboardType="number-pad" />
      <Label>Categoría</Label>
      <Chips
        value={categoryId}
        onChange={setCategoryId}
        options={[{ value: null, label: 'Ninguna' }, ...categories.map((x) => ({ value: x.id as string | null, label: x.name, color: x.color }))]}
      />
      <SwitchRow label="Recordatorio el día de pago" value={remind} onChange={setRemind} />
      <SwitchRow label="Activo" hint="Si lo pausas, no se generan pagos nuevos." value={active} onChange={setActive} />
      <Button title="Guardar" icon="save-outline" onPress={save} />
      {!isNew && <Button variant="ghost" title="Eliminar" icon="trash-outline" onPress={remove} />}
    </Screen>
  );
}
