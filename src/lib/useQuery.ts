import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { onChange } from './events';

export { emitChange } from './events';

/**
 * Ejecuta una consulta asíncrona y la repite cuando cambian los datos,
 * cuando la pantalla recupera el foco o cuando cambian las dependencias.
 */
export function useQuery<T>(
  fn: () => Promise<T>,
  deps: unknown[]
): { data: T | undefined; error: Error | null; reload: () => void } {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const seq = useRef(0);

  const reload = useCallback(() => {
    const n = ++seq.current;
    fnRef
      .current()
      .then((r) => {
        if (n === seq.current) {
          setData(r);
          setError(null);
        }
      })
      .catch((e) => {
        if (n === seq.current) setError(e instanceof Error ? e : new Error(String(e)));
      });
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps);
  useEffect(() => onChange(reload), [reload]);
  useFocusEffect(reload);
  // Al volver de otra app (p. ej. ajustes de Android) se recargan permisos y datos.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') reload();
    });
    return () => sub.remove();
  }, [reload]);

  return { data, error, reload };
}
