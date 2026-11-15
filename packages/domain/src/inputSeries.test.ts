import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeBaseline } from './baseline';
import {
  artOffset,
  listInputSeries,
  parseSeriesKey,
  prepCovOffset,
  prepMixOffset,
  riskGroupIndex,
  seriesKey,
} from './inputSeries';

const saPath = fileURLToPath(
  new URL('../../../fixtures/reference/SouthAfrica.baseline.gz', import.meta.url),
);

describe('Input series catalogue', () => {
  it('builds and parses stable keys', () => {
    expect(seriesKey({ intervention: 'prep_cov', sex: 'female', riskGroup: 'hrh' })).toBe(
      'prep_cov|female|hrh',
    );
    expect(seriesKey({ intervention: 'art_cov', sex: 'male' })).toBe('art_cov|male');
    expect(parseSeriesKey('prep_mix|female|hrh')).toEqual({
      intervention: 'prep_mix',
      sex: 'female',
      riskGroup: 'hrh',
    });
    expect(() => parseSeriesKey('nope|male')).toThrow();
    expect(() => parseSeriesKey('prep_cov|male')).toThrow();
  });

  it('hides female MSM groups and the mix-only MSM-IDU coverage group', () => {
    const keys = listInputSeries().map(seriesKey);
    expect(keys).toContain('prep_cov|male|msmhr');
    expect(keys).not.toContain('prep_cov|male|msmidu');
    expect(keys).toContain('prep_mix|male|msmidu');
    expect(keys.filter((k) => k.startsWith('prep_cov|female'))).toHaveLength(5);
    expect(keys.filter((k) => k.startsWith('prep_mix|female'))).toHaveLength(5);
    expect(keys).toContain('art_cov|female');
  });

  it('offsets are column-major', () => {
    expect(prepCovOffset(1, 0, 0)).toBe(1);
    expect(prepCovOffset(0, 1, 0)).toBe(2);
    expect(prepCovOffset(0, 0, 1)).toBe(18);
    expect(prepMixOffset(0, 0, 1, 0)).toBe(20);
    expect(prepMixOffset(0, 0, 0, 1)).toBe(200);
    expect(artOffset(1, 3)).toBe(7);
  });

  // The committed SouthAfrica Baseline lets us check the documented index orders against real data:
  // SouthAfrica.PJNZ has female HRH PrEP coverage 50% from 2025 but an all-zero product mix there.
  it.skipIf(!existsSync(saPath))('matches the SouthAfrica Baseline', () => {
    const b = decodeBaseline(new Uint8Array(readFileSync(saPath)));
    const { firstYear, goalsBaseYear, finalYear } = b.metadata;
    expect([firstYear, goalsBaseYear, finalYear]).toEqual([1970, 2025, 2050]);
    const nYears = finalYear - firstYear + 1;
    const cov = b.params.prep_cov;
    const mix = b.params.prep_method_mix;
    if (cov?.kind !== 'array' || mix?.kind !== 'array') throw new Error('prep arrays missing');
    expect(cov.shape).toEqual([2, 9, nYears]);
    expect(mix.shape).toEqual([2, 10, 10, nYears]);
    const t = 2030 - firstYear;
    const f = 1;
    const hrh = riskGroupIndex('hrh');
    expect(cov.data[prepCovOffset(f, hrh, t)]).toBeCloseTo(0.5, 10);
    expect(cov.data[prepCovOffset(0, hrh, t)]).toBe(0); // males: none
    let mixSum = 0;
    for (let p = 0; p < 10; p++) mixSum += mix.data[prepMixOffset(f, hrh, p, t)] ?? 0;
    expect(mixSum).toBe(0);
    const art = b.params.art15plus_num;
    const isperc = b.params.art15plus_isperc;
    if (art?.kind !== 'array' || isperc?.kind !== 'array') throw new Error('art arrays missing');
    expect(art.shape).toEqual([2, nYears]);
    expect(isperc.data[artOffset(1, nYears - 1)]).toBe(1); // future years are coverage
    expect(art.data[artOffset(1, nYears - 1)]).toBeLessThanOrEqual(1);
    expect(b.params.goals_base_year_idx).toEqual({ kind: 'scalar', dtype: 'int32', value: 55 });
    expect(b.params.art_entry_option).toEqual({ kind: 'scalar', dtype: 'int32', value: 0 });
  });
});

describe('seriesLabel', () => {
  it('labels PrEP and ART series for humans', async () => {
    const { seriesLabel } = await import('./inputSeries');
    expect(seriesLabel('prep_cov|female|hrh')).toBe(
      'PrEP coverage · Female · High-risk heterosexual',
    );
    expect(seriesLabel('prep_mix|male|msm')).toBe('PrEP product mix · Male · MSM');
    expect(seriesLabel('art_cov|female')).toBe('ART coverage · Female');
    expect(seriesLabel('garbage')).toBe('garbage');
  });
});
