import * as A from '@automerge/automerge';
import {
  newProjectDoc,
  revertEdit,
  setEdit,
  type BaselineMetadata,
  type ProjectDoc,
} from '@lf-local/domain';
import { projectConflicts, resolveConflict, scenarioConflicts } from './conflicts';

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
const SID = 's1';
const K1 = 'prep_cov|female|hrh';
const K2 = 'prep_cov|male|hrh';

function base(): A.Doc<ProjectDoc> {
  return A.from(
    newProjectDoc({
      name: 'P',
      baselineDocUrl: 'automerge:x',
      baselineMetadata: meta,
      newId: () => SID,
    }) as unknown as Record<string, unknown>,
  ) as unknown as A.Doc<ProjectDoc>;
}
const edit = (d: A.Doc<ProjectDoc>, key: string, v: number, by: string, at: string) =>
  A.change(d, (x) => setEdit(x.scenarios[SID]!, key, [v, v, v, v, v], by, new Date(at)));

describe('Conflicts between concurrent Edits', () => {
  it('detects both versions when the same Input series is edited concurrently', () => {
    const a0 = base();
    let a = A.clone(a0);
    let b = A.clone(a0);
    a = edit(a, K1, 0.2, 'Thandi', '2026-02-01T10:00:00Z');
    b = edit(b, K1, 0.6, 'Sipho', '2026-02-01T11:00:00Z');
    const merged = A.merge(A.clone(a), b);
    const other = A.merge(A.clone(b), a);

    const cs = projectConflicts(merged);
    expect(cs).toHaveLength(1);
    expect(cs[0]!.seriesKey).toBe(K1);
    const versions = [cs[0]!.kept, ...cs[0]!.others].map((e) => e.editedBy).sort();
    expect(versions).toEqual(['Sipho', 'Thandi']);
    // Both replicas keep the same version.
    expect(projectConflicts(other)[0]!.kept).toEqual(cs[0]!.kept);
    expect(cs[0]!.others).toHaveLength(1);
    expect(cs[0]!.others[0]!.values).not.toEqual(cs[0]!.kept.values);
  });

  it('is silent for Edits to different series', () => {
    let a = base();
    let b = A.clone(a);
    a = edit(a, K1, 0.2, 'Thandi', '2026-02-01T10:00:00Z');
    b = edit(b, K2, 0.6, 'Sipho', '2026-02-01T11:00:00Z');
    const merged = A.merge(a, b);
    expect(Object.keys(merged.scenarios[SID]!.edits).sort()).toEqual([K1, K2]);
    expect(projectConflicts(merged)).toEqual([]);
  });

  it('is not a Conflict when both make the same values', () => {
    let a = base();
    let b = A.clone(a);
    a = edit(a, K1, 0.5, 'Thandi', '2026-02-01T10:00:00Z');
    b = edit(b, K1, 0.5, 'Sipho', '2026-02-01T11:00:00Z');
    expect(projectConflicts(A.merge(a, b))).toEqual([]);
  });

  it('adopting the other version, or keeping the current one, clears the Conflict', () => {
    let a = base();
    let b = A.clone(a);
    a = edit(a, K1, 0.2, 'Thandi', '2026-02-01T10:00:00Z');
    b = edit(b, K1, 0.6, 'Sipho', '2026-02-01T11:00:00Z');
    const merged = A.merge(a, b);
    const c = projectConflicts(merged)[0]!;

    const adopted = A.change(A.clone(merged), (d) =>
      resolveConflict(d.scenarios[SID]!, K1, c.others[0]!),
    );
    expect(scenarioConflicts(adopted, SID)).toEqual([]);
    expect(adopted.scenarios[SID]!.edits[K1]!.values).toEqual(c.others[0]!.values);

    const kept = A.change(A.clone(merged), (d) => resolveConflict(d.scenarios[SID]!, K1, c.kept));
    expect(scenarioConflicts(kept, SID)).toEqual([]);
    expect(kept.scenarios[SID]!.edits[K1]!.values).toEqual(c.kept.values);

    // The resolution syncs: a replica that merges it sees no Conflict either.
    expect(projectConflicts(A.merge(A.clone(b), adopted))).toEqual([]);
  });

  it('Revert to Baseline concurrent with an Edit: the Edit survives and there is no Conflict', () => {
    let a = edit(base(), K1, 0.3, 'Thandi', '2026-02-01T09:00:00Z');
    let b = A.clone(a);
    a = A.change(a, (d) => revertEdit(d.scenarios[SID]!, K1));
    b = edit(b, K1, 0.7, 'Sipho', '2026-02-01T11:00:00Z');
    for (const merged of [A.merge(A.clone(a), b), A.merge(A.clone(b), a)]) {
      expect(merged.scenarios[SID]!.edits[K1]!.editedBy).toBe('Sipho');
      expect(projectConflicts(merged)).toEqual([]);
    }
  });
});
