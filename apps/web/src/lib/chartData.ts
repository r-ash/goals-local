import type { Indicators } from '@lf-local/domain';

export const CHART_START_YEAR = 2010;

export interface ChartPoint {
  year: number;
  [scenarioId: string]: number | null;
}

/** One row per year from 2010 to the final year; one column per Scenario id. */
export function chartData(
  series: Record<string, (number | null)[]>,
  firstYear: number,
  finalYear: number,
): ChartPoint[] {
  const rows: ChartPoint[] = [];
  for (let year = CHART_START_YEAR; year <= finalYear; year++) {
    const row: ChartPoint = { year };
    for (const [id, values] of Object.entries(series)) row[id] = values[year - firstYear] ?? null;
    rows.push(row);
  }
  return rows;
}

export function incidenceSeries(ind: Indicators): (number | null)[] {
  return ind.incidence15to49;
}
