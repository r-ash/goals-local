import { describe, expect, it } from 'vitest';
import {
  lastEdit,
  needsCollaboratorRecord,
  otherCollaboratorCount,
  projectPeople,
  recordCollaborator,
} from './collaborators';
import type { ProjectDoc } from './project';

const edit = (by: string, at: string) => ({ values: [1], editedBy: by, editedAt: at });

function doc(partial: Partial<ProjectDoc> = {}): ProjectDoc {
  return {
    schemaVersion: 1,
    name: 'P',
    baselineDocUrl: 'b',
    createdAt: '2026-01-01T00:00:00.000Z',
    baselineMetadata: {} as ProjectDoc['baselineMetadata'],
    scenarios: {},
    scenarioOrder: [],
    referenceScenarioId: '',
    ...partial,
  };
}

describe('recordCollaborator', () => {
  it('adds a device to a Project that has no collaborators map yet (older Projects)', () => {
    const d = doc();
    expect(needsCollaboratorRecord(d, 'dev-a', 'wombat')).toBe(true);
    recordCollaborator(d, 'dev-a', 'wombat', new Date('2026-02-01T00:00:00Z'));
    expect(d.collaborators).toEqual({
      'dev-a': { name: 'wombat', firstOpenedAt: '2026-02-01T00:00:00.000Z' },
    });
    expect(needsCollaboratorRecord(d, 'dev-a', 'wombat')).toBe(false);
  });

  it('keeps the first-opened time and only updates the name', () => {
    const d = doc({ collaborators: { 'dev-a': { name: 'wombat', firstOpenedAt: 't0' } } });
    expect(needsCollaboratorRecord(d, 'dev-a', 'Thandi')).toBe(true);
    recordCollaborator(d, 'dev-a', 'Thandi');
    expect(d.collaborators!['dev-a']).toEqual({ name: 'Thandi', firstOpenedAt: 't0' });
  });
});

describe('lastEdit', () => {
  const d = doc({
    scenarios: {
      s1: { name: 'A', createdAt: '', edits: { k1: edit('Thandi', '2026-03-01T10:00:00Z') } },
      s2: {
        name: 'B',
        createdAt: '',
        edits: {
          k1: edit('Sipho', '2026-03-02T10:00:00Z'),
          k2: edit('Thandi', '2026-02-01T10:00:00Z'),
        },
      },
    },
  });
  it('is the latest Edit across Scenarios', () => {
    expect(lastEdit(d)).toEqual({ by: 'Sipho', at: '2026-03-02T10:00:00Z' });
  });
  it('can be limited to one person', () => {
    expect(lastEdit(d, 'Thandi')?.at).toBe('2026-03-01T10:00:00Z');
    expect(lastEdit(d, 'Nobody')).toBeUndefined();
  });
});

describe('projectPeople', () => {
  const d = doc({
    collaborators: {
      me: { name: 'wombat', firstOpenedAt: 't0' },
      sipho: { name: 'Sipho', firstOpenedAt: 't1' },
      thandi: { name: 'Thandi', firstOpenedAt: 't2' },
    },
    scenarios: {
      s1: {
        name: 'A',
        createdAt: '',
        edits: { k1: edit('Sipho', '2026-03-02T10:00:00Z') },
      },
    },
  });

  it('lists you first, then people here now, then by latest Edit', () => {
    const people = projectPeople(d, 'me', 'wombat', new Map([['thandi', 'Thandi']]));
    expect(people.map((p) => [p.name, p.isYou, p.hereNow])).toEqual([
      ['wombat', true, true],
      ['Thandi', false, true],
      ['Sipho', false, false],
    ]);
    expect(people[2]!.lastEditAt).toBe('2026-03-02T10:00:00Z');
  });

  it('includes someone online whose record has not synced yet, and you before your own record', () => {
    const people = projectPeople(doc(), 'me', 'wombat', new Map([['new', 'Lindiwe']]));
    expect(people.map((p) => p.name)).toEqual(['wombat', 'Lindiwe']);
  });

  it('uses your current name, not the recorded one', () => {
    expect(projectPeople(d, 'me', 'Renamed')[0]!.name).toBe('Renamed');
  });
});

describe('otherCollaboratorCount', () => {
  it('counts the other devices', () => {
    expect(otherCollaboratorCount(doc(), 'me')).toBe(0);
    expect(
      otherCollaboratorCount(
        doc({
          collaborators: {
            me: { name: 'a', firstOpenedAt: '' },
            x: { name: 'b', firstOpenedAt: '' },
          },
        }),
        'me',
      ),
    ).toBe(1);
  });
});
