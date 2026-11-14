import type { Baseline, BaselineMetadata, ParamValue } from './baseline';
import {
  PREP_COV_RISK_GROUP_COUNT,
  PREP_PRODUCTS,
  PREP_RISK_GROUPS,
  SEXES,
  parseSeriesKey,
  prepCovOffset,
  prepMixOffset,
  riskGroupIndex,
  seriesKey,
  sexIndex,
  type SeriesRef,
} from './inputSeries';
import type { Edit, Scenario } from './project';

/**
 * Edit machinery shared by every Intervention editor: reading an Input series from the Baseline,
 * writing an Edit into model parameters, validation, and the set / revert operations.
 *
 * Series values are one number per model year (`firstYear..finalYear`). Only PrEP coverage is
 * implemented so far; PrEP product mix and ART coverage are added by later issues.
 */

/** Placeholder editor name until display names exist (issue 11). */
export const PLACEHOLDER_EDITOR = 'Anonymous';

type YearInfo = Pick<BaselineMetadata, 'firstYear' | 'finalYear' | 'goalsBaseYear'>;

export const yearCount = (m: Pick<BaselineMetadata, 'firstYear' | 'finalYear'>): number =>
  m.finalYear - m.firstYear + 1;

function arrayParam(params: Record<string, ParamValue>, name: string): Float64Array {
  const p = params[name];
  if (p?.kind !== 'array' || p.dtype !== 'float64') throw new Error(`Baseline lacks ${name}`);
  return p.data;
}

export function isSupportedSeries(ref: SeriesRef): boolean {
  if (ref.intervention !== 'prep_cov' && ref.intervention !== 'prep_mix') return false;
  const g = PREP_RISK_GROUPS.find((x) => x.id === ref.riskGroup);
  if (!g || !g.sexes.includes(ref.sex)) return false;
  return ref.intervention === 'prep_mix' || riskGroupIndex(g.id) < PREP_COV_RISK_GROUP_COUNT;
}

function assertSupported(ref: SeriesRef): void {
  if (!isSupportedSeries(ref)) throw new Error(`Unsupported Input series: ${seriesKey(ref)}`);
}

export const N_PRODUCTS = PREP_PRODUCTS.length;

/**
 * The Baseline values of one Input series (all years). A PrEP product mix series is laid out
 * product-major: index `product * nYears + yearIndex`, so its length is `N_PRODUCTS * nYears`.
 */
export function readSeries(baseline: Pick<Baseline, 'metadata' | 'params'>, key: string): number[] {
  const ref = parseSeriesKey(key);
  assertSupported(ref);
  const n = yearCount(baseline.metadata);
  const s = sexIndex(ref.sex);
  const g = riskGroupIndex(ref.riskGroup!);
  if (ref.intervention === 'prep_mix') {
    const mix = arrayParam(baseline.params, 'prep_method_mix');
    return Array.from(
      { length: N_PRODUCTS * n },
      (_, i) => mix[prepMixOffset(s, g, Math.floor(i / n), i % n)] ?? 0,
    );
  }
  const cov = arrayParam(baseline.params, 'prep_cov');
  return Array.from({ length: n }, (_, y) => cov[prepCovOffset(s, g, y)] ?? 0);
}

/** Index of the Goals base year within a series. Years at or before it are history. */
export const baseYearIndex = (m: Pick<BaselineMetadata, 'firstYear' | 'goalsBaseYear'>): number =>
  m.goalsBaseYear - m.firstYear;

/** Validate whole-series Edit values; returns human-readable problems (empty when valid). */
export function validateEdit(
  baseline: Pick<Baseline, 'metadata' | 'params'>,
  key: string,
  values: readonly number[],
): string[] {
  const problems: string[] = [];
  let ref: SeriesRef;
  try {
    ref = parseSeriesKey(key);
    assertSupported(ref);
  } catch (e) {
    return [(e as Error).message];
  }
  const n = yearCount(baseline.metadata);
  const isMix = ref.intervention === 'prep_mix';
  const expected = isMix ? N_PRODUCTS * n : n;
  if (values.length !== expected) {
    return [`Expected ${expected} values but got ${values.length}`];
  }
  const base = readSeries(baseline, key);
  const bi = baseYearIndex(baseline.metadata);
  const yearOf = (y: number) => baseline.metadata.firstYear + y;
  if (isMix) {
    for (let y = 0; y < n; y++) {
      let sum = 0;
      let bad = false;
      for (let p = 0; p < N_PRODUCTS; p++) {
        const v = values[p * n + y]!;
        if (!Number.isFinite(v) || v < 0 || v > 1) bad = true;
        else sum += v;
        if (y <= bi && v !== base[p * n + y]) {
          problems.push(`${yearOf(y)}: years up to the Goals base year cannot be edited`);
          break;
        }
      }
      if (bad) problems.push(`${yearOf(y)}: shares must be between 0% and 100%`);
      else if (y > bi && Math.abs(sum - 1) > MIX_TOLERANCE && sum !== 0) {
        problems.push(`${yearOf(y)}: shares must sum to 100% (currently ${mixPct(sum)}%)`);
      }
    }
    return problems;
  }
  for (let y = 0; y < n; y++) {
    const v = values[y]!;
    if (!Number.isFinite(v) || v < 0 || v > 1) {
      problems.push(`${yearOf(y)}: coverage must be between 0% and 100%`);
    } else if (y <= bi && v !== base[y]) {
      problems.push(`${yearOf(y)}: years up to the Goals base year cannot be edited`);
    }
  }
  return problems;
}

const MIX_TOLERANCE = 1e-6;
const mixPct = (sum: number): number => Math.round(sum * 10000) / 100;

/**
 * Model parameters for a Scenario: the Baseline plus each Edit written into its slice.
 * Does not mutate the Baseline; only parameters that are edited are copied.
 */
export function applyEdits(
  baseline: Pick<Baseline, 'metadata' | 'params'>,
  edits: Record<string, Pick<Edit, 'values'>>,
): Record<string, ParamValue> {
  const params = { ...baseline.params };
  const n = yearCount(baseline.metadata);
  let covCopy: Float64Array | undefined;
  let mixCopy: Float64Array | undefined;
  for (const [key, edit] of Object.entries(edits)) {
    let ref: SeriesRef;
    try {
      ref = parseSeriesKey(key);
    } catch {
      continue;
    }
    if (!isSupportedSeries(ref)) continue; // not editable yet (later issues) or unknown
    const s = sexIndex(ref.sex);
    const g = riskGroupIndex(ref.riskGroup!);
    if (ref.intervention === 'prep_mix') {
      if (edit.values.length !== N_PRODUCTS * n) {
        throw new Error(`Edit ${key} has ${edit.values.length} values`);
      }
      const orig = params.prep_method_mix;
      if (orig?.kind !== 'array' || orig.dtype !== 'float64') {
        throw new Error('Baseline lacks prep_method_mix');
      }
      mixCopy ??= new Float64Array(orig.data);
      for (let p = 0; p < N_PRODUCTS; p++) {
        for (let y = 0; y < n; y++) mixCopy[prepMixOffset(s, g, p, y)] = edit.values[p * n + y]!;
      }
      continue;
    }
    if (edit.values.length !== n) throw new Error(`Edit ${key} has ${edit.values.length} values`);
    const orig = params.prep_cov;
    if (orig?.kind !== 'array' || orig.dtype !== 'float64')
      throw new Error('Baseline lacks prep_cov');
    covCopy ??= new Float64Array(orig.data);
    for (let y = 0; y < n; y++) covCopy[prepCovOffset(s, g, y)] = edit.values[y]!;
  }
  if (covCopy) {
    const orig = baseline.params.prep_cov as Extract<ParamValue, { kind: 'array' }>;
    params.prep_cov = { kind: 'array', dtype: 'float64', shape: orig.shape, data: covCopy };
  }
  if (mixCopy) {
    const orig = baseline.params.prep_method_mix as Extract<ParamValue, { kind: 'array' }>;
    params.prep_method_mix = { kind: 'array', dtype: 'float64', shape: orig.shape, data: mixCopy };
  }
  return params;
}

/**
 * "Reach `target` by `targetYear`": history (<= base year) from the Baseline, linear from the
 * base-year value to `target` at `targetYear`, then held at `target`. Returns a full series.
 */
export function reachTarget(
  baseSeries: readonly number[],
  years: YearInfo,
  target: number,
  targetYear: number,
): number[] {
  const bi = baseYearIndex(years);
  const start = baseSeries[bi] ?? 0;
  const ty = Math.max(targetYear, years.goalsBaseYear + 1);
  return baseSeries.map((v, y) => {
    const year = years.firstYear + y;
    if (y <= bi) return v;
    if (year >= ty) return target;
    return start + ((target - start) * (year - years.goalsBaseYear)) / (ty - years.goalsBaseYear);
  });
}

/** Set an Edit: always assigns a fresh Edit object holding a fresh array (ADR-0002). */
export function setEdit(
  scenario: Pick<Scenario, 'edits'>,
  key: string,
  values: readonly number[],
  editedBy: string = PLACEHOLDER_EDITOR,
  now: Date = new Date(),
): void {
  scenario.edits[key] = { values: [...values], editedBy, editedAt: now.toISOString() };
}

/** Revert an Input series to the Baseline by removing its Edit. */
export function revertEdit(scenario: Pick<Scenario, 'edits'>, key: string): void {
  delete scenario.edits[key];
}

/** Keys of the Input series with an Edit in this Scenario. */
export function listEditedSeries(scenario: Pick<Scenario, 'edits'>): string[] {
  return Object.keys(scenario.edits).sort();
}

/**
 * Years (after the Goals base year) where PrEP coverage for a sex x Risk group is above zero but
 * its PrEP product mix is all zero, so PrEP has no effect. Reads the effective `params`.
 */
export function prepCoverageWithoutMix(
  params: Record<string, ParamValue>,
  years: YearInfo,
  sex: SeriesRef['sex'],
  riskGroup: string,
): number[] {
  const cov = arrayParam(params, 'prep_cov');
  const mix = arrayParam(params, 'prep_method_mix');
  const s = SEXES.indexOf(sex);
  const g = riskGroupIndex(riskGroup);
  const out: number[] = [];
  for (let y = baseYearIndex(years) + 1; y < yearCount(years); y++) {
    if ((cov[prepCovOffset(s, g, y)] ?? 0) <= 0) continue;
    let sum = 0;
    for (let p = 0; p < 10; p++) sum += mix[prepMixOffset(s, g, p, y)] ?? 0;
    if (sum === 0) out.push(years.firstYear + y);
  }
  return out;
}

// ---- PrEP product mix helpers (series laid out product-major, see readSeries) ----

/** The mix (one share per Product) of a mix series at a year index. */
export function mixAt(series: readonly number[], nYears: number, yearIndex: number): number[] {
  return Array.from({ length: N_PRODUCTS }, (_, p) => series[p * nYears + yearIndex] ?? 0);
}

/** Sum of the shares of a mix. */
export const mixSum = (mix: readonly number[]): number => mix.reduce((a, b) => a + b, 0);

/** Scale shares so they sum to 1; an all-zero mix is returned unchanged. */
export function normaliseMix(mix: readonly number[]): number[] {
  const t = mixSum(mix);
  return t > 0 ? mix.map((v) => v / t) : [...mix];
}

/**
 * "From year `fromYear`, set the mix to `target`": history (<= base year) is untouched. Years from
 * `fromYear` hold `target`. Years between the base year and `fromYear` keep `current`, or, when
 * `transition` is set, blend linearly from the base-year mix of `current` to `target` (a base-year
 * mix of all zeros has nothing to blend from, so those years jump to `target`).
 * `target` is normalised to sum to 100%.
 */
export function setMixFrom(
  current: readonly number[],
  years: YearInfo,
  target: readonly number[],
  fromYear: number,
  transition: boolean,
): number[] {
  const n = yearCount(years);
  const bi = baseYearIndex(years);
  const tgt = normaliseMix(target);
  const start = mixAt(current, n, bi);
  const from = Math.max(fromYear, years.goalsBaseYear + 1);
  const out = [...current];
  for (let y = bi + 1; y < n; y++) {
    const year = years.firstYear + y;
    let mix: number[] | null = null;
    if (year >= from) mix = tgt;
    else if (transition) {
      const w = (year - years.goalsBaseYear) / (from - years.goalsBaseYear);
      mix = mixSum(start) > 0 ? tgt.map((t, p) => start[p]! + (t - start[p]!) * w) : tgt;
    }
    if (mix) for (let p = 0; p < N_PRODUCTS; p++) out[p * n + y] = mix[p]!;
  }
  return out;
}
