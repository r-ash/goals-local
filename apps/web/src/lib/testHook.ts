import type { Repo } from '@automerge/automerge-repo';
import type { ProjectDoc } from '@lf-local/domain';
import { projectUrlFromParam } from './routes';
import { loadOrCreateDisplayName } from './displayName';
import { changeProject } from './projectChange';

/**
 * Test-only hook (dev server / e2e builds only) to add an Edit to a Scenario of the Project open
 * in the page, until the real editors exist. Writes a whole-series Edit like the editors will.
 */
export function installTestHook(repo: Repo): void {
  const hook = {
    async addEdit(scenarioIndex: number, key: string, values: number[]) {
      const id = location.hash.replace(/^#\/project\//, '');
      const handle = await repo.find<ProjectDoc>(projectUrlFromParam(id));
      const by = loadOrCreateDisplayName();
      changeProject(handle, by, (d) => {
        const sid = d.scenarioOrder[scenarioIndex];
        if (!sid) throw new Error('no such Scenario');
        d.scenarios[sid]!.edits[key] = {
          values,
          editedBy: by,
          editedAt: new Date().toISOString(),
        };
      });
      await repo.flush([handle.documentId]); // persisted before the test reloads
    },
  };
  (window as unknown as { __lfTest: typeof hook }).__lfTest = hook;
}
