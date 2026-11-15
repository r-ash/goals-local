import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as A from '@automerge/automerge';
import { Repo } from '@automerge/automerge-repo';
import {
  addScenario,
  deleteScenario,
  duplicateScenario,
  newProjectDoc,
  parseChangeMessage,
  renameScenario,
  revertEdit,
  setEdit,
  setReferenceScenario,
  type BaselineMetadata,
  type ProjectDoc,
} from '@lf-local/domain';
import { changeProject, createProjectDoc } from './projectChange';
import { resolveConflict } from './conflicts';
import { createProject } from './projects';

const meta: BaselineMetadata = {
  country: 'X',
  projectionName: 'X',
  firstYear: 2020,
  finalYear: 2024,
  goalsBaseYear: 2021,
  sourceFilename: 'x.PJNZ',
  importedAt: '2026-01-01T00:00:00Z',
  importerVersions: {},
};

const smallBaseline = new Uint8Array(
  readFileSync(resolve(__dirname, '../../../../packages/domain/test-data/small.baseline.gz')),
);

function authors(doc: ProjectDoc) {
  return A.getAllChanges(doc as A.Doc<ProjectDoc>).map((c) => {
    const decoded = A.decodeChange(c);
    return parseChangeMessage(decoded.message);
  });
}

describe('changeProject', () => {
  it('stamps every kind of Project change with the current display name', async () => {
    const repo = new Repo();
    const by = 'wandering_wombat';
    const handle = createProjectDoc(
      repo,
      by,
      newProjectDoc({ name: 'P', baselineDocUrl: 'x', baselineMetadata: meta }),
    );
    expect(authors(handle.doc() as ProjectDoc).map((m) => m?.action)).toEqual(['create-project']);
    const act = (fn: (d: ProjectDoc) => void, action?: string) => {
      const before = A.getAllChanges(handle.doc() as A.Doc<ProjectDoc>).length;
      changeProject(handle, by, fn, action);
      const after = authors(handle.doc() as ProjectDoc);
      expect(after.length).toBeGreaterThan(before);
      for (const m of after.slice(before)) expect(m?.by).toBe(by);
    };
    const sid = (handle.doc() as ProjectDoc).scenarioOrder[0]!;
    act((d) => void addScenario(d, 'Second'));
    act((d) => renameScenario(d, sid, 'Renamed'));
    act((d) => void duplicateScenario(d, sid), 'duplicate-scenario');
    const second = (handle.doc() as ProjectDoc).scenarioOrder[1]!;
    act((d) => setReferenceScenario(d, second));
    act((d) => setEdit(d.scenarios[sid]!, 'k', [0.1], by));
    act((d) => revertEdit(d.scenarios[sid]!, 'k'), 'revert-edit');
    act(
      (d) =>
        resolveConflict(d.scenarios[sid]!, 'k', { values: [0.2], editedBy: by, editedAt: 'now' }),
      'resolve-conflict',
    );
    act((d) => deleteScenario(d, second), 'delete-scenario');
    const all = authors(handle.doc() as ProjectDoc);
    expect(all.every((m) => m?.by === by)).toBe(true);
    expect(all.at(-1)?.action).toBe('delete-scenario');
  });

  it('also works through a useDocument-style change function', () => {
    const calls: unknown[] = [];
    const fn = (_f: unknown, o?: { message?: string }) => calls.push(o?.message);
    changeProject(fn, 'curious_kudu', () => {}, 'x');
    expect(parseChangeMessage(calls[0] as string)).toEqual({
      v: 1,
      by: 'curious_kudu',
      action: 'x',
    });
  });
});

describe('createProject', () => {
  it('records who created the Project on every change of the Project doc', async () => {
    const repo = new Repo();
    const url = createProject(repo, smallBaseline, 'curious_kudu');
    const doc = (await repo.find<ProjectDoc>(url)).doc() as ProjectDoc;
    const ms = authors(doc);
    expect(ms.length).toBeGreaterThan(0);
    expect(ms.every((m) => m?.by === 'curious_kudu')).toBe(true);
    expect(ms[0]?.action).toBe('create-project');
  });
});

describe('Project doc writes', () => {
  it('only go through changeProject (no direct change( calls in app source)', () => {
    const root = resolve(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
          if (name === 'projectChange.ts') continue;
          readFileSync(p, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              if (/(^|[^\w])(handle\.change|changeDoc|A\.change)\(|\.change\(/.test(line))
                offenders.push(`${p}:${i + 1}: ${line.trim()}`);
            });
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
