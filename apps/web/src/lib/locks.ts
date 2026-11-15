/**
 * Personal manual locks: calendar years a user has locked on one Input series, stored on this
 * device only (localStorage), keyed by Project id, Scenario id and series key. Not part of the
 * Edit and never synced. History years are always reported as locked and cannot be toggled.
 */
import { useCallback, useEffect, useState } from 'react';
import { isHistoryYear } from '@lf-local/domain';

const KEY = 'lf-local:locks';
type Store = Record<string, number[]>;

const keyOf = (projectId: string, scenarioId: string, seriesKey: string): string =>
  JSON.stringify([projectId, scenarioId, seriesKey]);

function read(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Store) : {};
  } catch {
    return {};
  }
}

// In-memory fallback so locks still work for the session when storage is unavailable.
let memory: Store | null = null;
function load(): Store {
  const s = read();
  if (Object.keys(s).length === 0 && memory) return memory;
  return s;
}
function save(s: Store): void {
  memory = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* kept for this session only */
  }
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Manually locked calendar years (ascending), excluding History years. */
export function getLocks(projectId: string, scenarioId: string, seriesKey: string): number[] {
  const v = load()[keyOf(projectId, scenarioId, seriesKey)];
  return Array.isArray(v) ? v.filter((y) => Number.isInteger(y)).sort((a, b) => a - b) : [];
}

/** True for History years and manually locked years. */
export function isLocked(
  projectId: string,
  scenarioId: string,
  seriesKey: string,
  year: number,
  goalsBaseYear: number,
): boolean {
  return (
    isHistoryYear(year, goalsBaseYear) || getLocks(projectId, scenarioId, seriesKey).includes(year)
  );
}

/** Toggle a manual lock. Returns whether the year is now locked. History years are not toggleable. */
export function toggleLock(
  projectId: string,
  scenarioId: string,
  seriesKey: string,
  year: number,
  goalsBaseYear: number,
): boolean {
  if (isHistoryYear(year, goalsBaseYear)) return true;
  const s = load();
  const k = keyOf(projectId, scenarioId, seriesKey);
  const cur = getLocks(projectId, scenarioId, seriesKey);
  const next = cur.includes(year)
    ? cur.filter((y) => y !== year)
    : [...cur, year].sort((a, b) => a - b);
  if (next.length) s[k] = next;
  else delete s[k];
  save({ ...s });
  notify();
  return next.includes(year);
}

/** Clear this device's manual locks for a series (used when reverting to Baseline). */
export function clearLocks(projectId: string, scenarioId: string, seriesKey: string): void {
  const s = load();
  const k = keyOf(projectId, scenarioId, seriesKey);
  if (!(k in s)) return;
  delete s[k];
  save({ ...s });
  notify();
}

/** React hook: manual locks for a series, re-rendering on change. */
export function useLocks(
  projectId: string,
  scenarioId: string,
  seriesKey: string,
  goalsBaseYear: number,
) {
  const [locks, setLocks] = useState(() => getLocks(projectId, scenarioId, seriesKey));
  useEffect(() => {
    const sync = () => setLocks(getLocks(projectId, scenarioId, seriesKey));
    sync();
    listeners.add(sync);
    return () => void listeners.delete(sync);
  }, [projectId, scenarioId, seriesKey]);
  const toggle = useCallback(
    (year: number) => toggleLock(projectId, scenarioId, seriesKey, year, goalsBaseYear),
    [projectId, scenarioId, seriesKey, goalsBaseYear],
  );
  const clear = useCallback(
    () => clearLocks(projectId, scenarioId, seriesKey),
    [projectId, scenarioId, seriesKey],
  );
  return {
    locks,
    toggle,
    clear,
    isLocked: (y: number) => isHistoryYear(y, goalsBaseYear) || locks.includes(y),
  };
}

/** Test helper: forget the in-memory fallback. */
export function _resetLocksMemory(): void {
  memory = null;
}
