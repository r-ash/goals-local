import { describe, expect, it } from 'vitest';
import { computeIndicators, type Indicators } from './indicators';
import { loadReference, referenceNames } from './testReference';

const names = referenceNames();

describe('computeIndicators', () => {
  it.skipIf(names.length === 0)('has at least one reference fixture', () => {
    expect(names).toContain('SouthAfrica');
  });

  it.each(names)('agrees with the Python reference Indicators for %s', (name) => {
    const ref = loadReference(name);
    const got = computeIndicators(ref.raw);
    for (const key of Object.keys(ref.indicators) as (keyof Indicators)[]) {
      const want = ref.indicators[key];
      expect(got[key]).toHaveLength(want.length);
      want.forEach((w, t) => {
        const g = got[key][t];
        if (w === null) expect(g).toBeNull();
        else expect(Math.abs((g as number) - w)).toBeLessThanOrEqual(1e-9 * Math.abs(w) + 1e-9);
      });
    }
  });

  it('computes simple sums on a tiny synthetic example', () => {
    const years = 2;
    const mk = (shape: number[], fill: (i: number) => number) => {
      const n = shape.reduce((a, b) => a * b, 1);
      return { shape, data: Float64Array.from({ length: n }, (_, i) => fill(i)) };
    };
    const raw = {
      p_totpop: mk([81, 2, years], () => 10),
      p_hivpop: mk([81, 2, years], () => 1),
      p_infections: mk([81, 2, years], () => 0.5),
      p_hiv_deaths: mk([81, 2, years], () => 0.25),
      h_artpop: mk([3, 7, 66, 2, years], () => 0.001),
      hc1_artpop: mk([3, 7, 15, years], () => 0),
      hc2_artpop: mk([3, 7, 5, years], () => 0),
    };
    const ind = computeIndicators(raw);
    expect(ind.newInfections[0]).toBeCloseTo(81);
    expect(ind.aidsDeaths[1]).toBeCloseTo(40.5);
    expect(ind.prevalence15to49[0]).toBeCloseTo(10);
    expect(ind.incidence15to49[0]).toBeNull();
    // inf 15-49: 35 ages * 2 sexes * 0.5 = 35 ; denom (10-1)*70 = 630
    expect(ind.incidence15to49[1]).toBeCloseTo((35 / 630) * 1000);
    expect(ind.numberOnArt[0]).toBeCloseTo(3 * 7 * 66 * 2 * 0.001);
  });
});
