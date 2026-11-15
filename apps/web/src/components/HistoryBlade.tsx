import { useEffect, useMemo, useState } from 'react';
import * as A from '@automerge/automerge';
import {
  PREP_PRODUCTS,
  parseSeriesKey,
  readSeries,
  type Baseline,
  type ProjectDoc,
} from '@lf-local/domain';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { deriveHistory, type HistoryEntry } from '../lib/history';
import { dayHeading, dayKey, exactTime, relativeTime } from '../lib/historyFormat';
import { initials } from '../lib/displayName';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './ui';

export interface HistoryBladeProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  project: ProjectDoc;
  baseline?: Baseline;
  /** Overridable clock for tests. */
  now?: () => number;
}

/** A right-hand blade listing the Project's History entries, newest first. View only. */
export function HistoryBlade({ open, onOpenChange, project, baseline, now }: HistoryBladeProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby="history-desc">
        <SheetTitle>History</SheetTitle>
        <SheetDescription id="history-desc">
          What has changed in this Project, when, and who did it.
        </SheetDescription>
        {/* Mounted only while open, so History is derived lazily. */}
        <HistoryList project={project} baseline={baseline} now={now} />
      </SheetContent>
    </Sheet>
  );
}

const ALL = '__all__';

function HistoryList({
  project,
  baseline,
  now,
}: Pick<HistoryBladeProps, 'project' | 'baseline' | 'now'>) {
  const clock = now ?? Date.now;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const [filter, setFilter] = useState(ALL);

  // Recomputed (memoised by document heads inside deriveHistory) whenever the doc changes.
  const entries = useMemo(
    () =>
      deriveHistory(project as unknown as A.Doc<ProjectDoc>, (key) => {
        if (!baseline) return undefined;
        try {
          return Array.from(readSeries(baseline, key));
        } catch {
          return undefined;
        }
      }),
    [project, baseline],
  );

  const scenarios = useMemo(() => {
    const seen = new Map<string, string>();
    for (const e of entries) {
      if (e.scenarioId && !seen.has(e.scenarioId))
        seen.set(e.scenarioId, e.scenarioName ?? e.scenarioId);
    }
    return [...seen].map(([id, name]) => ({
      id,
      label: project.scenarios[id] ? project.scenarios[id]!.name : `${name} (deleted)`,
    }));
  }, [entries, project]);

  const shown = filter === ALL ? entries : entries.filter((e) => e.scenarioId === filter);
  const nowMs = clock();
  void tick;

  const groups: { key: string; heading: string; rows: HistoryEntry[] }[] = [];
  for (const e of shown) {
    const k = dayKey(e.time);
    const last = groups[groups.length - 1];
    if (last && last.key === k) last.rows.push(e);
    else groups.push({ key: k, heading: dayHeading(e.time, nowMs), rows: [e] });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 pb-3">
        <label htmlFor="history-filter" className="text-sm text-slate-600">
          Show
        </label>
        <select
          id="history-filter"
          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value={ALL}>All Scenarios</option>
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3" data-testid="history-list">
        {shown.length === 0 ? (
          <p className="text-sm text-slate-600">
            {entries.length === 0
              ? 'No changes yet. Changes to this Project will appear here.'
              : 'No changes for this Scenario.'}
          </p>
        ) : (
          groups.map((g) => (
            <section key={g.key} aria-label={g.heading} className="mb-4">
              <h3 className="sticky top-0 bg-white py-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                {g.heading}
              </h3>
              <ul className="divide-y divide-slate-100">
                {g.rows.map((e) => (
                  <HistoryRow key={e.id} entry={e} project={project} now={nowMs} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
      <p className="border-t border-slate-200 px-5 py-2 text-xs text-slate-500">
        Times come from each Collaborator&rsquo;s device.
      </p>
    </div>
  );
}

const q = (s: string | undefined) => `“${s ?? ''}”`;

export function describeEntry(e: HistoryEntry): string {
  const sc = q(e.scenarioName);
  switch (e.kind) {
    case 'edit-set':
      return `set ${e.seriesLabel ?? e.seriesKey} in ${sc}${e.count > 1 ? ` (${e.count} changes)` : ''}`;
    case 'edit-revert':
      return `reverted ${e.seriesLabel ?? e.seriesKey} to Baseline in ${sc}`;
    case 'conflict-resolved':
      return `resolved a conflict on ${e.seriesLabel ?? e.seriesKey} in ${sc}`;
    case 'scenario-added':
      return `added Scenario ${sc}`;
    case 'scenario-duplicated':
      return `duplicated a Scenario as ${sc}`;
    case 'scenario-renamed':
      return `renamed Scenario ${q(e.from)} to ${q(e.to)}`;
    case 'scenario-deleted':
      return `deleted Scenario ${sc}`;
    case 'reference-changed':
      return `set ${sc} as the Reference Scenario`;
    case 'project-renamed':
      return `renamed the Project from ${q(e.from)} to ${q(e.to)}`;
    case 'project-created':
      return 'created the Project';
  }
}

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

interface ChangedRow {
  label: string;
  before: number | undefined;
  after: number;
}

function changedYears(e: HistoryEntry, firstYear: number): ChangedRow[] {
  const after = e.after;
  if (!after || !e.seriesKey) return [];
  let isMix = false;
  try {
    isMix = parseSeriesKey(e.seriesKey).intervention === 'prep_mix';
  } catch {
    /* treat as a plain series */
  }
  const n = isMix ? after.length / PREP_PRODUCTS.length : after.length;
  const rows: ChangedRow[] = [];
  for (let i = 0; i < after.length; i++) {
    const b = e.before?.[i];
    if (e.before && b !== undefined && Math.abs(b - after[i]!) < 1e-9) continue;
    if (!e.before && after[i] === 0) continue;
    const year = firstYear + (i % n);
    const product = isMix ? ` · ${PREP_PRODUCTS[Math.floor(i / n)]?.label ?? ''}` : '';
    rows.push({ label: `${year}${product}`, before: b, after: after[i]! });
  }
  return rows;
}

const MAX_ROWS = 40;

function HistoryRow({
  entry: e,
  project,
  now,
}: {
  entry: HistoryEntry;
  project: ProjectDoc;
  now: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const canExpand = e.kind === 'edit-set' && !!e.after;
  const rows = useMemo(
    () => (expanded && canExpand ? changedYears(e, project.baselineMetadata.firstYear) : []),
    [expanded, canExpand, e, project.baselineMetadata.firstYear],
  );
  const regionId = `hist-${e.id.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <li className="py-2.5" data-testid="history-entry">
      <div className="flex gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-800"
        >
          {initials(e.author)}
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="break-words">
            <strong className="font-medium">{e.author}</strong> {describeEntry(e)}
          </p>
          {e.summary && <p className="mt-0.5 text-slate-600">{e.summary}</p>}
          <p className="mt-0.5 text-xs text-slate-500">
            <time dateTime={new Date(e.time).toISOString()} title={exactTime(e.time)}>
              {relativeTime(e.time, now)}
            </time>
          </p>
          {canExpand && (
            <button
              type="button"
              className="mt-1 inline-flex items-center gap-1 rounded text-xs text-blue-800 hover:underline focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
              aria-expanded={expanded}
              aria-controls={regionId}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <ChevronDown size={12} aria-hidden="true" />
              ) : (
                <ChevronRight size={12} aria-hidden="true" />
              )}
              {expanded ? 'Hide changed years' : 'Show changed years'}
            </button>
          )}
          {expanded && (
            <div
              id={regionId}
              className="mt-1.5 max-h-56 overflow-auto rounded border border-slate-200"
            >
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-2 py-1 font-medium">Year</th>
                    <th className="px-2 py-1 font-medium">Before</th>
                    <th className="px-2 py-1 font-medium">After</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, MAX_ROWS).map((r) => (
                    <tr key={r.label} className="border-t border-slate-100">
                      <td className="px-2 py-0.5">{r.label}</td>
                      <td className="px-2 py-0.5 text-slate-600">
                        {r.before === undefined ? '–' : pct(r.before)}
                      </td>
                      <td className="px-2 py-0.5">{pct(r.after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > MAX_ROWS && (
                <p className="px-2 py-1 text-slate-500">and {rows.length - MAX_ROWS} more years</p>
              )}
              {rows.length === 0 && (
                <p className="px-2 py-1 text-slate-500">No year values changed.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
