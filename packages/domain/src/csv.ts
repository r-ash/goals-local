import type { Indicators, IndicatorKey } from './indicators';
import type { ResultsStatus } from './results';
import { computeImpact, type ImpactPeriod } from './scenarios';

/** Indicator names as written to CSV (stable, machine-friendly). */
export const CSV_INDICATORS: { key: IndicatorKey; name: string }[] = [
  { key: 'newInfections', name: 'new_infections' },
  { key: 'incidence15to49', name: 'incidence_15_49_per_1000' },
  { key: 'prevalence15to49', name: 'prevalence_15_49_percent' },
  { key: 'numberOnArt', name: 'number_on_art' },
  { key: 'aidsDeaths', name: 'aids_deaths' },
];

/** Locale-independent number: up to 10 significant digits, no exponent for ordinary values; null -> empty. */
export function csvNumber(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  return String(Number(v.toPrecision(10)));
}

/** RFC 4180 escaping, plus a leading apostrophe on text a spreadsheet could read as a formula. */
export function csvField(s: string): string {
  let t = s;
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

const csvRow = (cells: string[]) => cells.map(csvField).join(',');

export interface CsvScenario {
  name: string;
  status: ResultsStatus;
  indicators: Indicators | undefined;
}

export interface CsvOptions {
  projectName: string;
  /** ISO date (YYYY-MM-DD). */
  exportDate: string;
  firstYear: number;
  finalYear: number;
}

function header(title: string, o: CsvOptions): string[] {
  return [
    `# ${title}`,
    `# Project: ${o.projectName.replace(/[\r\n]+/g, ' ')}`,
    `# Exported: ${o.exportDate}`,
  ];
}

/** Long-format Results for every Scenario that has Results: scenario,indicator,year,value,out_of_date. */
export function resultsToCsv(scenarios: CsvScenario[], o: CsvOptions): string {
  const lines = [...header('lf-local Results', o), 'scenario,indicator,year,value,out_of_date'];
  for (const s of scenarios) {
    if (!s.indicators) continue;
    const flag = s.status === 'out-of-date' ? 'true' : 'false';
    for (const { key, name } of CSV_INDICATORS) {
      const values = s.indicators[key];
      for (let y = o.firstYear; y <= o.finalYear; y++) {
        lines.push(csvRow([s.name, name, String(y), csvNumber(values[y - o.firstYear]), flag]));
      }
    }
  }
  return lines.join('\r\n') + '\r\n';
}

/**
 * Impact of every non-reference Scenario with Results vs the Reference Scenario:
 * scenario,reference,period_from,period_to,infections_averted,aids_deaths_averted,out_of_date.
 * Values are blank when the Reference Scenario has no Results or the period is not computable.
 */
export function impactToCsv(
  scenarios: (CsvScenario & { id: string })[],
  referenceId: string,
  periods: ImpactPeriod[],
  o: CsvOptions,
): string {
  const lines = [
    ...header('lf-local Impact (positive = averted vs Reference Scenario)', o),
    'scenario,reference,period_from,period_to,infections_averted,aids_deaths_averted,out_of_date',
  ];
  const ref = scenarios.find((s) => s.id === referenceId);
  if (ref) {
    for (const s of scenarios) {
      if (s.id === referenceId || !s.indicators) continue;
      const outOfDate = s.status === 'out-of-date' || ref.status === 'out-of-date';
      for (const p of periods) {
        if (p.from > o.finalYear) continue;
        const to = Math.min(p.to, o.finalYear);
        const imp = ref.indicators
          ? computeImpact(ref.indicators, s.indicators, p, o.firstYear, o.finalYear)
          : null;
        lines.push(
          csvRow([
            s.name,
            ref.name,
            String(p.from),
            String(to),
            csvNumber(imp?.infectionsAverted),
            csvNumber(imp?.deathsAverted),
            outOfDate ? 'true' : 'false',
          ]),
        );
      }
    }
  }
  return lines.join('\r\n') + '\r\n';
}

/** Filename like `Project_results_2026-11-14.csv`. */
export function csvFileName(projectName: string, kind: 'results' | 'impact', date: string): string {
  const safe = projectName.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'project';
  return `${safe}_${kind}_${date}.csv`;
}
