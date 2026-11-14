import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Repo } from '@automerge/automerge-repo';
import type { ModelRunner, ProjectDoc, RawOutputs } from '@lf-local/domain';
import { App } from './App';
import { createProject, importPjnz, listProjectUrls, UserFacingError } from './lib/projects';
import { RunnerProvider } from './lib/runner';

const smallBaseline = new Uint8Array(
  readFileSync(resolve(__dirname, '../../../packages/domain/test-data/small.baseline.gz')),
);

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('importPjnz', () => {
  const file = new File(['x'], 'bad.PJNZ');
  it('shows the importer detail for a non-PJNZ file', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ detail: 'Not a PJNZ' }), { status: 422 })),
    );
    await expect(importPjnz(file, 'http://x')).rejects.toThrow('Not a PJNZ');
    await expect(importPjnz(file, 'http://x')).rejects.toBeInstanceOf(UserFacingError);
  });
  it('explains that import needs a connection when the importer is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(importPjnz(file, 'http://x')).rejects.toThrow(/internet connection/);
  });
  it('returns the Baseline bytes on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(smallBaseline, { status: 200 })),
    );
    expect(await importPjnz(file, 'http://x')).toEqual(smallBaseline);
  });
});

describe('createProject', () => {
  it('stores a Baseline doc and a Project doc with one Scenario without Edits, and registers it', async () => {
    const repo = new Repo();
    const url = createProject(repo, smallBaseline);
    expect(listProjectUrls()).toEqual([url]);
    const handle = await repo.find(url);
    const doc = handle.doc() as unknown as ProjectDoc;
    expect(doc.scenarioOrder).toHaveLength(1);
    const scenario = doc.scenarios[doc.scenarioOrder[0]!]!;
    expect(scenario.edits).toEqual({});
    const baselineHandle = await repo.find(doc.baselineDocUrl as never);
    expect(Array.from((baselineHandle.doc() as { bytes: Uint8Array }).bytes)).toEqual(
      Array.from(smallBaseline),
    );
  });
});

function fakeOutputs(years: number): RawOutputs {
  const mk = (shape: number[], v: number) => ({
    shape,
    data: new Float64Array(shape.reduce((a, b) => a * b, 1)).fill(v),
  });
  return {
    p_totpop: mk([81, 2, years], 10),
    p_hivpop: mk([81, 2, years], 1),
    p_infections: mk([81, 2, years], 0.01),
    p_hiv_deaths: mk([81, 2, years], 0),
    h_artpop: mk([2, 2, 2, years], 0),
    hc1_artpop: mk([2, 2, years], 0),
    hc2_artpop: mk([2, 2, years], 0),
  } as unknown as RawOutputs;
}

describe('App', () => {
  it('lists a Project, opens it and runs the first Scenario', async () => {
    const repo = new Repo();
    createProject(repo, smallBaseline);
    const run = vi.fn<ModelRunner['run']>(async (_p, y) =>
      fakeOutputs(y.finalYear - y.firstYear + 1),
    );
    render(
      <RunnerProvider runner={{ run }}>
        <App repo={repo} Router={MemoryRouter as never} />
      </RunnerProvider>,
    );
    const projects = await screen.findByRole('list', { name: 'Projects' });
    const open = projects.querySelector('a')!;
    await userEvent.click(open);
    await userEvent.click(await screen.findByRole('button', { name: 'Run' }));
    await waitFor(() => expect(screen.getByTestId('incidence-chart')).toBeInTheDocument());
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state with no Projects', () => {
    render(<App repo={new Repo()} Router={MemoryRouter as never} />);
    expect(screen.getByText(/No Projects on this device yet/)).toBeInTheDocument();
  });
});
