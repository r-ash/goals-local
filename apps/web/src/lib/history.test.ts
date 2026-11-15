import * as A from '@automerge/automerge';
import {
  addScenario,
  deleteScenario,
  duplicateScenario,
  encodeChangeMessage,
  newProjectDoc,
  renameScenario,
  revertEdit,
  setEdit,
  setReferenceScenario,
  type BaselineMetadata,
  type ProjectDoc,
} from '@lf-local/domain';
import { resolveConflict } from './conflicts';
import { collapseEntries, deriveHistory } from './history';

const meta: BaselineMetadata = {
  country: 'X',
  projectionName: 'X',
  firstYear: 2020,
  finalYear: 2030,
  goalsBaseYear: 2022,
  sourceFilename: 'x.PJNZ',
  importedAt: '2026-01-01T00:00:00Z',
  importerVersions: {},
};
const KEY = 'prep_cov|female|hrh';
const T0 = 1_800_000_000; // seconds
const baselineSeries = Array.from({ length: 11 }, () => 0.12);

interface Ctx {
  doc: A.Doc<ProjectDoc>;
  t: number;
}
function create(by = 'wandering_wombat'): Ctx {
  const doc = A.change(
    A.init<ProjectDoc>(),
    { message: encodeChangeMessage(by, 'create-project'), time: T0 },
    (d) => {
      Object.assign(
        d,
        newProjectDoc({ name: 'Proj', baselineDocUrl: 'u', baselineMetadata: meta }),
      );
    },
  );
  return { doc, t: T0 };
}
function step(
  ctx: Ctx,
  by: string | null,
  fn: (d: ProjectDoc) => void,
  opts: { action?: string; dt?: number } = {},
): void {
  ctx.t += opts.dt ?? 10;
  ctx.doc = A.change(
    ctx.doc,
    { message: by ? encodeChangeMessage(by, opts.action) : undefined, time: ctx.t },
    fn,
  );
}
const firstId = (d: ProjectDoc) => d.scenarioOrder[0]!;
const reader = (k: string) => (k === KEY ? baselineSeries : undefined);
const withValue = (v: number, year = 2030) =>
  baselineSeries.map((b, i) => (2020 + i >= year ? v : b));

describe('deriveHistory entry kinds', () => {
  it('project-created', () => {
    const h = deriveHistory(create().doc);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ kind: 'project-created', author: 'wandering_wombat' });
  });

  it('edit-set with series label and the largest-change summary', () => {
    const c = create();
    step(c, 'curious_kudu', (d) =>
      setEdit(d.scenarios[firstId(d)]!, KEY, withValue(0.4), 'curious_kudu'),
    );
    const [e] = deriveHistory(c.doc, reader);
    expect(e).toMatchObject({
      kind: 'edit-set',
      author: 'curious_kudu',
      scenarioName: 'Baseline scenario',
      seriesKey: KEY,
      seriesLabel: 'PrEP coverage · Female · High-risk heterosexual',
      summary: '2030: 12% → 40%',
      time: (T0 + 10) * 1000,
    });
    expect(e!.before).toEqual(baselineSeries);
    expect(e!.after).toEqual(withValue(0.4));
  });

  it('edit-set picks the year with the largest absolute change', () => {
    const c = create();
    const after = baselineSeries.map((b, i) => (i === 7 ? 0.5 : i === 9 ? 0.2 : b));
    step(c, 'a', (d) => setEdit(d.scenarios[firstId(d)]!, KEY, after, 'a'));
    expect(deriveHistory(c.doc, reader)[0]!.summary).toBe('2027: 12% → 50%');
  });

  it('a second Edit uses the earlier Edit as its before', () => {
    const c = create();
    step(c, 'a', (d) => setEdit(d.scenarios[firstId(d)]!, KEY, withValue(0.4), 'a'), { dt: 1000 });
    step(c, 'a', (d) => setEdit(d.scenarios[firstId(d)]!, KEY, withValue(0.5), 'a'), { dt: 1000 });
    const h = deriveHistory(c.doc, reader);
    expect(h[0]!.summary).toBe('2030: 40% → 50%');
  });

  it('edit-revert', () => {
    const c = create();
    step(c, 'a', (d) => setEdit(d.scenarios[firstId(d)]!, KEY, withValue(0.4), 'a'));
    step(c, 'a', (d) => revertEdit(d.scenarios[firstId(d)]!, KEY), {
      action: 'revert-edit',
      dt: 1000,
    });
    const [e] = deriveHistory(c.doc, reader);
    expect(e).toMatchObject({ kind: 'edit-revert', seriesKey: KEY });
    expect(e!.before).toEqual(withValue(0.4));
    expect(e!.after).toEqual(baselineSeries);
  });

  it('conflict-resolved (via the action hint)', () => {
    const c = create();
    step(c, 'a', (d) => setEdit(d.scenarios[firstId(d)]!, KEY, withValue(0.4), 'a'));
    step(
      c,
      'b',
      (d) => {
        const sc = d.scenarios[firstId(d)]!;
        resolveConflict(sc, KEY, {
          values: withValue(0.6),
          editedBy: 'z',
          editedAt: '2026-01-01T00:00:00Z',
        });
      },
      { action: 'resolve-conflict', dt: 1000 },
    );
    expect(deriveHistory(c.doc, reader)[0]).toMatchObject({
      kind: 'conflict-resolved',
      author: 'b',
    });
  });

  it('scenario added, duplicated, renamed, deleted; reference changed; project renamed', () => {
    const c = create();
    let added = '';
    step(c, 'a', (d) => {
      added = addScenario(d, 'Scale-up');
    });
    step(c, 'a', (d) => duplicateScenario(d, added), { action: 'duplicate-scenario' });
    step(c, 'a', (d) => renameScenario(d, added, 'Big scale-up'));
    step(c, 'a', (d) => setReferenceScenario(d, added));
    step(c, 'a', (d) => {
      d.name = 'Renamed';
    });
    step(c, 'a', (d) => {
      deleteScenario(d, added);
    });
    const kinds = deriveHistory(c.doc)
      .map((e) => e.kind)
      .reverse();
    expect(kinds).toEqual([
      'project-created',
      'scenario-added',
      'scenario-duplicated',
      'scenario-renamed',
      'reference-changed',
      'project-renamed',
      'scenario-deleted',
    ]);
    const h = deriveHistory(c.doc);
    expect(h[0]).toMatchObject({ kind: 'scenario-deleted', scenarioName: 'Big scale-up' });
    expect(h[1]).toMatchObject({ kind: 'project-renamed', from: 'Proj', to: 'Renamed' });
    expect(h[2]).toMatchObject({ kind: 'reference-changed', scenarioName: 'Big scale-up' });
    expect(h[3]).toMatchObject({ kind: 'scenario-renamed', from: 'Scale-up', to: 'Big scale-up' });
  });

  it('one change touching several things yields several entries', () => {
    const c = create();
    step(c, 'a', (d) => {
      const id = addScenario(d, 'S');
      setEdit(d.scenarios[id]!, KEY, withValue(0.3), 'a');
      d.name = 'Both';
    });
    const kinds = deriveHistory(c.doc).map((e) => e.kind);
    expect(kinds).toContain('project-renamed');
    expect(kinds).toContain('scenario-added');
    expect(kinds.filter((k) => k !== 'project-created')).toHaveLength(2);
  });
});

describe('collapsing', () => {
  const dragTo = (c: Ctx, by: string, v: number, dt = 5) =>
    step(c, by, (d) => setEdit(d.scenarios[firstId(d)]!, KEY, withValue(v), by), { dt });

  it('20 quick changes by one author make one entry with first before / last after', () => {
    const c = create();
    for (let i = 1; i <= 20; i++) dragTo(c, 'a', 0.12 + i * 0.01);
    const h = deriveHistory(c.doc, reader).filter((e) => e.kind === 'edit-set');
    expect(h).toHaveLength(1);
    expect(h[0]!.count).toBe(20);
    expect(h[0]!.before).toEqual(baselineSeries);
    expect(h[0]!.after).toEqual(withValue(0.12 + 20 * 0.01));
    expect(h[0]!.summary).toBe('2030: 12% → 32%');
    expect(h[0]!.time).toBe((T0 + 100) * 1000);
  });

  it('a change by a second author in between splits it', () => {
    const c = create();
    dragTo(c, 'a', 0.2);
    dragTo(c, 'b', 0.3);
    dragTo(c, 'a', 0.4);
    expect(deriveHistory(c.doc, reader).filter((e) => e.kind === 'edit-set')).toHaveLength(3);
  });

  it('a gap over 5 minutes splits it', () => {
    const c = create();
    dragTo(c, 'a', 0.2);
    dragTo(c, 'a', 0.3, 4 * 60);
    expect(deriveHistory(c.doc, reader).filter((e) => e.kind === 'edit-set')).toHaveLength(1);
    dragTo(c, 'a', 0.4, 6 * 60);
    expect(deriveHistory(c.doc, reader).filter((e) => e.kind === 'edit-set')).toHaveLength(2);
  });

  it('a different series splits it', () => {
    const c = create();
    dragTo(c, 'a', 0.2);
    step(c, 'a', (d) =>
      setEdit(d.scenarios[firstId(d)]!, 'prep_cov|male|hrh', withValue(0.3), 'a'),
    );
    expect(deriveHistory(c.doc).filter((e) => e.kind === 'edit-set')).toHaveLength(2);
  });

  it('collapseEntries leaves non-edit entries alone', () => {
    const c = create();
    step(c, 'a', (d) => {
      d.name = 'x';
    });
    step(c, 'a', (d) => {
      d.name = 'y';
    });
    expect(deriveHistory(c.doc).filter((e) => e.kind === 'project-renamed')).toHaveLength(2);
    expect(collapseEntries([], c.doc)).toEqual([]);
  });
});

describe('concurrency and legacy', () => {
  it('merging two diverged copies lists entries from both authors, ordered by time', () => {
    const c = create();
    let a = c.doc;
    let b = A.clone(c.doc);
    a = A.change(a, { message: encodeChangeMessage('alice'), time: T0 + 100 }, (d) =>
      setEdit(d.scenarios[firstId(d)]!, KEY, withValue(0.3), 'alice'),
    );
    b = A.change(b, { message: encodeChangeMessage('bob'), time: T0 + 50 }, (d) => {
      addScenario(d, 'Bob scenario');
    });
    const merged = A.merge(a, b);
    const h = deriveHistory(merged, reader);
    expect(h.map((e) => e.author)).toEqual(['alice', 'bob', 'wandering_wombat']);
    // Same result regardless of merge direction.
    const h2 = deriveHistory(A.merge(b, a), reader);
    expect(h2.map((e) => e.id)).toEqual(h.map((e) => e.id));
  });

  it('legacy changes without a message are Unknown, or the Edit editedBy', () => {
    const c = create();
    step(c, null, (d) => setEdit(d.scenarios[firstId(d)]!, KEY, withValue(0.3), 'old_editor'));
    step(c, null, (d) => {
      addScenario(d, 'Legacy');
    });
    const h = deriveHistory(c.doc);
    expect(h[0]).toMatchObject({ kind: 'scenario-added', author: 'Unknown' });
    expect(h[1]).toMatchObject({ kind: 'edit-set', author: 'old_editor' });
  });

  it('is memoised by heads', () => {
    const c = create();
    expect(deriveHistory(c.doc)).toBe(deriveHistory(c.doc));
    step(c, 'a', (d) => {
      d.name = 'n';
    });
    expect(deriveHistory(c.doc)).toHaveLength(2);
  });
});

describe('performance', () => {
  it('derives a 500-change Project quickly', () => {
    const c = create();
    for (let i = 0; i < 499; i++) {
      step(
        c,
        i % 2 ? 'a' : 'b',
        (d) => setEdit(d.scenarios[firstId(d)]!, KEY, withValue((i % 90) / 100 + 0.01), 'x'),
        { dt: 400 },
      );
    }
    expect(A.getAllChanges(c.doc)).toHaveLength(500);
    const t0 = performance.now();
    const h = deriveHistory(c.doc, reader);
    const ms = performance.now() - t0;
    console.info(`deriveHistory 500 changes: ${ms.toFixed(0)} ms, ${h.length} entries`);
    expect(h.length).toBeGreaterThan(100);
    expect(ms).toBeLessThan(1000);
  });
});
