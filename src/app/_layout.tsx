import React, { useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import * as Network from 'expo-network';
import * as LocalAuthentication from 'expo-local-authentication';
import { getDb } from '@/db/database';
import { getSettings, setSetting } from '@/db/repos/misc';
import { setCurrency } from '@/lib/money';
import { emitChange } from '@/lib/events';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  requestNotificationPermission,
  rescheduleAll,
  setupNotifications,
  snoozeItem,
  type NotificationData,
} from '@/services/notifications';
import { processQueue } from '@/services/calendarSync';
import { ensureMonth } from '@/services/money';
import { setStatus } from '@/services/items';
import { registerBackgroundTask } from '@/services/background';
import { snapshotUsage } from '@/services/usage';
import { Button, Loading } from '@/ui/components';
import { space, useColors } from '@/ui/theme';

const RELOCK_AFTER_MS = 60 * 1000;

// La misma respuesta puede llegar por el listener y por getLastNotificationResponseAsync.
const handled = new Set<string>();

async function handleResponse(response: Notifications.NotificationResponse) {
  const key = `${response.notification.request.identifier}:${response.actionIdentifier}:${response.notification.date}`;
  if (handled.has(key)) return;
  handled.add(key);
  const data = response.notification.request.content.data as NotificationData | undefined;
  if (!data) return;
  if (data.type === 'item') {
    if (response.actionIdentifier === ACTION_DONE) await setStatus(data.itemId, 'done');
    else if (response.actionIdentifier === ACTION_SNOOZE) await snoozeItem(data.itemId);
    else router.push(`/tarea/${data.itemId}`);
  } else if (data.type === 'money') {
    router.push(`/dinero/${data.entryId}`);
  } else {
    router.push('/');
  }
  await Notifications.clearLastNotificationResponseAsync().catch(() => {});
}

/** Tareas al abrir la app o volver a ella. */
async function onForeground() {
  await ensureMonth(new Date());
  await processQueue().catch(() => {});
  await snapshotUsage(2).catch(() => {});
  emitChange();
}

export default function RootLayout() {
  const c = useColors();
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const lockEnabled = useRef(false);
  const backgroundAt = useRef<number | null>(null);

  const unlock = async () => {
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Desbloquear Gestor de Tiempo' });
    if (r.success) setLocked(false);
  };

  useEffect(() => {
    (async () => {
      try {
        await getDb();
        const s = await getSettings();
        setCurrency(s.currency);
        lockEnabled.current = s.biometricLock;
        if (s.biometricLock) setLocked(true);
        await setupNotifications();
        if (!s.onboardingDone) {
          // Primer uso: se pide el permiso de notificaciones (Android 13+); el resto, cuando se necesite.
          await requestNotificationPermission().catch(() => false);
          await setSetting('onboardingDone', true);
        }
        setReady(true);
        // Reconstruir avisos no bloquea el arranque.
        rescheduleAll().catch((e) => console.warn('rescheduleAll', e));
        registerBackgroundTask().catch(() => {});
        onForeground().catch(() => {});
        const last = await Notifications.getLastNotificationResponseAsync();
        if (last) handleResponse(last).catch(() => {});
      } catch (e) {
        setFatal(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const subs = [
      Notifications.addNotificationResponseReceivedListener((r) => {
        handleResponse(r).catch(() => {});
      }),
      // Al recuperar internet se procesa la lista temporal.
      Network.addNetworkStateListener((s) => {
        if (s.isConnected && s.isInternetReachable !== false) processQueue().catch(() => {});
      }),
      AppState.addEventListener('change', async (state) => {
        if (state === 'background') backgroundAt.current = Date.now();
        if (state === 'active') {
          const s = await getSettings().catch(() => null);
          lockEnabled.current = !!s?.biometricLock;
          if (lockEnabled.current && backgroundAt.current && Date.now() - backgroundAt.current > RELOCK_AFTER_MS) {
            setLocked(true);
          }
          backgroundAt.current = null;
          onForeground().catch(() => {});
        }
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [ready]);

  useEffect(() => {
    if (locked) unlock();
  }, [locked]);

  if (fatal) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: c.bg, gap: space.md }}>
        <Text style={{ color: c.danger, fontSize: 20, fontWeight: '700' }}>No se pudo abrir la base de datos cifrada</Text>
        <Text style={{ color: c.text }}>{fatal}</Text>
      </View>
    );
  }
  if (!ready) return <Loading />;

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.card },
          headerTintColor: c.text,
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="tarea/[id]" options={{ title: 'Tarea o evento', presentation: 'modal' }} />
        <Stack.Screen name="dinero/[id]" options={{ title: 'Movimiento', presentation: 'modal' }} />
        <Stack.Screen name="plantilla/[id]" options={{ title: 'Gasto fijo', presentation: 'modal' }} />
        <Stack.Screen name="ajustes" options={{ title: 'Ajustes' }} />
      </Stack>
      {locked && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl }}>
          <Text style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>Gestor de Tiempo bloqueado</Text>
          <Button title="Desbloquear" icon="finger-print" onPress={unlock} />
        </View>
      )}
    </SafeAreaProvider>
  );
}
