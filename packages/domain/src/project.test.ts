import { describe, expect, it } from 'vitest';
import type { Baseline, BaselineMetadata } from './baseline';
import {
  applyScenario,
  defaultProjectName,
  newProjectDoc,
  renameProject,
  uniqueProjectName,
  FIRST_SCENARIO_NAME,
} from './project';

const meta: BaselineMetadata = {
  country: 'South Africa',
  projectionName: 'SA 2025',
  firstYear: 1970,
  finalYear: 2050,
  goalsBaseYear: 2024,
  sourceFilename: 'SouthAfrica.PJNZ',
  importedAt: '2026-01-01T00:00:00Z',
  importerVersions: {},
};

describe('newProjectDoc', () => {
  it('creates one Scenario without Edits, which is the Reference Scenario', () => {
    const doc = newProjectDoc({
      name: 'P',
      baselineDocUrl: 'automerge:abc',
      baselineMetadata: meta,
      newId: () => 's1',
      now: new Date('2026-02-03T04:05:06Z'),
    });
    expect(doc.scenarioOrder).toEqual(['s1']);
    expect(doc.referenceScenarioId).toBe('s1');
    expect(doc.scenarios['s1']).toEqual({
      name: FIRST_SCENARIO_NAME,
      createdAt: '2026-02-03T04:05:06.000Z',
      edits: {},
    });
    expect(doc.baselineDocUrl).toBe('automerge:abc');
    expect(doc.schemaVersion).toBe(1);
  });
  it('names a Scenario "Baseline scenario", never just "Baseline"', () => {
    expect(FIRST_SCENARIO_NAME).not.toBe('Baseline');
  });
});

describe('defaultProjectName', () => {
  it('prefers projection name, then country, then filename', () => {
    expect(defaultProjectName(meta)).toBe('SA 2025');
    expect(defaultProjectName({ ...meta, projectionName: ' ' })).toBe('South Africa');
    expect(defaultProjectName({ ...meta, projectionName: '', country: '' })).toBe(
      'SouthAfrica.PJNZ',
    );
  });
});

describe('uniqueProjectName', () => {
  it('keeps a free name and numbers a taken one', () => {
    expect(uniqueProjectName('SA', ['Kenya'])).toBe('SA');
    expect(uniqueProjectName('SA', ['SA'])).toBe('SA (2)');
    expect(uniqueProjectName('SA', ['SA', 'SA (2)'])).toBe('SA (3)');
  });
});

describe('renameProject', () => {
  it('trims the new name and refuses a blank one', () => {
    const doc = newProjectDoc({ name: 'P', baselineDocUrl: 'u', baselineMetadata: meta });
    renameProject(doc, '  Kenya 2026 ');
    expect(doc.name).toBe('Kenya 2026');
    expect(() => renameProject(doc, '  ')).toThrow();
  });
});

describe('applyScenario', () => {
  it('returns the Baseline parameters for a Scenario without Edits, without mutating them', () => {
    const baseline: Baseline = {
      metadata: meta,
      params: { x: { kind: 'scalar', dtype: 'int32', value: 3 } },
    };
    const params = applyScenario(baseline, { edits: {} });
    expect(params).toEqual(baseline.params);
    params['y'] = { kind: 'scalar', dtype: 'int32', value: 1 };
    expect(baseline.params['y']).toBeUndefined();
  });
});
