import type { Scenario } from './project';

/**
 * Stable hash of a Scenario's inputs: the Baseline id plus its Edits (values only, keyed by
 * Input series). Equal inputs give equal hashes regardless of key order; who made an Edit or
 * when does not matter. 53-bit cyrb53 over a canonical string (not cryptographic).
 */
export function inputHash(baselineId: string, scenario: Pick<Scenario, 'edits'>): string {
  const keys = Object.keys(scenario.edits).sort();
  const canonical = JSON.stringify([
    baselineId,
    keys.map((k) => [k, Array.from(scenario.edits[k]?.values ?? [])]),
  ]);
  return cyrb53(canonical);
}

function cyrb53(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export type ResultsStatus = 'none' | 'current' | 'out-of-date';

/** A Scenario's Results are Out of date when its inputs differ from those they were computed from. */
export function resultsStatus(currentHash: string, resultsHash: string | undefined): ResultsStatus {
  if (resultsHash === undefined) return 'none';
  return resultsHash === currentHash ? 'current' : 'out-of-date';
}
