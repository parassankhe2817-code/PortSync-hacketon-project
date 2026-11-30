import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiResult, EnvelopeMeta, Paginated } from "@/types";
import { errorMessage } from "@/utils/errors";

interface FetchState<T> {
  data: T | null;
  meta: EnvelopeMeta;
  loading: boolean;
  error: string | null;
}

/**
 * Small typed fetch helper. `key` controls refetching: pages build it from
 * their query/filter state. `refetch()` forces a reload.
 */
export function useFetch<T>(
  fetcher: () => Promise<ApiResult<T>>,
  key: string,
) {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [state, setState] = useState<FetchState<T>>({
    data: null,
    meta: {},
    loading: true,
    error: null,
  });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    // Each effect run owns exactly one request. Cleanup (key change or
    // unmount) cancels it, so a slow stale response can never overwrite the
    // result of a newer request.
    let active = true;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    fetcherRef
      .current()
      .then((result) => {
        if (!active) return;
        setState({
          data: result.data,
          meta: result.meta,
          loading: false,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: errorMessage(error),
        }));
      });
    return () => {
      active = false;
    };
  }, [key, reloadToken]);

  const refetch = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  return { ...state, refetch };
}

/**
 * Fetch helper for paginated list endpoints. The service returns
 * `{ items, meta }`; this exposes rows plus the envelope meta (which carries
 * `meta.pagination`).
 */
export function usePagedFetch<T>(
  fetcher: () => Promise<Paginated<T>>,
  key: string,
) {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  return useFetch<T[]>(async () => {
    const result = await fetcherRef.current();
    return {
      data: result.items,
      meta: result.meta,
      message: "",
    };
  }, key);
}
