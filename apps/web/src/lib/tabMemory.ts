/** Remembers the last-used tab on this device (localStorage; falls back silently if unavailable). */
const KEY = 'lf-local:tabs';

export const MAIN_TABS = ['inputs', 'results'] as const;
export type MainTab = (typeof MAIN_TABS)[number];
export const INPUT_TABS = ['prep-coverage', 'prep-mix', 'art-coverage'] as const;
export type InputTab = (typeof INPUT_TABS)[number];

export interface TabMemory {
  main: MainTab;
  input: InputTab;
}

export function loadTabs(): TabMemory {
  const fallback: TabMemory = { main: 'inputs', input: 'prep-coverage' };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<TabMemory>;
    return {
      main: MAIN_TABS.includes(raw.main as MainTab) ? (raw.main as MainTab) : fallback.main,
      input: INPUT_TABS.includes(raw.input as InputTab) ? (raw.input as InputTab) : fallback.input,
    };
  } catch {
    return fallback;
  }
}

export function saveTabs(tabs: TabMemory): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(tabs));
  } catch {
    /* remembered for this session only */
  }
}

/** Which Inputs sub-tab holds an Input series (keys look like `prep_cov|male|...`). */
export function inputTabForSeries(seriesKey: string): InputTab {
  if (seriesKey.startsWith('prep_mix')) return 'prep-mix';
  if (seriesKey.startsWith('art_cov')) return 'art-coverage';
  return 'prep-coverage';
}
