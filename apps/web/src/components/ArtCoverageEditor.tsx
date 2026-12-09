import { useEffect, useState } from 'react';
import {
  ART_UNAVAILABLE_REASON,
  SEXES,
  artBaselineIsPerc,
  artCoverageAvailable,
  artEditableBaseline,
  baseYearIndex,
  reachArtTarget,
  readSeries,
  seriesKey,
  validateEdit,
  type Baseline,
  type Edit,
  type Scenario,
  type Sex,
} from '@lf-local/domain';

const SEX_LABEL: Record<Sex, string> = { male: 'Male', female: 'Female' };
import { ConflictBadge, ConflictPanel } from './ConflictPanel';
import { LockedDragChart } from './LockedDragChart';
import type { EditConflict } from '../lib/conflicts';
import { useFocusSeries, type FocusSeriesProps } from '../lib/focusSeries';

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;
const keyOf = (sex: Sex) => seriesKey({ intervention: 'art_cov', sex });

export interface ArtCoverageEditorProps extends FocusSeriesProps {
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

function CoverageCell(props: {
  value: number;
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

/** ART coverage editor for one Scenario: one Input series per sex (adults 15+). */
export function ArtCoverageEditor({
  baseline,
  scenario,
  onSetEdit,
  onRevert,
  conflicts = [],
  onResolveConflict,
  projectId = '',
  scenarioId = '',
  colour,
  ...focus
}: ArtCoverageEditorProps) {
  const m = baseline.metadata;
  const bi = baseYearIndex(m);
  const available = artCoverageAvailable(baseline);
  const [selected, setSelected] = useState<Sex | null>(null);
  const [target, setTarget] = useState('80');
  const [targetYear, setTargetYear] = useState(String(Math.min(m.goalsBaseYear + 5, m.finalYear)));
  const [helperError, setHelperError] = useState<string | null>(null);
  useFocusSeries(focus, (key) => {
    const sex = SEXES.find((s) => keyOf(s) === key);
    if (!sex) return false;
    setSelected(sex);
    setHelperError(null);
    return true;
  });

  if (!available) {
    return (
      <div data-testid="art-coverage-editor" className="mt-6 space-y-2">
        <h4 className="font-semibold">ART coverage — {scenario.name}</h4>
        <p data-testid="art-unavailable" role="status" className="rounded bg-amber-50 p-2">
          {ART_UNAVAILABLE_REASON}
        </p>
      </div>
    );
  }

  const valuesFor = (sex: Sex): number[] =>
    scenario.edits[keyOf(sex)]?.values ?? artEditableBaseline(baseline, sex);
  const showYear = Math.min(2030, m.finalYear);
  const selKey = selected ? keyOf(selected) : null;
  const selValues = selected ? valuesFor(selected) : null;
  const edited = selKey ? selKey in scenario.edits : false;
  const perc = selected ? artBaselineIsPerc(baseline, selected) : [];
  const raw = selKey ? readSeries(baseline, selKey) : [];
  const editableBase = selected ? artEditableBaseline(baseline, selected) : [];
  // History years the Baseline gives as numbers on ART: no coverage to plot.
  const gapYears = perc.flatMap((isPerc, y) => (y <= bi && !isPerc ? [m.firstYear + y] : []));
  const firstCoverageYear = perc.findIndex((isPerc) => isPerc) + m.firstYear;

  function commit(key: string, values: number[]): string | null {
    const problems = validateEdit(baseline, key, values);
    if (problems.length) return problems[0]!;
    onSetEdit(key, values);
    return null;
  }

  return (
    <div data-testid="art-coverage-editor" className="grid gap-4">
      <h4 className="font-semibold">ART coverage — {scenario.name}</h4>
      <p className="text-sm text-gray-600">
        Fraction of adults (15+) of each sex living with HIV who are on ART. Edits set coverage for
        every year after the Goals base year ({m.goalsBaseYear}). Showing {showYear}.
      </p>
      <div role="group" aria-label="ART coverage series" className="grid gap-2 sm:grid-cols-2">
        {SEXES.map((sex) => {
          const key = keyOf(sex);
          const vals = valuesFor(sex);
          return (
            <button
              type="button"
              key={key}
              data-series={key}
              aria-pressed={selected === sex}
              className={`flex flex-wrap items-center justify-between gap-x-2 rounded border px-3 py-2 text-left ${
                selected === sex ? 'border-blue-700 bg-blue-50' : 'bg-white'
              }`}
              onClick={() => {
                setSelected(sex);
                setHelperError(null);
              }}
            >
              <span>{SEX_LABEL[sex]} · Adults 15+</span>
              <span>
                {pct(vals[showYear - m.firstYear] ?? 0)}
                {conflicts.some((c) => c.seriesKey === key) && <ConflictBadge />}
                {key in scenario.edits && (
                  <span className="ml-2 rounded bg-amber-100 px-1 text-xs text-amber-900">
                    edited
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {selected && selKey && selValues && (
        <div data-testid="art-detail" className="min-w-0 space-y-3">
          <h5 className="font-medium">{SEX_LABEL[selected]} · Adults 15+</h5>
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
              setHelperError(commit(selKey, reachArtTarget(baseline, selected, t / 100, y)));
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
            Linear from the Goals base year ({m.goalsBaseYear}) coverage, then held after the target
            year. This helper and the Values table ignore your locked years.{' '}
            {perc[bi] === false &&
              'The Baseline base year is a number on ART, so the ramp starts from 0%. '}
            Years before the base year that the Baseline gives as numbers are shown as numbers.
          </p>
          {helperError && (
            <p role="alert" className="text-sm text-red-700">
              {helperError}
            </p>
          )}
          {edited && (
            <p className="text-sm text-gray-600">Edited by {scenario.edits[selKey]!.editedBy}.</p>
          )}
          <LockedDragChart
            metadata={m}
            values={selValues}
            baselineValues={editableBase}
            seriesKey={selKey}
            projectId={projectId}
            scenarioId={scenarioId}
            colour={colour}
            label={`ART coverage, ${SEX_LABEL[selected]} · Adults 15+`}
            gapYears={gapYears}
            leftAnchorAtBase={perc[bi] ? (editableBase[bi] ?? 0) : 0}
            onCommit={(v) => commit(selKey, v)}
            onError={setHelperError}
          />
          {gapYears.length > 0 && (
            <p data-testid="art-gap-note" className="text-sm text-gray-600">
              History before {firstCoverageYear} is given as numbers on ART, not coverage.
            </p>
          )}
          <details data-testid="values-details" className="rounded border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Values</summary>
            <div className="max-h-72 overflow-auto border-t">
              <table className="w-full text-sm">
                <caption className="sr-only">Yearly ART coverage</caption>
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
                        data-testid={editable ? 'art-year-row' : 'art-history-row'}
                      >
                        <td className="px-2 py-1">
                          {year}
                          {!editable && <span className="sr-only"> (history, read-only)</span>}
                        </td>
                        <td className="px-2 py-1 text-right">
                          {editable ? (
                            <CoverageCell
                              value={v}
                              label={`ART coverage ${year}`}
                              onCommit={(nv) =>
                                commit(
                                  selKey,
                                  selValues.map((x, i) => (i === y ? nv : x)),
                                )
                              }
                            />
                          ) : perc[y] ? (
                            pct(v)
                          ) : (
                            `${Math.round(v).toLocaleString('en')} on ART`
                          )}
                        </td>
                        <td className="px-2 py-1 text-right text-gray-500">
                          {perc[y]
                            ? pct(raw[y] ?? 0)
                            : `${Math.round(raw[y] ?? 0).toLocaleString('en')} on ART`}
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
