import type { IndicatorKey } from '@lf-local/domain';

export interface IndicatorDef {
  key: IndicatorKey;
  testId: string;
  title: string;
  /** Maximum fraction digits for tick/tooltip numbers. */
  digits: number;
}

export const INDICATOR_DEFS: IndicatorDef[] = [
  { key: 'newInfections', testId: 'new-infections-chart', title: 'New infections', digits: 0 },
  {
    key: 'incidence15to49',
    testId: 'incidence-chart',
    title: 'Incidence 15–49 (per 1,000)',
    digits: 2,
  },
  {
    key: 'prevalence15to49',
    testId: 'prevalence-chart',
    title: 'Prevalence 15–49 (%)',
    digits: 1,
  },
  { key: 'numberOnArt', testId: 'art-chart', title: 'Number on ART', digits: 0 },
  { key: 'aidsDeaths', testId: 'aids-deaths-chart', title: 'AIDS deaths', digits: 0 },
];

export function formatNumber(v: unknown, digits: number): string {
  return typeof v === 'number'
    ? v.toLocaleString('en-US', { maximumFractionDigits: digits })
    : String(v ?? '');
}
