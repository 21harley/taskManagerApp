import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { processQueue } from './calendarSync';
import { ensureMonth } from './money';
import { snapshotUsage } from './usage';

export const BACKGROUND_TASK = 'gestor-tiempo-sync';

// Debe definirse en el ámbito global (se importa desde index.ts).
TaskManager.defineTask(BACKGROUND_TASK, async () => {
  try {
    await processQueue();
    await ensureMonth(new Date());
    await snapshotUsage(2);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (e) {
    console.warn('Fallo en la tarea en segundo plano', e);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Android (WorkManager) la ejecuta como mínimo cada 15 min, cuando el sistema lo decide. */
export async function registerBackgroundTask() {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (!(await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK))) {
      await BackgroundTask.registerTaskAsync(BACKGROUND_TASK, { minimumInterval: 30 });
    }
  } catch (e) {
    console.warn('No se pudo registrar la tarea en segundo plano', e);
  }
}
