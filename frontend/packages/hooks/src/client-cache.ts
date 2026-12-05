"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type CacheEntry<T> = {
  data: T;
  timestamp: number;
  /** User and organization the data was fetched for; entries of another owner are ignored. */
  owner?: string;
};

/**
 * Where a cache entry is persisted besides memory:
 * - true / "session": survives reloads within the tab (default)
 * - "local": survives closing the app, so a cold PWA start renders the last data instantly
 * - false: memory only
 */
export type CachePersistence = boolean | "session" | "local";

// In-memory cache across client-side router transitions
const memoryCache = new Map<string, CacheEntry<unknown>>();

// Deduplicate in-flight fetch requests
const inFlightRequests = new Map<string, Promise<unknown>>();

// Subscriptions for real-time sync across components
type Subscriber<T> = (data: T) => void;
const subscribers = new Map<string, Set<Subscriber<unknown>>>();

const PREFIX = "zx_c_";
// Same key as SESSION_STORAGE_KEY in @zhaoxi/auth (not imported to keep this module dependency-free).
const SESSION_KEY = "zhaoxi-session-v1";

export interface CacheOptions {
  ttlMs?: number; // Time in ms to consider data fresh (default: 45s)
  persist?: CachePersistence; // default: sessionStorage
  revalidateOnFocus?: boolean;
}

let ownerRaw: string | null | undefined;
let ownerValue = "";
/** Identity the cache belongs to, so data is never shown to the next account on a shared device. */
function cacheOwner(): string {
  if (typeof window === "undefined") return "";
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(SESSION_KEY); } catch {}
  if (raw !== ownerRaw) {
    ownerRaw = raw;
    try {
      const session = raw ? (JSON.parse(raw) as { userId?: string; organizationId?: string; role?: string }) : null;
      ownerValue = session ? `${session.role || ""}:${session.userId || ""}:${session.organizationId || ""}` : "";
    } catch {
      ownerValue = "";
    }
  }
  return ownerValue;
}

function storages(): Storage[] {
  if (typeof window === "undefined") return [];
  const list: Storage[] = [];
  try { list.push(window.sessionStorage); } catch {}
  try { list.push(window.localStorage); } catch {}
  return list;
}

function storageFor(persist: CachePersistence | undefined): Storage | null {
  if (persist === false || typeof window === "undefined") return null;
  try {
    return persist === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readEntry<T>(key: string): CacheEntry<T> | null {
  const owner = cacheOwner();
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem && (mem.owner ?? "") === owner) return mem;
  if (mem) memoryCache.delete(key);

  for (const storage of storages()) {
    try {
      const raw = storage.getItem(`${PREFIX}${key}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if ((parsed.owner ?? "") !== owner) continue;
      memoryCache.set(key, parsed);
      return parsed;
    } catch {
      // Storage quota or parse error ignored
    }
  }
  return null;
}

/**
 * Retrieve data synchronously from memory cache or storage
 */
export function getCached<T>(key: string): T | null {
  return readEntry<T>(key)?.data ?? null;
}

/** True only when the cached value is recent enough to safely skip a refetch. */
export function isCachedFresh(key: string, ttlMs = 5 * 60_000): boolean {
  const entry = readEntry(key);
  return Boolean(entry && Date.now() - entry.timestamp < ttlMs);
}

/**
 * Store data in cache and notify subscribers
 */
export function setCached<T>(key: string, data: T, persist: CachePersistence = true): void {
  const entry: CacheEntry<T> = {
    data,
    timestamp: Date.now(),
    owner: cacheOwner(),
  };
  memoryCache.set(key, entry);

  const storage = storageFor(persist);
  if (storage) {
    try {
      storage.setItem(`${PREFIX}${key}`, JSON.stringify(entry));
    } catch {
      // Ignore storage full
    }
  }

  const subs = subscribers.get(key);
  if (subs) {
    for (const sub of subs) {
      try {
        sub(data);
      } catch {
        // Ignore subscriber failure
      }
    }
  }
}

/**
 * Invalidate cache by key substring or predicate
 */
export function invalidateCache(pattern?: string | RegExp | ((key: string) => boolean)): void {
  const matches = (k: string) => {
    if (!pattern) return true;
    if (typeof pattern === "string") return k.includes(pattern);
    if (pattern instanceof RegExp) return pattern.test(k);
    if (typeof pattern === "function") return pattern(k);
    return false;
  };

  for (const k of Array.from(memoryCache.keys())) {
    if (matches(k)) memoryCache.delete(k);
  }

  for (const storage of storages()) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k?.startsWith(PREFIX) && matches(k.slice(PREFIX.length))) keysToRemove.push(k);
      }
      for (const k of keysToRemove) storage.removeItem(k);
    } catch {}
  }
}

function sharedRequest<T>(key: string, fetcher: () => Promise<T>, persist: CachePersistence | undefined): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = (async () => {
    try {
      const freshData = await fetcher();
      setCached(key, freshData, persist ?? true);
      return freshData;
    } finally {
      inFlightRequests.delete(key);
    }
  })();
  inFlightRequests.set(key, promise);
  return promise;
}

/**
 * Always fetch (joining an identical in-flight request) and store the result. Use for
 * imperative loaders that already render cached data themselves.
 */
export function revalidateCached<T>(key: string, fetcher: () => Promise<T>, persist?: CachePersistence): Promise<T> {
  return sharedRequest(key, fetcher, persist);
}

/**
 * Standalone SWR fetcher utility
 */
export async function fetchWithSWR<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: CacheOptions
): Promise<{ data: T; fromCache: boolean }> {
  const ttl = options?.ttlMs ?? 45000;
  const entry = readEntry<T>(key);

  if (entry && Date.now() - entry.timestamp < ttl) {
    return { data: entry.data, fromCache: true };
  }

  const promise = sharedRequest(key, fetcher, options?.persist);

  if (entry) {
    // Fire and forget background revalidation
    void promise.catch(() => {});
    return { data: entry.data, fromCache: true };
  }

  return { data: await promise, fromCache: false };
}

/** Warm the cache ahead of navigation (e.g. on hover/touch of a link); errors are ignored. */
export function prefetchCached<T>(key: string, fetcher: () => Promise<T>, options?: CacheOptions): void {
  void fetchWithSWR(key, fetcher, options).catch(() => {});
}

/**
 * React hook for Stale-While-Revalidate data fetching
 */
export function useClientSWR<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: CacheOptions & { initialData?: T; keepPreviousData?: boolean } = {}
) {
  const ttl = options.ttlMs ?? 45000;
  const persist = options.persist;
  // Callers often pass inline fetchers; keep the latest one without re-running effects.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  // Initialize synchronously with cached data if available -> instant render
  const [data, setData] = useState<T | null>(() => {
    if (options.initialData !== undefined) return options.initialData;
    if (!key) return null;
    return getCached<T>(key);
  });

  const [loading, setLoading] = useState<boolean>(() => {
    if (!key) return false;
    return getCached<T>(key) === null;
  });

  const [error, setError] = useState<Error | null>(null);

  // Keep state in sync when the key changes (e.g. locale switch) and another entry is cached.
  const [renderedKey, setRenderedKey] = useState(key);
  if (renderedKey !== key) {
    setRenderedKey(key);
    const cached = key ? getCached<T>(key) : null;
    // keepPreviousData: keep showing the previous key's data until the new key loads.
    if (cached !== null || !options.keepPreviousData) setData(cached);
    setLoading(Boolean(key) && cached === null);
  }

  // Cross-component subscriber sync
  useEffect(() => {
    if (!key) return;
    let subs = subscribers.get(key);
    if (!subs) {
      subs = new Set();
      subscribers.set(key, subs);
    }
    const updateHandler: Subscriber<unknown> = (nextData) => {
      setData(nextData as T);
      setLoading(false);
    };
    subs.add(updateHandler);
    return () => {
      subs?.delete(updateHandler);
    };
  }, [key]);

  const revalidate = useCallback(
    async (force = false) => {
      if (!key) return;
      const entry = readEntry<T>(key);
      // If data is already fresh, do not hammer backend
      if (!force && entry && Date.now() - entry.timestamp < ttl) return;

      if (!entry) setLoading(true);

      try {
        const fresh = await sharedRequest(key, () => fetcherRef.current(), persist);
        setData(fresh);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setLoading(false);
      }
    },
    [key, ttl, persist]
  );

  useEffect(() => {
    void revalidate();
  }, [revalidate]);

  // Revalidate on focus only if data is stale
  useEffect(() => {
    if (options.revalidateOnFocus === false) return;
    const onFocus = () => {
      void revalidate();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [revalidate, options.revalidateOnFocus]);

  const mutate = useCallback(
    (newData: T, revalidateAfter = false) => {
      if (key) setCached(key, newData, persist ?? true);
      setData(newData);
      if (revalidateAfter) void revalidate(true);
    },
    [key, revalidate, persist]
  );

  return {
    data,
    loading,
    error,
    mutate,
    revalidate: () => revalidate(true),
  };
}
