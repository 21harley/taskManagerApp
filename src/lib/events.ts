// Bus de cambios sin dependencias de UI (lo usan también las tareas en segundo plano).
type Listener = () => void;
const listeners = new Set<Listener>();

/** Avisa a las pantallas que los datos cambiaron para que vuelvan a consultar. */
export function emitChange() {
  listeners.forEach((l) => l());
}

export function onChange(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
