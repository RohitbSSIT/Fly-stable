import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { ApiError } from '@/lib/api';

export interface ApiState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
  /** Replace the loaded data locally after a successful mutation. */
  setData: (data: T | null) => void;
}

/** Loads data on mount (and when deps change); ignores responses that arrive after unmount or a newer load. */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList = []): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    loadRef
      .current()
      .then((result) => current && setData(result))
      .catch((err) => current && setError(err instanceof ApiError ? err : new ApiError(0, String(err?.message ?? err))))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callers pass the deps that select what to load
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, loading, reload, setData };
}
