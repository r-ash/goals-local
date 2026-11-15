import { useEffect, useMemo, useState } from 'react';
import {
  PREP_COV_RISK_GROUP_COUNT,
  PREP_RISK_GROUPS,
  SEXES,
  applyScenario,
  baseYearIndex,
  prepCoverageWithoutMix,
  reachTarget,
  readSeries,
  riskGroupIndex,
  seriesKey,
  validateEdit,
  type Baseline,
  type Edit,
  type Scenario,
  type Sex,
} from '@lf-local/domain';

import { ConflictBadge, ConflictPanel } from './ConflictPanel';
import { SeriesDragChart } from './SeriesDragChart';
import { useLocks } from '../lib/locks';
import type { EditConflict } from '../lib/conflicts';

const SEX_LABEL: Record<Sex, string> = { male: 'Male', female: 'Female' };
const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

export interface PrepCoverageEditorProps {
  baseline: Baseline;
  scenario: Pick<Scenario, 'name' | 'edits'>;
  onSetEdit: (key: string, values: number[]) => void;
  onRevert: (key: string) => void;
  /** Conflicts in this Scenario (concurrent Edits to one series). */
  conflicts?: EditConflict[];
  onResolveConflict?: (key: string, edit: Edit) => void;
  /** Identify the Project and Scenario so manual locks (this device only) are kept per series. */
  projectId?: string;
  scenarioId?: string;
  /** Colour of the Scenario's line in the chart. */
  colour?: string;
}

/** The drag chart for one series, with this device's manual locks. */
function PrepDragChart(props: {
  baseline: Baseline;
  values: number[];
  seriesKey: string;
  projectId: string;
  scenarioId: string;
  colour?: string;
  label: string;
  onCommit: (values: number[]) => string | null;
  onError: (message: string | null) => void;
}) {
  const m = props.baseline.metadata;
  const { locks, toggle } = useLocks(
    props.projectId,
    props.scenarioId,
    props.seriesKey,
    m.goalsBaseYear,
  );
  return (
    <SeriesDragChart
      values={props.values}
      baseline={readSeries(props.baseline, props.seriesKey)}
      firstYear={m.firstYear}
      finalYear={m.finalYear}
      goalsBaseYear={m.goalsBaseYear}
      lockedYears={locks}
      onToggleLock={toggle}
      onSetEdit={(v) => props.onError(props.onCommit(v))}
      colour={props.colour}
      label={props.label}
    />
  );
}

/** Series (sex x Risk group) that have a PrEP coverage input, female MSM groups excluded. */
const COVERAGE_SERIES = SEXES.flatMap((sex) =>
  PREP_RISK_GROUPS.filter(
    (g) => g.sexes.includes(sex) && riskGroupIndex(g.id) < PREP_COV_RISK_GROUP_COUNT,
  ).map((g) => ({ sex, group: g })),
);

/** One year cell: free text while typing, committed (as a whole-series Edit) on blur. */
function YearCell(props: {
  year: number;
  value: number;
  editable: boolean;
  label: string;
  onCommit: (v: number) => string | null;
}) {
  const shown = String(Math.round(props.value * 1000) / 10);
  const [text, setText] = useState(shown);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setText(shown);
    setError(null);
  }, [shown]);
  if (!props.editable) return <span>{shown}%</span>;
  return (
    <span>
      <input
        aria-label={props.label}
        aria-invalid={error ? true : undefined}
        inputMode="decimal"
        className="w-20 rounded border px-1 py-0.5 text-right"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = Number(text);
          if (text.trim() === '' || !Number.isFinite(n)) {
            setError('Enter a number');
            return;
          }
          if (Math.abs(n / 100 - props.value) < 1e-9) {
            setText(shown);
            setError(null);
            return;
          }
          setError(props.onCommit(n / 100));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      %
      {error && (
        <span role="alert" className="ml-2 text-sm text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}

/** PrEP coverage editor for one Scenario: series grid, year table, "reach X% by Y" helper. */
export function PrepCoverageEditor({
  baseline,
  scenario,
  onSetEdit,
  onRevert,
  conflicts = [],
  onResolveConflict,
  projectId = '',
  scenarioId = '',
  colour,
}: PrepCoverageEditorProps) {
  const m = baseline.metadata;
  const bi = baseYearIndex(m);
  const [selected, setSelected] = useState<string | null>(null);
  const [target, setTarget] = useState('50');
  const [targetYear, setTargetYear] = useState(String(Math.min(m.goalsBaseYear + 5, m.finalYear)));
  const [helperError, setHelperError] = useState<string | null>(null);

  const effective = useMemo(() => applyScenario(baseline, scenario), [baseline, scenario]);
  const keyOf = (sex: Sex, groupId: string) =>
    seriesKey({ intervention: 'prep_cov', sex, riskGroup: groupId });
  const valuesFor = (key: string): number[] =>
    scenario.edits[key]?.values ?? readSeries(baseline, key);

  const showYear = Math.min(2030, m.finalYear);
  const sel = COVERAGE_SERIES.find((s) => keyOf(s.sex, s.group.id) === selected);
  const selKey = sel ? keyOf(sel.sex, sel.group.id) : null;
  const selValues = selKey ? valuesFor(selKey) : null;
  const edited = selKey ? selKey in scenario.edits : false;
  const noMixYears = sel ? prepCoverageWithoutMix(effective, m, sel.sex, sel.group.id) : [];

  function commit(key: string, values: number[]): string | null {
    const problems = validateEdit(baseline, key, values);
    if (problems.length) return problems[0]!;
    onSetEdit(key, values);
    return null;
  }

  return (
    <div data-testid="prep-coverage-editor" className="grid gap-4">
      <h4 className="font-semibold">PrEP coverage — {scenario.name}</h4>
      <p className="text-sm text-gray-600">
        Fraction of each sex and Risk group on any PrEP Product. Showing {showYear}.
      </p>
      <div
        role="group"
        aria-label="PrEP coverage series"
        className="grid gap-2 sm:grid-cols-2 @3xl:grid-cols-3"
      >
        {COVERAGE_SERIES.map(({ sex, group }) => {
          const key = keyOf(sex, group.id);
          const isEdited = key in scenario.edits;
          const vals = valuesFor(key);
          return (
            <button
              type="button"
              key={key}
              data-series={key}
              aria-pressed={selected === key}
              className={`flex flex-wrap items-center justify-between gap-x-2 rounded border px-3 py-2 text-left ${
                selected === key ? 'border-blue-700 bg-blue-50' : 'bg-white'
              }`}
              onClick={() => {
                setSelected(key);
                setHelperError(null);
              }}
            >
              <span>
                {SEX_LABEL[sex]} · {group.label}
              </span>
              <span>
                {pct(vals[showYear - m.firstYear] ?? 0)}
                {conflicts.some((c) => c.seriesKey === key) && <ConflictBadge />}
                {isEdited && (
                  <span className="ml-2 rounded bg-amber-100 px-1 text-xs text-amber-900">
                    edited
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {sel && selKey && selValues && (
        <div data-testid="series-detail" className="min-w-0 space-y-3">
          <h5 className="font-medium">
            {SEX_LABEL[sel.sex]} · {sel.group.label}
          </h5>
          {conflicts
            .filter((c) => c.seriesKey === selKey)
            .map((c) => (
              <ConflictPanel
                key={c.seriesKey}
                conflict={c}
                firstYear={m.firstYear}
                onResolve={(edit) => onResolveConflict?.(selKey, edit)}
              />
            ))}
          {noMixYears.length > 0 && (
            <p
              data-testid="prep-no-mix-warning"
              role="status"
              className="rounded bg-amber-50 p-2 text-amber-900"
            >
              Coverage is above 0% from {noMixYears[0]} but the PrEP product mix for this group is
              all zero, so PrEP has no effect here.
            </p>
          )}
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const t = Number(target);
              const y = Number(targetYear);
              if (!Number.isFinite(t) || t < 0 || t > 100) {
                setHelperError('Target must be between 0 and 100');
                return;
              }
              if (!Number.isInteger(y) || y <= m.goalsBaseYear || y > m.finalYear) {
                setHelperError(`Year must be between ${m.goalsBaseYear + 1} and ${m.finalYear}`);
                return;
              }
              const values = reachTarget(readSeries(baseline, selKey), m, t / 100, y);
              setHelperError(commit(selKey, values));
            }}
          >
            <label className="flex flex-col text-sm">
              Reach (%)
              <input
                className="w-24 rounded border px-2 py-1"
                inputMode="decimal"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
            <label className="flex flex-col text-sm">
              by year
              <input
                className="w-24 rounded border px-2 py-1"
                inputMode="numeric"
                value={targetYear}
                onChange={(e) => setTargetYear(e.target.value)}
              />
            </label>
            <button type="submit" className="rounded bg-blue-700 px-3 py-1 text-white">
              Apply scale-up
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1 disabled:opacity-50"
              disabled={!edited}
              onClick={() => onRevert(selKey)}
            >
              Revert to Baseline
            </button>
          </form>
          <p className="text-sm text-gray-600">
            Linear from the Goals base year ({m.goalsBaseYear}) value, then held after the target
            year. This helper and the Values table ignore your locked years.
          </p>
          {helperError && (
            <p role="alert" className="text-sm text-red-700">
              {helperError}
            </p>
          )}
          {edited && (
            <p className="text-sm text-gray-600">Edited by {scenario.edits[selKey]!.editedBy}.</p>
          )}
          <PrepDragChart
            baseline={baseline}
            values={selValues}
            seriesKey={selKey}
            projectId={projectId}
            scenarioId={scenarioId}
            colour={colour}
            label={`PrEP coverage, ${SEX_LABEL[sel.sex]} · ${sel.group.label}`}
            onCommit={(v) => commit(selKey, v)}
            onError={setHelperError}
          />
          <details data-testid="values-details" className="rounded border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Values</summary>
            <div className="max-h-72 overflow-auto border-t">
              <table className="w-full text-sm">
                <caption className="sr-only">Yearly PrEP coverage</caption>
                <thead className="sticky top-0 bg-white">
                  <tr>
                    <th className="px-2 py-1 text-left">Year</th>
                    <th className="px-2 py-1 text-right">Coverage</th>
                    <th className="px-2 py-1 text-right">Baseline</th>
                  </tr>
                </thead>
                <tbody>
                  {selValues.map((v, y) => {
                    const year = m.firstYear + y;
                    if (year < m.goalsBaseYear - 5) return null;
                    const editable = y > bi;
                    return (
                      <tr
                        key={year}
                        className={editable ? '' : 'bg-gray-100 text-gray-500'}
                        data-testid={editable ? 'year-row' : 'history-row'}
                      >
                        <td className="px-2 py-1">
                          {year}
                          {!editable && <span className="sr-only"> (history, read-only)</span>}
                        </td>
                        <td className="px-2 py-1 text-right">
                          <YearCell
                            year={year}
                            value={v}
                            editable={editable}
                            label={`Coverage ${year}`}
                            onCommit={(nv) =>
                              commit(
                                selKey,
                                selValues.map((x, i) => (i === y ? nv : x)),
                              )
                            }
                          />
                        </td>
                        <td className="px-2 py-1 text-right text-gray-500">
                          {pct(readSeries(baseline, selKey)[y] ?? 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
