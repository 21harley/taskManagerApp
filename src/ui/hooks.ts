import { useEffect, useState } from 'react';
import { listCategories } from '../db/repos/misc';
import { getRunningTimer } from '../db/repos/time';
import type { Category } from '../db/types';
import { useQuery } from '../lib/useQuery';

export function useCategories(kind?: Category['kind']) {
  const { data } = useQuery(() => listCategories(kind), [kind]);
  const list = data ?? [];
  const byId = new Map(list.map((c) => [c.id, c]));
  return { list, byId };
}

export function useRunningTimer() {
  return useQuery(getRunningTimer, []).data ?? null;
}

/** Re-renderiza cada `ms` (para cronómetros en pantalla). */
export function useTick(ms: number, enabled = true) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms, enabled]);
}
