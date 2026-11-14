import 'fake-indexeddb/auto';
import type { Indicators } from '@lf-local/domain';
import { indexedDbResultsCache } from './resultsCache';

const ind: Indicators = {
  newInfections: [1],
  incidence15to49: [null],
  prevalence15to49: [2],
  numberOnArt: [3],
  aidsDeaths: [4],
};

describe('indexedDbResultsCache', () => {
  it('round-trips Results per Project and Scenario, and returns undefined when absent', async () => {
    const cache = indexedDbResultsCache();
    expect(await cache.get('p', 's')).toBeUndefined();
    await cache.put('p', 's', { inputHash: 'h', indicators: ind, computedAt: 't' });
    expect(await cache.get('p', 's')).toEqual({ inputHash: 'h', indicators: ind, computedAt: 't' });
    expect(await cache.get('p', 'other')).toBeUndefined();
  });
});
