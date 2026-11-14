import { createContext, useContext, type ReactNode } from 'react';
import type { Indicators } from '@lf-local/domain';

/**
 * Last Results (as Indicators) per Scenario, with the input hash they were computed from.
 * Local to this device only: never part of an Automerge document (ADR-0001).
 */
export interface CachedResults {
  inputHash: string;
  indicators: Indicators;
  computedAt: string;
}

export interface ResultsCache {
  get(projectId: string, scenarioId: string): Promise<CachedResults | undefined>;
  put(projectId: string, scenarioId: string, value: CachedResults): Promise<void>;
}

export function memoryResultsCache(): ResultsCache {
  const map = new Map<string, CachedResults>();
  return {
    get: async (p, s) => map.get(`${p}|${s}`),
    put: async (p, s, v) => void map.set(`${p}|${s}`, v),
  };
}

const DB_NAME = 'lf-local-results';
const STORE = 'results';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

function request<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  f: (s: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const req = f(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/** IndexedDB-backed cache. Failures degrade to "no cached Results" rather than breaking the app. */
export function indexedDbResultsCache(): ResultsCache {
  let db: Promise<IDBDatabase> | undefined;
  const open = () => (db ??= openDb());
  return {
    async get(p, s) {
      try {
        const v = await request(await open(), 'readonly', (st) => st.get(`${p}|${s}`));
        return v as CachedResults | undefined;
      } catch {
        return undefined;
      }
    },
    async put(p, s, v) {
      try {
        await request(await open(), 'readwrite', (st) => st.put(v, `${p}|${s}`));
      } catch {
        /* cache is best-effort */
      }
    },
  };
}

const ResultsCacheContext = createContext<ResultsCache | undefined>(undefined);
let defaultCache: ResultsCache | undefined;

export function ResultsCacheProvider({
  cache,
  children,
}: {
  cache: ResultsCache;
  children: ReactNode;
}) {
  return <ResultsCacheContext.Provider value={cache}>{children}</ResultsCacheContext.Provider>;
}

export function useResultsCache(): ResultsCache {
  return useContext(ResultsCacheContext) ?? (defaultCache ??= indexedDbResultsCache());
}
