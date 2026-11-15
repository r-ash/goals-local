import { describe, expect, it } from 'vitest';
import type { Baseline } from './baseline';
import {
  applyEdits,
  listEditedSeries,
  mixAt,
  mixSum,
  normaliseMix,
  setMixFrom,
  prepCoverageWithoutMix,
  readSeries,
  ART_UNAVAILABLE_REASON,
  artCoverageAvailable,
  artEditableBaseline,
  reachArtTarget,
  reachTarget,
  revertEdit,
  setEdit,
  validateEdit,
} from './edits';
import { artOffset, prepCovOffset, prepMixOffset } from './inputSeries';
import { applyScenario } from './project';

const metadata = {
  country: 'X',
  projectionName: 'X',
  firstYear: 2020,
  finalYear: 2030,
  goalsBaseYear: 2024,
  sourceFilename: 'x.pjnz',
  importedAt: '',
  importerVersions: {},
};
const N = 11;

function makeBaseline(): Baseline {
  const cov = new Float64Array(2 * 9 * N);
  const mix = new Float64Array(2 * 10 * 10 * N);
  // female (1) MRH (2): 10% coverage from 2022; mix all oral daily
  for (let y = 2; y < N; y++) cov[prepCovOffset(1, 2, y)] = 0.1;
  for (let y = 0; y < N; y++) mix[prepMixOffset(1, 2, 0, y)] = 1;
  // female HRH (3): coverage 50% from the base year but zero mix
  for (let y = 4; y < N; y++) cov[prepCovOffset(1, 3, y)] = 0.5;
  return {
    metadata,
    params: {
      prep_cov: { kind: 'array', dtype: 'float64', shape: [2, 9, N], data: cov },
      prep_method_mix: { kind: 'array', dtype: 'float64', shape: [2, 10, 10, N], data: mix },
      other: { kind: 'scalar', dtype: 'int32', value: 3 },
    },
  };
}

describe('readSeries', () => {
  it('extracts one sex x Risk group over all years', () => {
    const b = makeBaseline();
    const s = readSeries(b, 'prep_cov|female|mrh');
    expect(s).toHaveLength(N);
    expect(s.slice(0, 3)).toEqual([0, 0, 0.1]);
    expect(readSeries(b, 'prep_cov|male|mrh').every((v) => v === 0)).toBe(true);
  });
  it('rejects hidden and unsupported series', () => {
    const b = makeBaseline();
    expect(() => readSeries(b, 'prep_cov|female|msm')).toThrow();
    expect(() => readSeries(b, 'prep_cov|male|msmidu')).toThrow();
    expect(() => readSeries(b, 'art_cov|male')).toThrow();
  });
});

describe('applyEdits / applyScenario', () => {
  it('ignores Edits to series not editable yet (e.g. written by a newer client)', () => {
    const b = makeBaseline();
    expect(applyEdits(b, { 'art_cov|male': edit([0.5]) }).prep_cov).toBe(b.params.prep_cov);
  });
  it('writes the Edit into the right prep_cov slice only, without mutating the Baseline', () => {
    const b = makeBaseline();
    const before = Array.from((b.params.prep_cov as { data: Float64Array }).data);
    const values = readSeries(b, 'prep_cov|female|mrh').map((v, y) => (y > 4 ? 0.8 : v));
    const params = applyScenario(b, { edits: { 'prep_cov|female|mrh': edit(values) } });
    const data = (params.prep_cov as { data: Float64Array }).data;
    for (let y = 0; y < N; y++) {
      expect(data[prepCovOffset(1, 2, y)]).toBe(values[y]);
      expect(data[prepCovOffset(0, 2, y)]).toBe(0);
      expect(data[prepCovOffset(1, 3, y)]).toBe(y >= 4 ? 0.5 : 0);
    }
    expect(Array.from((b.params.prep_cov as { data: Float64Array }).data)).toEqual(before);
    expect(params.other).toBe(b.params.other);
  });
  it('returns the Baseline parameters unchanged with no Edits', () => {
    const b = makeBaseline();
    expect(applyEdits(b, {}).prep_cov).toBe(b.params.prep_cov);
  });
});

const edit = (values: number[]) => ({ values, editedBy: 't', editedAt: '' });

describe('reachTarget', () => {
  it('keeps history, ramps linearly from the base year and holds after the target year', () => {
    const base = readSeries(makeBaseline(), 'prep_cov|female|mrh');
    const out = reachTarget(base, metadata, 0.6, 2028);
    expect(out.slice(0, 5)).toEqual(base.slice(0, 5));
    expect(out[5]).toBeCloseTo(0.1 + 0.5 / 4, 12); // 2025
    expect(out[7]).toBeCloseTo(0.475, 12); // 2027
    expect(out[8]).toBeCloseTo(0.6, 12); // 2028
    expect(out[10]).toBe(0.6);
  });
  it('treats a target year at or before the base year as the first year after it', () => {
    const base = readSeries(makeBaseline(), 'prep_cov|female|mrh');
    const out = reachTarget(base, metadata, 0.3, 2000);
    expect(out[4]).toBe(base[4]);
    expect(out[5]).toBe(0.3);
  });
});

describe('validateEdit', () => {
  const b = makeBaseline();
  const key = 'prep_cov|female|mrh';
  it('accepts a valid whole series', () => {
    expect(validateEdit(b, key, reachTarget(readSeries(b, key), metadata, 0.5, 2028))).toEqual([]);
  });
  it('rejects out-of-range values', () => {
    const v = readSeries(b, key);
    v[8] = 1.2;
    v[9] = -0.1;
    expect(validateEdit(b, key, v)).toHaveLength(2);
  });
  it('rejects changed history years', () => {
    const v = readSeries(b, key);
    v[4] = 0.9; // 2024 = base year
    const problems = validateEdit(b, key, v);
    expect(problems).toEqual([expect.stringContaining('2024')]);
  });
  it('rejects wrong length and unknown series', () => {
    expect(validateEdit(b, key, [0.1])).toHaveLength(1);
    expect(validateEdit(b, 'prep_cov|female|msm', new Array(N).fill(0))).toHaveLength(1);
  });
});

describe('set / revert / list', () => {
  it('setEdit assigns a fresh Edit and a fresh array each time', () => {
    const sc = { edits: {} as Record<string, ReturnType<typeof edit>> };
    const values = [0.1, 0.2];
    setEdit(sc, 'k', values, 'Thandi', new Date('2026-01-02T00:00:00Z'));
    const first = sc.edits.k!;
    expect(first.values).toEqual(values);
    expect(first.values).not.toBe(values);
    expect(first.editedBy).toBe('Thandi');
    expect(first.editedAt).toBe('2026-01-02T00:00:00.000Z');
    setEdit(sc, 'k', values, 'Sipho');
    expect(sc.edits.k).not.toBe(first);
    expect(sc.edits.k!.values).not.toBe(first.values);
    expect(sc.edits.k!.editedBy).toBe('Sipho');
  });
  it('revert removes the Edit; list gives edited keys', () => {
    const sc = { edits: {} as Record<string, ReturnType<typeof edit>> };
    setEdit(sc, 'b', [1], 't');
    setEdit(sc, 'a', [1], 't');
    expect(listEditedSeries(sc)).toEqual(['a', 'b']);
    revertEdit(sc, 'a');
    expect(listEditedSeries(sc)).toEqual(['b']);
  });
});

describe('prepCoverageWithoutMix', () => {
  it('flags years with coverage but an all-zero product mix', () => {
    const b = makeBaseline();
    expect(prepCoverageWithoutMix(b.params, metadata, 'female', 'hrh')).toEqual([
      2025, 2026, 2027, 2028, 2029, 2030,
    ]);
    expect(prepCoverageWithoutMix(b.params, metadata, 'female', 'mrh')).toEqual([]);
  });
  it('sees coverage added by an Edit', () => {
    const b = makeBaseline();
    const v = readSeries(b, 'prep_cov|male|lrh').map((x, y) => (y > 4 ? 0.2 : x));
    const params = applyEdits(b, { 'prep_cov|male|lrh': edit(v) });
    expect(prepCoverageWithoutMix(params, metadata, 'male', 'lrh')).toHaveLength(6); // mix is zero for this group in the synthetic Baseline
  });
});

describe('PrEP product mix series', () => {
  const KEY = 'prep_mix|female|mrh';
  const years = { firstYear: 2020, finalYear: 2030, goalsBaseYear: 2024 };
  const set = (series: number[], p: number, y: number, v: number) => (series[p * N + y] = v);

  it('reads all Products x years product-major from column-major prep_method_mix', () => {
    const b = makeBaseline();
    const mix = (b.params.prep_method_mix as { data: Float64Array }).data;
    mix[prepMixOffset(1, 2, 5, 7)] = 0.25; // female MRH, inject_6mo, 2027
    const s = readSeries(b, KEY);
    expect(s).toHaveLength(10 * N);
    expect(s[5 * N + 7]).toBe(0.25);
    expect(s[0 * N + 7]).toBe(1);
    expect(readSeries(b, 'prep_mix|male|mrh').every((v) => v === 0)).toBe(true);
  });

  it('hides female MSM groups', () => {
    const b = makeBaseline();
    expect(() => readSeries(b, 'prep_mix|female|msm')).toThrow();
    expect(() => readSeries(b, 'prep_mix|male|msmidu')).not.toThrow();
  });

  it('applies an Edit into the right slice of prep_method_mix without mutating the Baseline', () => {
    const b = makeBaseline();
    const orig = new Float64Array((b.params.prep_method_mix as { data: Float64Array }).data);
    const v = readSeries(b, KEY);
    for (let y = 5; y < N; y++) {
      set(v, 0, y, 0.5);
      set(v, 5, y, 0.5);
    }
    const p = applyEdits(b, { [KEY]: { values: v } });
    const mix = (p.prep_method_mix as { data: Float64Array }).data;
    expect(mix[prepMixOffset(1, 2, 5, 6)]).toBe(0.5);
    expect(mix[prepMixOffset(1, 2, 0, 6)]).toBe(0.5);
    expect(mix[prepMixOffset(1, 2, 0, 3)]).toBe(1); // history untouched
    expect(mix[prepMixOffset(0, 2, 5, 6)]).toBe(0); // other sex untouched
    expect(mix[prepMixOffset(1, 3, 5, 6)]).toBe(0); // other group untouched
    expect((b.params.prep_method_mix as { data: Float64Array }).data).toEqual(orig);
    expect(p.prep_cov).toBe(b.params.prep_cov); // coverage not copied
  });

  it('validates sums, ranges, history and length', () => {
    const b = makeBaseline();
    const ok = readSeries(b, KEY);
    expect(validateEdit(b, KEY, ok)).toEqual([]);
    const bad = [...ok];
    set(bad, 0, 6, 0.6); // 2026: sums 60%
    expect(validateEdit(b, KEY, bad).join()).toMatch(/2026.*sum to 100%/);
    const hist = [...ok];
    set(hist, 0, 2, 0.5);
    set(hist, 5, 2, 0.5);
    expect(validateEdit(b, KEY, hist).join()).toMatch(/2022.*cannot be edited/);
    const neg = [...ok];
    set(neg, 0, 8, -0.5);
    set(neg, 1, 8, 1.5);
    expect(validateEdit(b, KEY, neg).join()).toMatch(/2028.*between 0% and 100%/);
    expect(validateEdit(b, KEY, ok.slice(1))[0]).toMatch(/Expected 110/);
    // an all-zero year is allowed (coverage can be 0 there)
    const zero = [...ok];
    set(zero, 0, 9, 0);
    expect(validateEdit(b, KEY, zero)).toEqual([]);
  });

  it('normaliseMix scales to 100% and leaves all-zero alone', () => {
    expect(normaliseMix([1, 1, 0, 0, 0, 0, 0, 0, 0, 0])[0]).toBe(0.5);
    expect(normaliseMix(new Array(10).fill(0))).toEqual(new Array(10).fill(0));
  });

  it('setMixFrom steps to the target from the year, keeping earlier years', () => {
    const cur = readSeries(makeBaseline(), KEY);
    const target = [0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0];
    const out = setMixFrom(cur, years, target, 2027, false);
    expect(mixAt(out, N, 4)).toEqual(mixAt(cur, N, 4)); // base year
    expect(mixAt(out, N, 6)[0]).toBe(1); // 2026 kept
    expect(mixAt(out, N, 7)[5]).toBe(0.5); // 2027
    expect(mixAt(out, N, 10)[0]).toBe(0.5);
    expect(validateEdit(makeBaseline(), KEY, out)).toEqual([]);
  });

  it('setMixFrom with transition blends linearly from the base-year mix and keeps sums at 100%', () => {
    const cur = readSeries(makeBaseline(), KEY);
    const target = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
    const out = setMixFrom(cur, years, target, 2028, true);
    expect(mixAt(out, N, 5)[5]).toBeCloseTo(0.25); // 2025
    expect(mixAt(out, N, 6)[5]).toBeCloseTo(0.5);
    expect(mixAt(out, N, 7)[5]).toBeCloseTo(0.75);
    expect(mixAt(out, N, 8)[5]).toBe(1);
    expect(mixAt(out, N, 9)[0]).toBe(0);
    for (let y = 5; y < N; y++) expect(mixSum(mixAt(out, N, y))).toBeCloseTo(1);
  });

  it('setMixFrom with transition from an all-zero base-year mix jumps to the target', () => {
    const cur = readSeries(makeBaseline(), 'prep_mix|female|hrh');
    const out = setMixFrom(cur, years, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], 2028, true);
    expect(mixAt(out, N, 5)[0]).toBe(1);
  });

  it('setMixFrom normalises the target and treats a from-year <= base year as base year + 1', () => {
    const cur = readSeries(makeBaseline(), KEY);
    const out = setMixFrom(cur, years, [2, 2, 0, 0, 0, 0, 0, 0, 0, 0], 2000, false);
    expect(mixAt(out, N, 4)).toEqual(mixAt(cur, N, 4));
    expect(mixAt(out, N, 5)[0]).toBe(0.5);
  });

  it('setEdit stores the mix series and the Edit overrides the mix in applyScenario', () => {
    const b = makeBaseline();
    const sc = { edits: {} as Record<string, never> } as unknown as Parameters<typeof setEdit>[0];
    const v = setMixFrom(readSeries(b, KEY), years, [0, 0, 0, 0, 0, 1, 0, 0, 0, 0], 2025, false);
    setEdit(sc, KEY, v, 't');
    const p = applyScenario(b, sc as never);
    const mix = (p.prep_method_mix as { data: Float64Array }).data;
    expect(mix[prepMixOffset(1, 2, 5, 10)]).toBe(1);
    expect(mix[prepMixOffset(1, 2, 0, 10)]).toBe(0);
  });

  it('a mix Edit clears the no-mix warning', () => {
    const b = makeBaseline();
    const v = setMixFrom(
      readSeries(b, 'prep_mix|female|hrh'),
      years,
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      2025,
      false,
    );
    const p = applyEdits(b, { 'prep_mix|female|hrh': { values: v } });
    expect(prepCoverageWithoutMix(p, years, 'female', 'hrh')).toEqual([]);
  });
});

describe('ART coverage series', () => {
  const KEY = 'art_cov|female';
  // female: numbers (isperc 0) through 2023, 40% in 2024 (base year) and after; male all numbers to 2025 then 70%
  function artBaseline(option = 0): Baseline {
    const b = makeBaseline();
    const num = new Float64Array(2 * N);
    const perc = new Int32Array(2 * N);
    for (let y = 0; y < N; y++) {
      num[artOffset(1, y)] = y < 4 ? 1000 + y : 0.4;
      perc[artOffset(1, y)] = y < 4 ? 0 : 1;
      num[artOffset(0, y)] = y < 6 ? 500 : 0.7;
      perc[artOffset(0, y)] = y < 6 ? 0 : 1;
    }
    return {
      metadata,
      params: {
        ...b.params,
        art15plus_num: { kind: 'array', dtype: 'float64', shape: [2, N], data: num },
        art15plus_isperc: { kind: 'array', dtype: 'int32', shape: [2, N], data: perc },
        art_entry_option: { kind: 'scalar', dtype: 'int32', value: option },
      },
    };
  }

  it('reads one series per sex from column-major art15plus_num', () => {
    const b = artBaseline();
    expect(readSeries(b, KEY)).toEqual([1000, 1001, 1002, 1003, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4]);
    expect(readSeries(b, 'art_cov|male')[0]).toBe(500);
    expect(() => readSeries(b, 'art_cov|female|hrh')).not.toThrow(); // extra segment ignored
  });

  it('applies an Edit as coverage and flips isperc for years after the base year only', () => {
    const b = artBaseline();
    const origNum = Array.from((b.params.art15plus_num as { data: Float64Array }).data);
    const origPerc = Array.from((b.params.art15plus_isperc as { data: Int32Array }).data);
    const values = reachArtTarget(b, 'male', 0.9, 2027);
    const params = applyEdits(b, { 'art_cov|male': edit(values) });
    const num = (params.art15plus_num as { data: Float64Array }).data;
    const perc = (params.art15plus_isperc as { data: Int32Array }).data;
    expect((params.art15plus_isperc as { dtype: string }).dtype).toBe('int32');
    for (let y = 0; y <= 4; y++) {
      expect(num[artOffset(0, y)]).toBe(origNum[artOffset(0, y)]);
      expect(perc[artOffset(0, y)]).toBe(origPerc[artOffset(0, y)]);
    }
    // 2025 (index 5) is after the base year: isperc was 0 (number) and is forced to 1
    expect(origPerc[artOffset(0, 5)]).toBe(0);
    for (let y = 5; y < N; y++) expect(perc[artOffset(0, y)]).toBe(1);
    expect(num[artOffset(0, 10)]).toBeCloseTo(0.9, 10);
    // female untouched; Baseline not mutated
    for (let y = 0; y < N; y++) expect(num[artOffset(1, y)]).toBe(origNum[artOffset(1, y)]);
    expect(Array.from((b.params.art15plus_num as { data: Float64Array }).data)).toEqual(origNum);
    expect(Array.from((b.params.art15plus_isperc as { data: Int32Array }).data)).toEqual(origPerc);
  });

  it('reach helper ramps linearly from the base-year coverage and holds', () => {
    const b = artBaseline();
    const v = reachArtTarget(b, 'female', 0.6, 2028);
    expect(v.slice(0, 5)).toEqual(readSeries(b, KEY).slice(0, 5));
    expect(v[5]).toBeCloseTo(0.45, 10);
    expect(v[8]).toBeCloseTo(0.6, 10);
    expect(v[10]).toBeCloseTo(0.6, 10);
  });

  it('ramps from 0% when the base year is a number', () => {
    const b = artBaseline();
    const v = reachArtTarget(b, 'male', 0.8, 2026); // male base year (2024) is a number
    expect(v[3]).toBe(500);
    expect(v[4]).toBe(500);
    expect(v[5]).toBeCloseTo(0.4, 10);
    expect(v[6]).toBeCloseTo(0.8, 10);
  });

  it('replaces future Baseline numbers by the last coverage for editing', () => {
    const b = artBaseline();
    const e = artEditableBaseline(b, 'male');
    expect(e[4]).toBe(500);
    expect(e[5]).toBe(0); // number after base year, no earlier coverage
    expect(e[6]).toBe(0.7);
  });

  it('validates coverage range, length and history', () => {
    const b = artBaseline();
    const ok = reachArtTarget(b, 'female', 0.6, 2028);
    expect(validateEdit(b, KEY, ok)).toEqual([]);
    expect(
      validateEdit(
        b,
        KEY,
        ok.map((v, y) => (y === 8 ? 1.2 : v)),
      )[0],
    ).toMatch(/2028.*between/);
    expect(
      validateEdit(
        b,
        KEY,
        ok.map((v, y) => (y === 6 ? -0.1 : v)),
      ),
    ).toHaveLength(1);
    expect(
      validateEdit(
        b,
        KEY,
        ok.map((v, y) => (y === 1 ? 5 : v)),
      )[0],
    ).toMatch(/base year/);
    expect(validateEdit(b, KEY, ok.slice(1))[0]).toMatch(/Expected 11/);
  });

  it('is unavailable when art_entry_option != 0: validation fails and Edits are not applied', () => {
    const b = artBaseline(2);
    expect(artCoverageAvailable(b)).toBe(false);
    expect(artCoverageAvailable(artBaseline(0))).toBe(true);
    const ok = readSeries(b, KEY).map((v, y) => (y > 4 ? 0.9 : v));
    expect(validateEdit(b, KEY, ok)).toEqual([ART_UNAVAILABLE_REASON]);
    const params = applyEdits(b, { [KEY]: edit(ok) });
    expect(params.art15plus_num).toBe(b.params.art15plus_num);
    expect(params.art15plus_isperc).toBe(b.params.art15plus_isperc);
  });
});
