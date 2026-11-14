import { Repo, type AutomergeUrl } from '@automerge/automerge-repo';
import {
  newProjectDoc,
  type BaselineDoc,
  type BaselineMetadata,
  type ProjectDoc,
} from '@lf-local/domain';
import {
  decodeProjectFile,
  encodeProjectFile,
  exportProjectFile,
  importProjectFile,
  projectFileName,
} from './projectFile';
import { projectConflicts } from './conflicts';
import { UserFacingError } from './projects';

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

function makeProject(repo: Repo): AutomergeUrl {
  const b = repo.create<BaselineDoc>({ schemaVersion: 1, bytes: new Uint8Array([1, 2, 3]) });
  const p = repo.create<ProjectDoc>(
    newProjectDoc({ name: 'My Project', baselineDocUrl: b.url, baselineMetadata: meta }),
  );
  return p.url;
}

async function edit(repo: Repo, url: AutomergeUrl, key: string, who: string, scenario = 0) {
  const h = await repo.find<ProjectDoc>(url);
  h.change((d) => {
    const sid = d.scenarioOrder[scenario]!;
    d.scenarios[sid]!.edits[key] = {
      values: [who === 'B' ? 0.9 : 0.5, 0.6],
      editedBy: who,
      editedAt: 'now',
    };
  });
}

async function editsOf(repo: Repo, url: AutomergeUrl) {
  const d = (await repo.find<ProjectDoc>(url)).doc();
  return d.scenarios[d.scenarioOrder[0]!]!.edits;
}

describe('Project file', () => {
  it('export then import into an empty repo reproduces the Project and Baseline', async () => {
    const a = new Repo();
    const url = makeProject(a);
    await edit(a, url, 'art_cov|male', 'A');
    const bytes = await exportProjectFile(a, url);

    const b = new Repo();
    const got = await importProjectFile(b, bytes);
    expect(got).toBe(url);
    const docA = (await a.find<ProjectDoc>(url)).doc();
    const docB = (await b.find<ProjectDoc>(url)).doc();
    expect(JSON.parse(JSON.stringify(docB))).toEqual(JSON.parse(JSON.stringify(docA)));
    const baseB = (await b.find<BaselineDoc>(docB.baselineDocUrl as AutomergeUrl)).doc();
    expect(Array.from(baseB.bytes)).toEqual([1, 2, 3]);
  });

  it('importing into a diverged copy merges both sides Edits', async () => {
    const a = new Repo();
    const url = makeProject(a);
    const b = new Repo();
    await importProjectFile(b, await exportProjectFile(a, url));
    await edit(a, url, 'art_cov|male', 'A');
    await edit(b, url, 'art_cov|female', 'B');
    // B -> A
    await importProjectFile(a, await exportProjectFile(b, url));
    const merged = await editsOf(a, url);
    expect(Object.keys(merged).sort()).toEqual(['art_cov|female', 'art_cov|male']);
    // A -> B converges to the same doc
    await importProjectFile(b, await exportProjectFile(a, url));
    expect(Object.keys(await editsOf(b, url)).sort()).toEqual(['art_cov|female', 'art_cov|male']);
  });

  it('same-series Edits from a file merge into a Conflict (both versions retained)', async () => {
    const a = new Repo();
    const url = makeProject(a);
    const b = new Repo();
    await importProjectFile(b, await exportProjectFile(a, url));
    await edit(a, url, 'art_cov|male', 'A');
    await edit(b, url, 'art_cov|male', 'B');
    await importProjectFile(a, await exportProjectFile(b, url));
    const doc = (await a.find<ProjectDoc>(url)).doc();
    expect(projectConflicts(doc)).toHaveLength(1);
  });

  it('rejects files that are not Project files', () => {
    expect(() => decodeProjectFile(new Uint8Array([1, 2, 3]))).toThrow(UserFacingError);
    const good = encodeProjectFile(
      {
        projectName: 'p',
        projectUrl: 'automerge:2akvofn6L1o4RMUEMQi7qzwTV5Jk' as AutomergeUrl,
        baselineUrl: 'automerge:2akvofn6L1o4RMUEMQi7qzwTV5Jk' as AutomergeUrl,
      },
      new Uint8Array([1]),
      new Uint8Array([2]),
    );
    expect(() => decodeProjectFile(good.slice(0, good.length - 1))).toThrow(UserFacingError);
  });

  it('makes a safe file name', () => {
    expect(projectFileName('South Africa / 2024')).toBe('South_Africa_2024.lfproj');
  });
});
