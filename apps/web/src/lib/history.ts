import * as A from '@automerge/automerge';
import {
  PREP_PRODUCTS,
  parseChangeMessage,
  parseSeriesKey,
  seriesLabel,
  type Edit,
  type ProjectDoc,
} from '@lf-local/domain';

/**
 * Project History (CONTEXT.md): derived from the Automerge change log, never stored.
 * Each change is diffed against its parents and classified into History entries; adjacent edits to
 * one Input series by one Collaborator in quick succession collapse into one entry.
 */

export type HistoryKind =
  | 'edit-set'
  | 'edit-revert'
  | 'conflict-resolved'
  | 'scenario-added'
  | 'scenario-duplicated'
  | 'scenario-renamed'
  | 'scenario-deleted'
  | 'reference-changed'
  | 'project-renamed'
  | 'project-created';

export interface HistoryEntry {
  /** Hash of the (latest) change this entry came from, plus the entry's index within it. */
  id: string;
  kind: HistoryKind;
  author: string;
  /** Milliseconds since the epoch (device clock of the author). */
  time: number;
  scenarioId?: string;
  /** Scenario name at that time (the last known name for deleted Scenarios). */
  scenarioName?: string;
  seriesKey?: string;
  seriesLabel?: string;
  /** Edit entries: values before (the earlier Edit, else the Baseline; null when unknown). */
  before?: number[] | null;
  /** Edit entries: values after (null when reverted to the Baseline). */
  after?: number[] | null;
  /** Edit entries: the year with the largest absolute change, e.g. "2030: 12% → 40%". */
  summary?: string | null;
  /** Renames: the old and new name. */
  from?: string;
  to?: string;
  /** How many changes this entry stands for (more than 1 when collapsed). */
  count: number;
}

/** Baseline values of an Input series, when the caller has the Baseline (it is a separate doc). */
export type BaselineReader = (seriesKey: string) => number[] | undefined;

export const COLLAPSE_WINDOW_MS = 5 * 60 * 1000;

/** Automerge change times are seconds by default; accept milliseconds too. */
const toMs = (t: number): number => (t < 1e11 ? t * 1000 : t);

const pct = (v: number): string => {
  if (v > 1) return String(Math.round(v * 10) / 10);
  return `${Math.round(v * 1000) / 10}%`;
};

/** The year (and, for a product mix, Product) with the largest absolute change, as text. */
export function summariseEdit(
  doc: Pick<ProjectDoc, 'baselineMetadata'>,
  key: string,
  before: readonly number[] | null,
  after: readonly number[] | null,
): string | null {
  const vals = after ?? before;
  if (!vals) return null;
  let isMix = false;
  try {
    isMix = parseSeriesKey(key).intervention === 'prep_mix';
  } catch {
    return null;
  }
  const n = isMix ? vals.length / PREP_PRODUCTS.length : vals.length;
  if (!Number.isInteger(n) || n <= 0) return null;
  const first = doc.baselineMetadata.firstYear;
  const where = (i: number) => {
    const year = first + (i % n);
    return isMix ? `${year} ${PREP_PRODUCTS[Math.floor(i / n)]?.label ?? ''}`.trim() : `${year}`;
  };
  if (!before || !after) {
    // Reverted (after unknown) or Baseline unknown: report where the value is largest.
    const src = vals;
    let best = 0;
    for (let i = 1; i < src.length; i++) if (Math.abs(src[i]!) > Math.abs(src[best]!)) best = i;
    return before && !after
      ? `${where(best)}: ${pct(src[best]!)} → Baseline`
      : `${where(best)}: ${pct(src[best]!)}`;
  }
  let best = -1;
  let bestDiff = 0;
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    const d = Math.abs((after[i] ?? 0) - (before[i] ?? 0));
    if (d > bestDiff + 1e-12) {
      bestDiff = d;
      best = i;
    }
  }
  if (best < 0) return null;
  return `${where(best)}: ${pct(before[best] ?? 0)} → ${pct(after[best] ?? 0)}`;
}

interface RawChange {
  hash: string;
  deps: string[];
  time: number;
  message: string | null;
  depth: number;
  index: number;
}

type EntryDraft = Omit<HistoryEntry, 'id' | 'count'>;

const sameValues = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

function plainValues(e: Edit | undefined): number[] | null {
  return e && Array.isArray(e.values) ? Array.from(e.values) : null;
}

/** Entries for one change, in a stable order. */
function entriesForChange(
  doc: A.Doc<ProjectDoc>,
  c: RawChange,
  baseline: BaselineReader | undefined,
): HistoryEntry[] {
  const msg = parseChangeMessage(c.message);
  const hint = msg?.action;
  const patches = A.diff(doc, c.deps, [c.hash]);
  if (patches.length === 0) return [];

  const before = A.view(doc, c.deps) as ProjectDoc;
  const after = A.view(doc, [c.hash]) as ProjectDoc;
  const out: EntryDraft[] = [];
  const base = { author: msg?.by ?? '', time: toMs(c.time) };
  const authorOf = (editedBy?: string) => base.author || editedBy || 'Unknown';

  const scBefore = before.scenarios ?? {};
  const scAfter = after.scenarios ?? {};

  // Project created: the first change of a Project doc.
  if (c.deps.length === 0 && (hint === 'create-project' || !before.scenarios)) {
    return [
      {
        ...base,
        author: authorOf(),
        kind: 'project-created',
        to: after.name,
      } satisfies EntryDraft,
    ].map((e) => ({ ...e, id: `${c.hash}:0`, count: 1 }));
  }

  // Which scenario ids / edit keys were touched, from the patch paths.
  const projectNameTouched = patches.some((p) => p.path[0] === 'name');
  const referenceTouched = patches.some((p) => p.path[0] === 'referenceScenarioId');
  const touchedScenarios = new Set<string>();
  const touchedEdits = new Map<string, Set<string | null>>();
  for (const p of patches) {
    if (p.path[0] !== 'scenarios' || typeof p.path[1] !== 'string') continue;
    const id = p.path[1];
    touchedScenarios.add(id);
    if (p.path[2] === 'edits') {
      const set = touchedEdits.get(id) ?? new Set<string | null>();
      set.add(typeof p.path[3] === 'string' ? p.path[3] : null);
      touchedEdits.set(id, set);
    }
  }

  if (projectNameTouched && before.name !== after.name) {
    out.push({
      ...base,
      author: authorOf(),
      kind: 'project-renamed',
      from: before.name,
      to: after.name,
    });
  }

  const deletedIds = new Set<string>();
  for (const id of touchedScenarios) {
    const b = scBefore[id];
    const a = scAfter[id];
    if (!b && a) {
      out.push({
        ...base,
        author: authorOf(),
        kind: hint === 'duplicate-scenario' ? 'scenario-duplicated' : 'scenario-added',
        scenarioId: id,
        scenarioName: a.name,
      });
      continue;
    }
    if (b && !a) {
      deletedIds.add(id);
      out.push({
        ...base,
        author: authorOf(),
        kind: 'scenario-deleted',
        scenarioId: id,
        scenarioName: b.name,
      });
      continue;
    }
    if (!b || !a) continue;
    if (b.name !== a.name) {
      out.push({
        ...base,
        author: authorOf(),
        kind: 'scenario-renamed',
        scenarioId: id,
        scenarioName: a.name,
        from: b.name,
        to: a.name,
      });
    }
    const keys = touchedEdits.get(id);
    if (!keys) continue;
    const candidates = keys.has(null)
      ? new Set([...Object.keys(b.edits ?? {}), ...Object.keys(a.edits ?? {})])
      : (keys as Set<string>);
    for (const key of [...candidates].sort()) {
      const eb = plainValues(b.edits?.[key]);
      const ea = plainValues(a.edits?.[key]);
      const common = {
        ...base,
        scenarioId: id,
        scenarioName: a.name,
        seriesKey: key,
        seriesLabel: seriesLabel(key),
      };
      if (ea) {
        if (eb && sameValues(eb, ea)) continue;
        const prior = eb ?? baseline?.(key) ?? null;
        out.push({
          ...common,
          author: authorOf(a.edits[key]?.editedBy),
          kind: hint === 'resolve-conflict' ? 'conflict-resolved' : 'edit-set',
          before: prior,
          after: ea,
          summary: summariseEdit(after, key, prior, ea),
        });
      } else if (eb) {
        out.push({
          ...common,
          author: authorOf(b.edits[key]?.editedBy),
          kind: 'edit-revert',
          before: eb,
          after: baseline?.(key) ?? null,
          summary: summariseEdit(after, key, eb, baseline?.(key) ?? null),
        });
      }
    }
  }

  if (referenceTouched && before.referenceScenarioId !== after.referenceScenarioId) {
    // Deleting the Reference Scenario reassigns the reference as a side effect: not a separate entry.
    const reassignedByDelete = deletedIds.has(before.referenceScenarioId);
    if (!reassignedByDelete) {
      out.push({
        ...base,
        author: authorOf(),
        kind: 'reference-changed',
        scenarioId: after.referenceScenarioId,
        scenarioName: scAfter[after.referenceScenarioId]?.name,
      });
    }
  }

  return out.map((e, i) => ({ ...e, id: `${c.hash}:${i}`, count: 1 }));
}

/** Merge adjacent entries: same author, Scenario and series, both Edit sets, under 5 minutes apart. */
export function collapseEntries(
  entries: readonly HistoryEntry[],
  doc: Pick<ProjectDoc, 'baselineMetadata'>,
): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const e of entries) {
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.kind === 'edit-set' &&
      e.kind === 'edit-set' &&
      prev.author === e.author &&
      prev.scenarioId === e.scenarioId &&
      prev.seriesKey === e.seriesKey &&
      e.time - prev.time < COLLAPSE_WINDOW_MS
    ) {
      const merged: HistoryEntry = {
        ...e,
        before: prev.before ?? null,
        count: prev.count + e.count,
      };
      merged.summary = summariseEdit(
        doc,
        e.seriesKey!,
        merged.before ?? null,
        merged.after ?? null,
      );
      out[out.length - 1] = merged;
    } else {
      out.push(e);
    }
  }
  return out;
}

let cache: { key: string; entries: HistoryEntry[] } | undefined;

/**
 * The Project's History, newest first. Memoised by document heads (the last result only).
 * `baseline` lets Edit entries show the Baseline values as their "before" for a first Edit.
 */
export function deriveHistory(doc: A.Doc<ProjectDoc>, baseline?: BaselineReader): HistoryEntry[] {
  const key = `${A.getHeads(doc).join(',')}|${baseline ? 'b' : ''}`;
  if (cache?.key === key) return cache.entries;

  const raw = new Map<string, RawChange>();
  A.getAllChanges(doc).forEach((bin, index) => {
    const d = A.decodeChange(bin);
    raw.set(d.hash, {
      hash: d.hash,
      deps: d.deps,
      time: d.time,
      message: d.message,
      depth: 0,
      index,
    });
  });
  // getAllChanges is causal (parents first), so one pass gives each change's depth.
  for (const c of raw.values()) {
    c.depth = 1 + Math.max(0, ...c.deps.map((h) => raw.get(h)?.depth ?? 0));
  }

  const tagged: { e: HistoryEntry; c: RawChange; i: number }[] = [];
  for (const c of raw.values()) {
    entriesForChange(doc, c, baseline).forEach((e, i) => tagged.push({ e, c, i }));
  }
  // Oldest first by device time; ties keep causal order (depth), then hash for stability.
  tagged.sort(
    (a, b) =>
      a.e.time - b.e.time ||
      a.c.depth - b.c.depth ||
      (a.c.hash < b.c.hash ? -1 : a.c.hash > b.c.hash ? 1 : 0) ||
      a.i - b.i,
  );
  const first = doc as unknown as Pick<ProjectDoc, 'baselineMetadata'>;
  const entries = collapseEntries(
    tagged.map((t) => t.e),
    first,
  ).reverse();
  cache = { key, entries };
  return entries;
}
