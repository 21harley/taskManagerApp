import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform } from 'react-native';
import { radius, space, useColors } from './theme';
import { formatShortDate, formatTime } from '../lib/dates';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
}: {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const c = useColors();
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.md }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Title({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <Text style={{ fontSize: 26, fontWeight: '700', color: c.text, flex: 1 }}>{children}</Text>
      {right}
    </View>
  );
}

export function Subtitle({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <Text style={{ color: c.muted, fontSize: 14 }}>{children}</Text>;
}

export function SectionHeader({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.row, { marginTop: space.sm }]}>
      <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', flex: 1, letterSpacing: 0.5 }}>
        {children}
      </Text>
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={[{ backgroundColor: c.card, borderRadius: radius.md, padding: space.lg, borderWidth: 1, borderColor: c.border, gap: space.sm }, style]}>
      {children}
    </View>
  );
}

export function Body({ children, muted, style }: { children: React.ReactNode; muted?: boolean; style?: object }) {
  const c = useColors();
  return <Text style={[{ color: muted ? c.muted : c.text, fontSize: 15, lineHeight: 21 }, style]}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  small,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  icon?: IconName;
  disabled?: boolean;
  small?: boolean;
}) {
  const c = useColors();
  const bg = variant === 'primary' ? c.primary : variant === 'danger' ? c.danger : variant === 'secondary' ? c.chip : 'transparent';
  const fg = variant === 'primary' || variant === 'danger' ? c.primaryText : c.primary;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1, paddingVertical: small ? 8 : 12 },
      ]}
    >
      {icon && <Ionicons name={icon} size={small ? 16 : 18} color={fg} />}
      <Text style={{ color: fg, fontWeight: '600', fontSize: small ? 14 : 15 }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, color, label }: { icon: IconName; onPress: () => void; color?: string; label: string }) {
  const c = useColors();
  return (
    <Pressable accessibilityLabel={label} hitSlop={10} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, padding: 4 })}>
      <Ionicons name={icon} size={24} color={color ?? c.primary} />
    </Pressable>
  );
}

export function Fab({ onPress, label = 'Agregar' }: { onPress: () => void; label?: string }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.fab, { backgroundColor: c.primary, opacity: pressed ? 0.85 : 1 }]}
    >
      <Ionicons name="add" size={30} color={c.primaryText} />
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      <TextInput
        placeholderTextColor={c.muted}
        {...props}
        style={[
          { borderWidth: 1, borderColor: c.border, backgroundColor: c.card, color: c.text, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
          props.multiline && { minHeight: 80, textAlignVertical: 'top' },
        ]}
      />
    </View>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600' }}>{children}</Text>;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.chip, borderRadius: radius.sm, padding: 3 }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, paddingVertical: 8, borderRadius: radius.sm - 2, backgroundColor: active ? c.card : 'transparent', alignItems: 'center' }}
          >
            <Text style={{ color: active ? c.text : c.muted, fontWeight: active ? '700' : '500', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips<T extends string | number | null>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; color?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: active ? (o.color ?? c.primary) : c.border,
              backgroundColor: active ? (o.color ?? c.primary) : c.card,
            }}
          >
            <Text style={{ color: active ? '#fff' : c.text, fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, paddingRight: space.md }}>
        <Text style={{ color: c.text, fontSize: 15 }}>{label}</Text>
        {hint ? <Text style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
}

/** Selector de fecha y hora (en Android abre los diálogos nativos). */
export function DateTimeField({
  label,
  value,
  onChange,
  mode = 'datetime',
}: {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  mode?: 'date' | 'time' | 'datetime';
}) {
  const c = useColors();
  const [iosShow, setIosShow] = React.useState(false);

  const open = (m: 'date' | 'time') => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: m,
        is24Hour: true,
        onChange: (e, d) => {
          if (e.type !== 'set' || !d) return;
          const next = new Date(value);
          if (m === 'date') next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
          else next.setHours(d.getHours(), d.getMinutes(), 0, 0);
          onChange(next);
        },
      });
    } else {
      setIosShow((s) => !s);
    }
  };

  const box = { flex: 1, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 12 };
  return (
    <View style={{ gap: 6 }}>
      <Label>{label}</Label>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {mode !== 'time' && (
          <Pressable style={box} onPress={() => open('date')}>
            <Text style={{ color: c.text, fontSize: 16 }}>{formatShortDate(value)} {value.getFullYear()}</Text>
          </Pressable>
        )}
        {mode !== 'date' && (
          <Pressable style={box} onPress={() => open('time')}>
            <Text style={{ color: c.text, fontSize: 16 }}>{formatTime(value)}</Text>
          </Pressable>
        )}
      </View>
      {Platform.OS === 'ios' && iosShow && (
        <DateTimePicker value={value} mode={mode} onChange={(_, d) => d && onChange(d)} />
      )}
    </View>
  );
}

export function Empty({ icon, text }: { icon: IconName; text: string }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xl, gap: space.sm }}>
      <Ionicons name={icon} size={36} color={c.muted} />
      <Text style={{ color: c.muted, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
      <ActivityIndicator color={c.primary} />
    </View>
  );
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const c = useColors();
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={{ height: 8, backgroundColor: c.chip, borderRadius: 4, overflow: 'hidden' }}>
      <View style={{ width: `${v * 100}%`, height: '100%', backgroundColor: color ?? c.primary }} />
    </View>
  );
}

/** Barras horizontales simples para el panel de control. */
export function BarList({ rows, format }: { rows: { label: string; value: number; color?: string }[]; format: (v: number) => string }) {
  const c = useColors();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={{ gap: space.sm }}>
      {rows.map((r, i) => (
        <View key={`${r.label}-${i}`} style={{ gap: 4 }}>
          <View style={styles.row}>
            <Text style={{ color: c.text, flex: 1 }} numberOfLines={1}>{r.label}</Text>
            <Text style={{ color: c.muted, fontVariant: ['tabular-nums'] }}>{format(r.value)}</Text>
          </View>
          <ProgressBar value={r.value / max} color={r.color} />
        </View>
      ))}
    </View>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'success' | 'danger' | 'warning' }) {
  const c = useColors();
  const color = tone ? c[tone] : c.text;
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: c.card, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: c.border, gap: 4 }}>
      <Text style={{ color: c.muted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

export function Banner({ icon, text, tone = 'warning', action }: { icon: IconName; text: string; tone?: 'warning' | 'danger' | 'success' | 'primary'; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  const color = c[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color, backgroundColor: c.card }}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={{ color: c.text, flex: 1, fontSize: 14 }}>{text}</Text>
      {action && (
        <Pressable onPress={action.onPress} hitSlop={8}>
          <Text style={{ color, fontWeight: '700' }}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.sm, paddingHorizontal: 16 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
});
