import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  N_PRODUCTS,
  PREP_PRODUCTS,
  PREP_RISK_GROUPS,
  SEXES,
  applyScenario,
  baseYearIndex,
  mixAt,
  mixSum,
  normaliseMix,
  prepCoverageWithoutMix,
  readSeries,
  seriesKey,
  setMixFrom,
  validateEdit,
  yearCount,
  type Baseline,
  type Edit,
  type Scenario,
  type Sex,
} from '@lf-local/domain';

const SEX_LABEL: Record<Sex, string> = { male: 'Male', female: 'Female' };
const pctNum = (v: number): number => Math.round(v * 1000) / 10;

export interface PrepMixEditorProps extends FocusSeriesProps {
  baseline: Baseline;
  scenario: Pick<Scenario, 'name' | 'edits'>;
  onSetEdit: (key: string, values: number[]) => void;
  onRevert: (key: string) => void;
  /** Conflicts in this Scenario (concurrent Edits to one series). */
  conflicts?: EditConflict[];
  onResolveConflict?: (key: string, edit: Edit) => void;
}

/** Series (sex x Risk group) with a product mix input; female MSM groups are hidden. */
import { ConflictBadge, ConflictPanel } from './ConflictPanel';
import { useFocusSeries, type FocusSeriesProps } from '../lib/focusSeries';
import type { EditConflict } from '../lib/conflicts';

const MIX_SERIES = SEXES.flatMap((sex) =>
  PREP_RISK_GROUPS.filter((g) => g.sexes.includes(sex)).map((sex_g) => ({ sex, group: sex_g })),
);

const keyOf = (sex: Sex, groupId: string) =>
  seriesKey({ intervention: 'prep_mix', sex, riskGroup: groupId });

function ShareCell(props: { value: number; label: string; onCommit: (v: number) => void }) {
  const shown = String(pctNum(props.value));
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  return (
    <input
      aria-label={props.label}
      inputMode="decimal"
      className="w-16 rounded border px-1 py-0.5 text-right"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const n = Number(text);
        if (text.trim() === '' || !Number.isFinite(n) || n < 0 || n > 100) setText(shown);
        else props.onCommit(n / 100);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

const PRODUCT_COLOURS = [
  '#1d4ed8',
  '#dc2626',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#db2777',
];

/** Read-only stacked-area chart of Product shares (100% stacked) by year for one series. */
export function PrepMixChart(props: {
  values: readonly number[];
  firstYear: number;
  finalYear: number;
  label: string;
}) {
  const { values, firstYear, finalYear } = props;
  const n = finalYear - firstYear + 1;
  const x0 = Math.max(2010, firstYear);
  const data = useMemo(() => {
    const rows: Record<string, number>[] = [];
    for (let year = x0; year <= finalYear; year++) {
      const mix = mixAt(values, n, year - firstYear);
      const row: Record<string, number> = { year };
      PREP_PRODUCTS.forEach((p, i) => (row[p.id] = mix[i] ?? 0));
      rows.push(row);
    }
    return rows;
  }, [values, n, x0, firstYear, finalYear]);
  const shown = PREP_PRODUCTS.map((p, i) => ({ p, i })).filter(({ p }) =>
    data.some((r) => (r[p.id] ?? 0) > 0),
  );
  return (
    <figure data-testid="mix-chart" aria-label={props.label} className="space-y-1">
      <figcaption className="text-sm font-medium">Product shares by year</figcaption>
      {shown.length === 0 ? (
        <p className="text-sm text-gray-600">No Product has a share in any year.</p>
      ) : (
        <div style={{ width: '100%', height: 240 }}>
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={200}
            minHeight={200}
            initialDimension={{ width: 720, height: 240 }}
          >
            <AreaChart
              data={data}
              stackOffset="expand"
              margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="year"
                type="number"
                domain={[x0, finalYear]}
                tick={{ fontSize: 12 }}
              />
              <YAxis
                tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                width={44}
                tick={{ fontSize: 12 }}
              />
              <Tooltip
                formatter={(v: unknown, name: unknown) => [
                  `${Math.round(Number(v) * 1000) / 10}%`,
                  String(name),
                ]}
              />
              <Legend
                wrapperStyle={{ fontSize: 12 }}
                formatter={(value: string) => <span style={{ color: '#334155' }}>{value}</span>}
              />
              {shown.map(({ p, i }) => (
                <Area
                  key={p.id}
                  type="monotone"
                  dataKey={p.id}
                  name={p.label}
                  stackId="mix"
                  stroke={PRODUCT_COLOURS[i % PRODUCT_COLOURS.length]}
                  fill={PRODUCT_COLOURS[i % PRODUCT_COLOURS.length]}
                  fillOpacity={0.75}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

/** Editor for the PrEP product mix of one sex x Risk group: a years x Products table of shares. */
export function PrepMixEditor({
  baseline,
  scenario,
  onSetEdit,
  onRevert,
  conflicts = [],
  onResolveConflict,
  ...focus
}: PrepMixEditorProps) {
  const m = baseline.metadata;
  const n = yearCount(m);
  const bi = baseYearIndex(m);
  const [selected, setSelected] = useState<string | null>(null);
  const sel = MIX_SERIES.find((s) => keyOf(s.sex, s.group.id) === selected);
  const selKey = sel ? keyOf(sel.sex, sel.group.id) : null;

  const saved = useMemo(
    () => (selKey ? (scenario.edits[selKey]?.values ?? readSeries(baseline, selKey)) : null),
    [baseline, scenario.edits, selKey],
  );
  const [draft, setDraft] = useState<number[] | null>(null);
  useEffect(() => setDraft(saved ? [...saved] : null), [saved]);

  const [fromYear, setFromYear] = useState(String(Math.min(m.goalsBaseYear + 3, m.finalYear)));
  const [transition, setTransition] = useState(false);
  const [targetText, setTargetText] = useState<string[]>(() =>
    PREP_PRODUCTS.map((_, p) => (p === 0 ? '100' : '0')),
  );
  const [helperError, setHelperError] = useState<string | null>(null);
  useFocusSeries(focus, (key) => {
    if (!MIX_SERIES.some((s) => keyOf(s.sex, s.group.id) === key)) return false;
    setSelected(key);
    setHelperError(null);
    return true;
  });

  const effective = useMemo(() => applyScenario(baseline, scenario), [baseline, scenario]);
  const noMixYears = sel ? prepCoverageWithoutMix(effective, m, sel.sex, sel.group.id) : [];

  const problems = selKey && draft ? validateEdit(baseline, selKey, draft) : [];
  const dirty = !!draft && !!saved && draft.some((v, i) => v !== saved[i]);
  const edited = selKey ? selKey in scenario.edits : false;
  const years = Array.from({ length: n - bi - 1 }, (_, i) => m.goalsBaseYear + 1 + i);

  function mixSummary(key: string): string {
    const vals = scenario.edits[key]?.values ?? readSeries(baseline, key);
    const mix = mixAt(vals, n, Math.min(2030, m.finalYear) - m.firstYear);
    const top = mix.map((v, p) => ({ v, p })).filter((x) => x.v > 0);
    if (top.length === 0) return 'no mix';
    top.sort((a, b) => b.v - a.v);
    return `${PREP_PRODUCTS[top[0]!.p]!.label} ${pctNum(top[0]!.v)}%${top.length > 1 ? ` +${top.length - 1}` : ''}`;
  }

  return (
    <div
      data-testid="prep-mix-editor"
      className="grid gap-4 @3xl:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)] @3xl:items-start"
    >
      <h4 className="font-semibold @3xl:col-span-2">PrEP product mix — {scenario.name}</h4>
      <p className="text-sm text-gray-600 @3xl:col-span-2">
        Share of PrEP users on each Product, per year after the Goals base year ({m.goalsBaseYear}).
        Shares of each year must sum to 100%.
      </p>
      <div
        role="group"
        aria-label="PrEP product mix series"
        className="grid gap-2 sm:grid-cols-2 @3xl:col-start-1 @3xl:max-h-[34rem] @3xl:grid-cols-1 @3xl:overflow-y-auto"
      >
        {MIX_SERIES.map(({ sex, group }) => {
          const key = keyOf(sex, group.id);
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
              <span className="text-sm">
                {mixSummary(key)}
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

      {sel && selKey && draft && (
        <div
          data-testid="mix-detail"
          className="min-w-0 space-y-3 @3xl:col-start-2 @3xl:row-start-3"
        >
          <h5 className="font-medium">
            Product mix: {SEX_LABEL[sel.sex]} · {sel.group.label}
          </h5>
          {conflicts
            .filter((c) => c.seriesKey === selKey)
            .map((c) => (
              <ConflictPanel
                key={c.seriesKey}
                conflict={c}
                firstYear={m.firstYear}
                productLabels={PREP_PRODUCTS.map((p) => p.label)}
                onResolve={(edit) => onResolveConflict?.(selKey, edit)}
              />
            ))}
          {noMixYears.length > 0 && (
            <p
              data-testid="prep-mix-no-mix-warning"
              role="status"
              className="rounded bg-amber-50 p-2 text-amber-900"
            >
              PrEP coverage is above 0% from {noMixYears[0]} but the product mix is all zero, so
              PrEP has no effect here.
            </p>
          )}
          <form
            aria-label="Mix helper"
            className="space-y-2 rounded border p-2"
            onSubmit={(e) => {
              e.preventDefault();
              const shares = targetText.map((t) => Number(t) / 100);
              const y = Number(fromYear);
              if (shares.some((v) => !Number.isFinite(v) || v < 0 || v > 1)) {
                setHelperError('Shares must be between 0 and 100');
                return;
              }
              if (Math.abs(mixSum(shares) - 1) > 1e-6) {
                setHelperError(`Shares must sum to 100% (currently ${pctNum(mixSum(shares))}%)`);
                return;
              }
              if (!Number.isInteger(y) || y <= m.goalsBaseYear || y > m.finalYear) {
                setHelperError(`Year must be between ${m.goalsBaseYear + 1} and ${m.finalYear}`);
                return;
              }
              setHelperError(null);
              setDraft(setMixFrom(draft, m, shares, y, transition));
            }}
          >
            <p className="text-sm font-medium">From year Y, set mix to…</p>
            <div className="flex flex-wrap gap-2">
              {PREP_PRODUCTS.map((p, i) => (
                <label key={p.id} className="flex flex-col text-xs">
                  {p.label}
                  <input
                    aria-label={`Target share ${p.label}`}
                    className="w-16 rounded border px-1 py-0.5 text-right"
                    inputMode="decimal"
                    value={targetText[i]}
                    onChange={(e) =>
                      setTargetText((t) => t.map((x, j) => (j === i ? e.target.value : x)))
                    }
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col text-sm">
                From year
                <input
                  aria-label="From year"
                  className="w-24 rounded border px-2 py-1"
                  inputMode="numeric"
                  value={fromYear}
                  onChange={(e) => setFromYear(e.target.value)}
                />
              </label>
              <label className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={transition}
                  onChange={(e) => setTransition(e.target.checked)}
                />
                Transition linearly from the {m.goalsBaseYear} mix
              </label>
              <button type="submit" className="rounded bg-blue-700 px-3 py-1 text-white">
                Apply mix
              </button>
            </div>
            {helperError && (
              <p role="alert" className="text-sm text-red-700">
                {helperError}
              </p>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded bg-blue-700 px-3 py-1 text-white disabled:opacity-50"
              disabled={!dirty || problems.length > 0}
              onClick={() => onSetEdit(selKey, draft)}
            >
              Save mix
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1 disabled:opacity-50"
              disabled={!dirty}
              onClick={() => setDraft(saved ? [...saved] : null)}
            >
              Discard changes
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => {
                const next = [...draft];
                for (let y = bi + 1; y < n; y++) {
                  const mix = normaliseMix(mixAt(next, n, y));
                  for (let p = 0; p < N_PRODUCTS; p++) next[p * n + y] = mix[p]!;
                }
                setDraft(next);
              }}
            >
              Normalise to 100%
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1 disabled:opacity-50"
              disabled={!edited}
              onClick={() => onRevert(selKey)}
            >
              Revert mix to Baseline
            </button>
            {dirty && <span className="text-sm text-amber-800">Unsaved changes</span>}
          </div>
          {dirty && problems.length > 0 && (
            <ul role="alert" className="list-disc pl-5 text-sm text-red-700">
              {problems.slice(0, 3).map((p) => (
                <li key={p}>{p}</li>
              ))}
              {problems.length > 3 && <li>and {problems.length - 3} more</li>}
            </ul>
          )}
          {edited && (
            <p className="text-sm text-gray-600">Edited by {scenario.edits[selKey]!.editedBy}.</p>
          )}

          {saved && (
            <PrepMixChart
              values={saved}
              firstYear={m.firstYear}
              finalYear={m.finalYear}
              label={`Product shares, ${SEX_LABEL[sel.sex]} · ${sel.group.label}`}
            />
          )}
          <div className="max-h-96 overflow-auto rounded border">
            <table className="w-full text-sm">
              <caption className="sr-only">Yearly PrEP product mix (percent)</caption>
              <thead className="sticky top-0 bg-white">
                <tr>
                  <th className="px-2 py-1 text-left">Year</th>
                  {PREP_PRODUCTS.map((p) => (
                    <th key={p.id} className="px-1 py-1 text-right text-xs font-medium">
                      {p.label}
                    </th>
                  ))}
                  <th className="px-2 py-1 text-right">Sum</th>
                </tr>
              </thead>
              <tbody>
                {years.map((year) => {
                  const y = year - m.firstYear;
                  const sum = mixSum(mixAt(draft, n, y));
                  const ok = Math.abs(sum - 1) <= 1e-6 || sum === 0;
                  return (
                    <tr key={year} data-testid="mix-row">
                      <td className="px-2 py-1">{year}</td>
                      {PREP_PRODUCTS.map((p, pi) => (
                        <td key={p.id} className="px-1 py-1 text-right">
                          <ShareCell
                            value={draft[pi * n + y] ?? 0}
                            label={`${p.label} ${year}`}
                            onCommit={(v) =>
                              setDraft((d) => d && d.map((x, i) => (i === pi * n + y ? v : x)))
                            }
                          />
                        </td>
                      ))}
                      <td
                        data-testid={`mix-sum-${year}`}
                        className={`px-2 py-1 text-right ${ok ? '' : 'font-semibold text-red-700'}`}
                      >
                        {Math.round(sum * 10000) / 100}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
