import { describe, expect, it } from 'vitest';
import {
  addScenario,
  computeImpact,
  defaultImpactPeriods,
  deleteScenario,
  duplicateScenario,
  effectiveReferenceId,
  renameScenario,
  setReferenceScenario,
} from './scenarios';
import { newProjectDoc, type ProjectDoc } from './project';
import type { Indicators } from './indicators';

const meta = {} as ProjectDoc['baselineMetadata'];
function project(): { doc: ProjectDoc; first: string } {
  const doc = newProjectDoc({
    name: 'p',
    baselineDocUrl: 'u',
    baselineMetadata: meta,
    newId: () => 's0',
  });
  return { doc, first: 's0' };
}
let n = 0;
const nid = () => `n${++n}`;

describe('Scenario management', () => {
  it('adds a Scenario without Edits', () => {
    const { doc } = project();
    const id = addScenario(doc, 'New', new Date(), nid);
    expect(doc.scenarioOrder).toEqual(['s0', id]);
    expect(doc.scenarios[id]!.edits).toEqual({});
  });
  it('duplicates with independent copies of the Edits, placed after the source', () => {
    const { doc } = project();
    doc.scenarios['s0']!.edits['art_cov|male'] = { values: [0.5], editedBy: 'x', editedAt: 't' };
    addScenario(doc, 'Other', new Date(), nid);
    const id = duplicateScenario(doc, 's0', new Date(), nid);
    expect(doc.scenarioOrder[1]).toBe(id);
    expect(doc.scenarios[id]!.edits['art_cov|male']!.values).toEqual([0.5]);
    doc.scenarios[id]!.edits['art_cov|male']!.values[0] = 0.9;
    expect(doc.scenarios['s0']!.edits['art_cov|male']!.values).toEqual([0.5]);
  });
  it('renames, rejecting blank names', () => {
    const { doc } = project();
    renameScenario(doc, 's0', '  Better  ');
    expect(doc.scenarios['s0']!.name).toBe('Better');
    expect(() => renameScenario(doc, 's0', ' ')).toThrow();
  });
  it('refuses to delete the last Scenario', () => {
    const { doc } = project();
    expect(() => deleteScenario(doc, 's0')).toThrow(/last/);
  });
  it('deleting the Reference Scenario reassigns it to the first remaining Scenario', () => {
    const { doc } = project();
    const b = addScenario(doc, 'B', new Date(), nid);
    addScenario(doc, 'C', new Date(), nid);
    expect(doc.referenceScenarioId).toBe('s0');
    deleteScenario(doc, 's0');
    expect(doc.referenceScenarioId).toBe(b);
    expect(doc.scenarioOrder[0]).toBe(b);
  });
  it('deleting a non-reference Scenario keeps the reference', () => {
    const { doc } = project();
    const b = addScenario(doc, 'B', new Date(), nid);
    setReferenceScenario(doc, b);
    const c = addScenario(doc, 'C', new Date(), nid);
    deleteScenario(doc, c);
    expect(doc.referenceScenarioId).toBe(b);
  });
  it('effectiveReferenceId falls back to the first Scenario when dangling', () => {
    const { doc } = project();
    const b = addScenario(doc, 'B', new Date(), nid);
    doc.referenceScenarioId = 'gone';
    expect(effectiveReferenceId(doc)).toBe('s0');
    delete doc.scenarios['s0'];
    doc.scenarioOrder = [b];
    expect(effectiveReferenceId(doc)).toBe(b);
  });
});

const ind = (inf: number[], deaths: number[]): Indicators => ({
  newInfections: inf,
  aidsDeaths: deaths,
  incidence15to49: inf,
  prevalence15to49: inf,
  numberOnArt: inf,
});

describe('computeImpact', () => {
  // years 2024..2031 (first 2024, final 2031)
  const first = 2024;
  const final = 2031;
  const ref = ind([10, 10, 10, 10, 10, 10, 10, 10], [5, 5, 5, 5, 5, 5, 5, 5]);
  const better = ind([10, 10, 9, 8, 7, 6, 5, 5], [5, 5, 5, 4, 4, 4, 4, 4]);
  it('sums reference minus scenario over the period', () => {
    // 2026..2030 are indices 2..6: infections 1+2+3+4+5 = 15; deaths 0+1+1+1+1 = 4
    expect(computeImpact(ref, better, { from: 2026, to: 2030 }, first, final)).toEqual({
      infectionsAverted: 15,
      deathsAverted: 4,
    });
  });
  it('clips the period to the final year', () => {
    // 2026..2031 = indices 2..7: infections 15+5 = 20
    const i = computeImpact(ref, better, { from: 2026, to: 2050 }, first, final);
    expect(i?.infectionsAverted).toBe(20);
  });
  it('is negative when the Scenario is worse', () => {
    const i = computeImpact(better, ref, { from: 2026, to: 2030 }, first, final);
    expect(i).toEqual({ infectionsAverted: -15, deathsAverted: -4 });
  });
  it('is zero against itself', () => {
    expect(computeImpact(ref, ref, { from: 2026, to: 2030 }, first, final)).toEqual({
      infectionsAverted: 0,
      deathsAverted: 0,
    });
  });
  it('is null for an empty period or missing values', () => {
    expect(computeImpact(ref, better, { from: 2040, to: 2050 }, first, final)).toBeNull();
    const gap = ind(
      [10, 10, null as unknown as number, 10, 10, 10, 10, 10],
      ref.aidsDeaths as number[],
    );
    expect(computeImpact(ref, gap, { from: 2026, to: 2030 }, first, final)).toBeNull();
  });
  it('default periods are 2026-2030 and 2026-final, clipped', () => {
    expect(defaultImpactPeriods(2050)).toEqual([
      { from: 2026, to: 2030 },
      { from: 2026, to: 2050 },
    ]);
    expect(defaultImpactPeriods(2028)).toEqual([{ from: 2026, to: 2028 }]);
  });
});
