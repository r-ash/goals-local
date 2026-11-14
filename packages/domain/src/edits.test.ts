import { describe, expect, it } from 'vitest';
import type { Baseline } from './baseline';
import {
  applyEdits,
  listEditedSeries,
  prepCoverageWithoutMix,
  readSeries,
  reachTarget,
  revertEdit,
  setEdit,
  validateEdit,
} from './edits';
import { prepCovOffset, prepMixOffset } from './inputSeries';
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
    setEdit(sc, 'k', values);
    expect(sc.edits.k).not.toBe(first);
    expect(sc.edits.k!.values).not.toBe(first.values);
    expect(sc.edits.k!.editedBy).toBe('Anonymous');
  });
  it('revert removes the Edit; list gives edited keys', () => {
    const sc = { edits: {} as Record<string, ReturnType<typeof edit>> };
    setEdit(sc, 'b', [1]);
    setEdit(sc, 'a', [1]);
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
