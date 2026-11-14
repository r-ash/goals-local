import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  RAW_OUTPUT_NAMES,
  computeIndicators,
  decodeBaseline,
  type Indicators,
} from '@lf-local/domain';
import { loadReference, referenceNames } from '../../domain/src/testReference';
import { GoalsModel } from './goalsModel';

const built = existsSync(resolve(import.meta.dirname, '../build/lf_goals.wasm'));
const names = referenceNames();
const TOL = 1e-9;

let model: GoalsModel;
beforeAll(async () => {
  if (built) model = await GoalsModel.create();
});

describe.skipIf(!built)('WASM Goals model parity with native leapfrog-goals', () => {
  it('has fixtures to compare against', () => {
    expect(names.length).toBeGreaterThan(0);
  });

  it.each(names)('raw outputs and Indicators match the native reference for %s', (name) => {
    const ref = loadReference(name);
    const baseline = decodeBaseline(ref.baselineBytes);
    const t0 = performance.now();
    const out = model.run(baseline.params, { firstYear: ref.firstYear, finalYear: ref.finalYear });
    const ms = performance.now() - t0;

    let maxAbs = 0;
    let maxRel = 0;
    for (const key of RAW_OUTPUT_NAMES) {
      expect(out[key].shape).toEqual(ref.raw[key].shape);
      const a = out[key].data;
      const b = ref.raw[key].data;
      for (let i = 0; i < a.length; i++) {
        const diff = Math.abs((a[i] as number) - (b[i] as number));
        const bound = TOL + TOL * Math.abs(b[i] as number);
        if (diff > bound) {
          expect.fail(`${name} ${key}[${i}]: wasm ${a[i]} vs native ${b[i]}`);
        }
        maxAbs = Math.max(maxAbs, diff);
        if (Math.abs(b[i] as number) > 0)
          maxRel = Math.max(maxRel, diff / Math.abs(b[i] as number));
      }
    }
    console.log(
      `[parity] ${name}: run ${ms.toFixed(0)} ms, max abs diff ${maxAbs}, max rel diff ${maxRel}`,
    );

    const got = computeIndicators(out);
    for (const key of Object.keys(ref.indicators) as (keyof Indicators)[]) {
      ref.indicators[key].forEach((w, t) => {
        const g = got[key][t];
        if (w === null) expect(g).toBeNull();
        else expect(Math.abs((g as number) - w)).toBeLessThanOrEqual(TOL * Math.abs(w) + TOL);
      });
    }
  });

  it('is repeatable: a second run on the same instance gives identical outputs', () => {
    const ref = loadReference(names[0] as string);
    const baseline = decodeBaseline(ref.baselineBytes);
    const years = { firstYear: ref.firstYear, finalYear: ref.finalYear };
    const a = model.run(baseline.params, years);
    const b = model.run(baseline.params, years);
    expect(Array.from(b.p_infections.data)).toEqual(Array.from(a.p_infections.data));
  });

  it('rejects invalid input with a readable error instead of aborting', () => {
    const ref = loadReference(names[0] as string);
    const baseline = decodeBaseline(ref.baselineBytes);
    // years before the projection start
    expect(() =>
      model.run(baseline.params, { firstYear: ref.firstYear - 5, finalYear: ref.finalYear }),
    ).toThrow(/projection start year/);
    // missing parameter
    const rest = { ...baseline.params };
    delete rest.hts_per_year;
    expect(() => model.run(rest, { firstYear: ref.firstYear, finalYear: ref.finalYear })).toThrow(
      /hts_per_year/,
    );
    // truncated array
    const bad = {
      ...baseline.params,
      Sx: {
        kind: 'array' as const,
        dtype: 'float64' as const,
        shape: [1],
        data: new Float64Array(3),
      },
    };
    expect(() => model.run(bad, { firstYear: ref.firstYear, finalYear: ref.finalYear })).toThrow(
      /Invalid size/,
    );
    // model still usable afterwards
    expect(() =>
      model.run(baseline.params, { firstYear: ref.firstYear, finalYear: ref.finalYear }),
    ).not.toThrow();
  });
});
