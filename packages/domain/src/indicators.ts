import type { RawOutputs } from './model';

/** Annual Indicator series, one value per output year; `null` where undefined. */
export interface Indicators {
  newInfections: (number | null)[];
  incidence15to49: (number | null)[];
  prevalence15to49: (number | null)[];
  numberOnArt: (number | null)[];
  aidsDeaths: (number | null)[];
}
export type IndicatorKey = keyof Indicators;

const AGE_15 = 15;
const AGE_49 = 49;

/**
 * PRD "Indicators" formulas. `p_*` arrays are [age (81), sex (2), year]; the ART arrays have
 * year last and are summed over everything else. Mirrors `services/importer/.../indicators.py`.
 */
export function computeIndicators(raw: RawOutputs): Indicators {
  const { p_totpop, p_hivpop, p_infections, p_hiv_deaths } = raw;
  const [nAge, nSex, nYears] = p_infections.shape as [number, number, number];
  const at = (a: number, s: number, t: number) => a + nAge * (s + nSex * t);

  const sumOverAgeSex = (data: Float64Array, t: number, a0 = 0, a1 = nAge - 1): number => {
    let sum = 0;
    for (let s = 0; s < nSex; s++) for (let a = a0; a <= a1; a++) sum += data[at(a, s, t)] ?? 0;
    return sum;
  };
  const sumYearLast = (arr: { shape: number[]; data: Float64Array }): number[] => {
    const n = arr.shape[arr.shape.length - 1] ?? 0;
    const stride = arr.data.length / n;
    const out: number[] = [];
    for (let t = 0; t < n; t++) {
      let sum = 0;
      for (let i = t * stride; i < (t + 1) * stride; i++) sum += arr.data[i] ?? 0;
      out.push(sum);
    }
    return out;
  };

  const newInfections: number[] = [];
  const aidsDeaths: number[] = [];
  const totpop1549: number[] = [];
  const hivpop1549: number[] = [];
  const inf1549: number[] = [];
  for (let t = 0; t < nYears; t++) {
    newInfections.push(sumOverAgeSex(p_infections.data, t));
    aidsDeaths.push(sumOverAgeSex(p_hiv_deaths.data, t));
    totpop1549.push(sumOverAgeSex(p_totpop.data, t, AGE_15, AGE_49));
    hivpop1549.push(sumOverAgeSex(p_hivpop.data, t, AGE_15, AGE_49));
    inf1549.push(sumOverAgeSex(p_infections.data, t, AGE_15, AGE_49));
  }

  const incidence15to49: (number | null)[] = new Array<number | null>(nYears).fill(null);
  for (let t = 1; t < nYears; t++) {
    const denom = (totpop1549[t - 1] as number) - (hivpop1549[t - 1] as number);
    incidence15to49[t] = denom > 0 ? ((inf1549[t] as number) / denom) * 1000 : null;
  }
  const prevalence15to49 = hivpop1549.map((h, t) => {
    const p = totpop1549[t] as number;
    return p > 0 ? (h / p) * 100 : null;
  });

  const art = sumYearLast(raw.h_artpop);
  const art1 = sumYearLast(raw.hc1_artpop);
  const art2 = sumYearLast(raw.hc2_artpop);
  const numberOnArt = art.map((v, t) => v + (art1[t] as number) + (art2[t] as number));

  return { newInfections, incidence15to49, prevalence15to49, numberOnArt, aidsDeaths };
}
