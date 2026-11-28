import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type AppUsage = {
  packageName: string;
  appName: string;
  totalMs: number;
};

type NativeUsageStats = {
  hasPermission(): boolean;
  openUsageSettings(): void;
  getUsage(startMs: number, endMs: number): Promise<AppUsage[]>;
};

// Es opcional para que la app no falle si el binario no incluye el módulo (p. ej. Expo Go).
const native =
  Platform.OS === 'android' ? requireOptionalNativeModule<NativeUsageStats>('UsageStats') : null;

export const isUsageStatsAvailable = native != null;

export function hasUsagePermission(): boolean {
  return native?.hasPermission() ?? false;
}

export function openUsageSettings(): void {
  native?.openUsageSettings();
}

export async function getUsage(start: Date | number, end: Date | number): Promise<AppUsage[]> {
  if (!native) return [];
  return native.getUsage(Number(start), Number(end));
}
