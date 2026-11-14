import { describe, expect, it } from 'vitest';
import { csvField, csvFileName, csvNumber, impactToCsv, resultsToCsv } from './csv';
import type { Indicators } from './indicators';

const ind = (v: number): Indicators => ({
  newInfections: [v, v + 1],
  incidence15to49: [null, 0.123456789012],
  prevalence15to49: [10, 11],
  numberOnArt: [1000, 2000],
  aidsDeaths: [v * 2, v * 2],
});
const o = {
  projectName: 'South, Africa',
  exportDate: '2026-11-14',
  firstYear: 2025,
  finalYear: 2026,
};

describe('csv', () => {
  it('escapes commas, quotes and newlines; neutralises formulas', () => {
    expect(csvField('Scale up, "fast"')).toBe('"Scale up, ""fast"""');
    expect(csvField('a\nb')).toBe('"a\nb"');
    expect(csvField('plain')).toBe('plain');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
  });
  it('formats numbers independent of locale, blank for null', () => {
    expect(csvNumber(1234567.5)).toBe('1234567.5');
    expect(csvNumber(0.123456789012)).toBe('0.123456789');
    expect(csvNumber(null)).toBe('');
    expect(csvNumber(NaN)).toBe('');
    expect(csvNumber(1e-12)).toBe('1e-12');
  });
  it('writes long-format Results with header comments and out-of-date flag', () => {
    const csv = resultsToCsv(
      [
        { name: 'Base, "ref"', status: 'current', indicators: ind(100) },
        { name: 'Old', status: 'out-of-date', indicators: ind(50) },
        { name: 'Never run', status: 'none', indicators: undefined },
      ],
      o,
    );
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toMatch(/^# /);
    expect(lines[1]).toBe('# Project: South, Africa');
    expect(lines[2]).toBe('# Exported: 2026-11-14');
    expect(lines[3]).toBe('scenario,indicator,year,value,out_of_date');
    expect(lines).toHaveLength(4 + 2 * 5 * 2);
    expect(lines[4]).toBe('"Base, ""ref""",new_infections,2025,100,false');
    expect(lines).toContain('"Base, ""ref""",incidence_15_49_per_1000,2025,,false');
    expect(lines).toContain('Old,aids_deaths,2026,100,true');
    expect(csv).not.toContain('Never run');
  });
  it('writes Impact vs the Reference Scenario', () => {
    const csv = impactToCsv(
      [
        { id: 'a', name: 'Ref', status: 'current', indicators: ind(100) },
        { id: 'b', name: 'Better', status: 'current', indicators: ind(90) },
        { id: 'c', name: 'None', status: 'none', indicators: undefined },
      ],
      'a',
      [
        { from: 2025, to: 2030 },
        { from: 2027, to: 2030 },
      ],
      o,
    );
    const lines = csv.trimEnd().split('\r\n');
    expect(lines).toHaveLength(4 + 1);
    expect(lines[3]).toContain('infections_averted');
    expect(lines[4]).toBe('Better,Ref,2025,2026,20,40,false');
  });
  it('builds safe file names', () => {
    expect(csvFileName('South Africa/2024', 'results', '2026-11-14')).toBe(
      'South_Africa_2024_results_2026-11-14.csv',
    );
  });
});
