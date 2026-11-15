import { describe, expect, it } from 'vitest';
import { isHistoryYear, reshapeSeries } from './reshape';

// 2020..2040, base year 2024 at 5%; history 2020-2024 = 5%, later years 5% flat unless stated.
const FIRST = 2020;
const BASE = 2024;
const mk = (f: (y: number) => number) => Array.from({ length: 21 }, (_, i) => f(FIRST + i));
const flat = mk(() => 0.05);
const get = (v: number[], y: number) => v[y - FIRST]!;
const run = (o: Partial<Parameters<typeof reshapeSeries>[0]> & { year: number; value: number }) =>
  reshapeSeries({ values: flat, firstYear: FIRST, goalsBaseYear: BASE, lockedYears: [], ...o });

describe('isHistoryYear', () => {
  it('includes the base year and earlier only', () => {
    expect(isHistoryYear(2024, 2024)).toBe(true);
    expect(isHistoryYear(2019, 2024)).toBe(true);
    expect(isHistoryYear(2025, 2024)).toBe(false);
  });
});

describe('reshapeSeries worked examples', () => {
  it('example 1: nothing locked, drag 2030 to 40%', () => {
    const out = run({ year: 2030, value: 0.4 });
    expect([2025, 2026, 2027, 2028, 2029].map((y) => get(out, y))).toEqual([
      0.108, 0.167, 0.225, 0.283, 0.342,
    ]);
    for (let y = 2030; y <= 2040; y++) expect(get(out, y)).toBe(0.4);
    for (let y = 2020; y <= 2024; y++) expect(get(out, y)).toBe(0.05);
  });
  it('example 2: 2027 locked at 20%, drag 2030 to 40%', () => {
    const values = mk((y) => (y === 2027 ? 0.2 : 0.05));
    const out = reshapeSeries({
      values,
      firstYear: FIRST,
      goalsBaseYear: BASE,
      lockedYears: [2027],
      year: 2030,
      value: 0.4,
    });
    expect(get(out, 2025)).toBe(0.05);
    expect(get(out, 2026)).toBe(0.05);
    expect(get(out, 2027)).toBe(0.2);
    expect(get(out, 2028)).toBe(0.267);
    expect(get(out, 2029)).toBe(0.333);
    for (let y = 2030; y <= 2040; y++) expect(get(out, y)).toBe(0.4);
  });
  it('example 3: as 2 plus 2035 locked at 50%', () => {
    const values = mk((y) => (y === 2027 ? 0.2 : y === 2035 ? 0.5 : 0.05));
    const out = reshapeSeries({
      values,
      firstYear: FIRST,
      goalsBaseYear: BASE,
      lockedYears: [2027, 2035],
      year: 2030,
      value: 0.4,
    });
    expect(get(out, 2028)).toBe(0.267);
    expect(get(out, 2030)).toBe(0.4);
    expect(get(out, 2031)).toBe(0.42);
    expect(get(out, 2032)).toBe(0.44);
    expect(get(out, 2033)).toBe(0.46);
    expect(get(out, 2034)).toBe(0.48);
    expect(get(out, 2035)).toBe(0.5);
    expect(get(out, 2036)).toBe(0.05); // unchanged
    expect(out.slice(0, 8)).toEqual(values.slice(0, 5).concat([0.05, 0.05, 0.2]));
  });
});

describe('reshapeSeries edge cases', () => {
  it('first free year after the base year: only it and later years change', () => {
    const out = run({ year: 2025, value: 0.3 });
    expect(out.slice(0, 5)).toEqual(flat.slice(0, 5));
    for (let y = 2025; y <= 2040; y++) expect(get(out, y)).toBe(0.3);
  });
  it('final year: interpolates up to it with nothing after', () => {
    const out = run({ year: 2040, value: 0.37 });
    expect(get(out, 2040)).toBe(0.37);
    expect(get(out, 2032)).toBe(0.21);
    expect(out).toHaveLength(21);
  });
  it('R immediately next to Y: no years between', () => {
    const values = mk((y) => (y === 2031 ? 0.5 : 0.05));
    const out = reshapeSeries({
      values,
      firstYear: FIRST,
      goalsBaseYear: BASE,
      lockedYears: [2031],
      year: 2030,
      value: 0.2,
    });
    expect(get(out, 2030)).toBe(0.2);
    expect(get(out, 2031)).toBe(0.5);
    expect(get(out, 2032)).toBe(0.05);
  });
  it('clamps above 100% and below 0%', () => {
    expect(get(run({ year: 2030, value: 1.7 }), 2030)).toBe(1);
    expect(get(run({ year: 2030, value: -0.4 }), 2040)).toBe(0);
  });
  it('rounds to 0.001', () => {
    expect(get(run({ year: 2030, value: 0.123456 }), 2030)).toBe(0.123);
  });
  it('throws for a manually locked or history target year', () => {
    expect(() => run({ year: 2027, value: 0.3, lockedYears: [2027] })).toThrow(/locked/);
    expect(() => run({ year: 2024, value: 0.3 })).toThrow(/History/);
    expect(() => run({ year: 2019, value: 0.3 })).toThrow();
    expect(() => run({ year: 2050, value: 0.3 })).toThrow(/outside/);
  });
  it('ignores manual locks on history years', () => {
    const out = run({ year: 2030, value: 0.4, lockedYears: [2022] });
    expect(get(out, 2027)).toBeGreaterThan(0.05);
  });
  it('leftAnchorAtBase overrides the base-year value used for interpolation', () => {
    const out = run({ year: 2030, value: 0.4, leftAnchorAtBase: 0 });
    expect(get(out, 2024)).toBe(0.05); // history untouched
    expect(get(out, 2027)).toBe(0.2);
  });
  it('does not mutate the input', () => {
    const copy = [...flat];
    run({ year: 2030, value: 0.4 });
    expect(flat).toEqual(copy);
  });
});
