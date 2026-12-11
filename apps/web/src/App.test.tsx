import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as A from '@automerge/automerge';
import { Repo } from '@automerge/automerge-repo';
import {
  parseChangeMessage,
  type ModelRunner,
  type ProjectDoc,
  type RawOutputs,
} from '@lf-local/domain';
import { App } from './App';
import { createProject, importPjnz, listProjectUrls, UserFacingError } from './lib/projects';
import { RunnerProvider } from './lib/runner';
import { memoryResultsCache, ResultsCacheProvider } from './lib/resultsCache';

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
    const url = createProject(repo, smallBaseline, 'tester');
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
  it('numbers the name when the same file is imported again, so the two can be told apart', async () => {
    const repo = new Repo();
    const first = await repo.find<ProjectDoc>(createProject(repo, smallBaseline, 'tester'));
    const second = await repo.find<ProjectDoc>(createProject(repo, smallBaseline, 'tester'));
    expect(second.doc().name).toBe(`${first.doc().name} (2)`);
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
    createProject(repo, smallBaseline, 'tester');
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
    await userEvent.click(screen.getByRole('tab', { name: 'Results' }));
    await waitFor(() => expect(screen.getByTestId('incidence-chart')).toBeInTheDocument());
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state with no Projects', () => {
    render(<App repo={new Repo()} Router={MemoryRouter as never} />);
    expect(screen.getByText(/No Projects on this device yet/)).toBeInTheDocument();
  });

  describe('Results', () => {
    async function setup() {
      const repo = new Repo();
      const url = createProject(repo, smallBaseline, 'tester');
      const cache = memoryResultsCache();
      const run = vi.fn<ModelRunner['run']>(async (_p, y) =>
        fakeOutputs(y.finalYear - y.firstYear + 1),
      );
      const ui = () => (
        <RunnerProvider runner={{ run }}>
          <ResultsCacheProvider cache={cache}>
            <App repo={repo} Router={MemoryRouter as never} />
          </ResultsCacheProvider>
        </RunnerProvider>
      );
      const view = render(ui());
      const projects = await screen.findByRole('list', { name: 'Projects' });
      await userEvent.click(projects.querySelector('a')!);
      return { repo, url, cache, run, ui, view };
    }
    const editFirstScenario = async (repo: Repo, url: never, values: number[]) => {
      const handle = await repo.find<ProjectDoc>(url);
      handle.change((d) => {
        d.scenarios[d.scenarioOrder[0]!]!.edits['art_cov|male'] = {
          values,
          editedBy: 't',
          editedAt: 'now',
        };
      });
    };

    it('shows five Indicator charts after Run', async () => {
      await setup();
      await userEvent.click(await screen.findByRole('button', { name: 'Run' }));
      await userEvent.click(screen.getByRole('tab', { name: 'Results' }));
      for (const id of [
        'new-infections-chart',
        'incidence-chart',
        'prevalence-chart',
        'art-chart',
        'aids-deaths-chart',
      ])
        await waitFor(() => expect(screen.getByTestId(id)).toBeInTheDocument());
    });

    it('marks Results Out of date after an Edit, and Run clears it', async () => {
      const { repo, url } = await setup();
      expect(await screen.findByText('No Results yet')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Run' }));
      expect(await screen.findByText('Results up to date')).toBeInTheDocument();
      await editFirstScenario(repo, url as never, [0.5, 0.6]);
      expect(await screen.findByText('Results out of date')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Run all out-of-date' }));
      expect(await screen.findByText('Results up to date')).toBeInTheDocument();
    });

    it('shows cached Results on reopening without running, Out of date if inputs changed', async () => {
      const { repo, url, ui, view, run } = await setup();
      await userEvent.click(screen.getByRole('button', { name: 'Run' }));
      await screen.findByText('Results up to date');
      await userEvent.click(screen.getByRole('tab', { name: 'Results' }));
      view.unmount();
      render(ui());
      await userEvent.click(
        (await screen.findByRole('list', { name: 'Projects' })).querySelector('a')!,
      );
      expect(await screen.findByText('Results up to date')).toBeInTheDocument();
      expect(screen.getByTestId('incidence-chart')).toBeInTheDocument();
      expect(run).toHaveBeenCalledTimes(1);
      await editFirstScenario(repo, url as never, [0.9]);
      expect(await screen.findByText('Results out of date')).toBeInTheDocument();
      expect(screen.getByTestId('incidence-chart')).toBeInTheDocument();
    });

    it('never puts Results into any Automerge document', async () => {
      const { repo, url } = await setup();
      await userEvent.click(screen.getByRole('button', { name: 'Run' }));
      await screen.findByText('Results up to date');
      const project = (await repo.find<ProjectDoc>(url as never)).doc() as unknown as ProjectDoc;
      const baselineDoc = (await repo.find(project.baselineDocUrl as never)).doc();
      for (const doc of [project, baselineDoc]) {
        const json = JSON.stringify(doc);
        expect(json).not.toMatch(/incidence|indicators|newInfections|aidsDeaths|numberOnArt/);
      }
    });

    async function chooseMenuItem(scenarioName: string, item: string | RegExp) {
      await userEvent.click(screen.getByRole('button', { name: `Actions for ${scenarioName}` }));
      await userEvent.click(await screen.findByRole('menuitem', { name: item }));
    }

    it('duplicates, renames and deletes Scenarios; deleting the Reference reassigns it', async () => {
      const { repo, url } = await setup();
      const list = await screen.findByRole('list', { name: 'Scenarios' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
      await userEvent.click(screen.getByRole('button', { name: 'Actions for Baseline scenario' }));
      expect(await screen.findByRole('menuitem', { name: /Delete/ })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      await userEvent.keyboard('{Escape}');

      await chooseMenuItem('Baseline scenario', 'Duplicate');
      await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2));
      await chooseMenuItem('Baseline scenario (copy)', 'Rename');
      const box = screen.getByLabelText('Scenario name');
      await userEvent.clear(box);
      await userEvent.type(box, 'Scale up{Enter}');
      await waitFor(() => expect(list).toHaveTextContent('Scale up'));

      // delete the Reference Scenario (first) after in-page confirmation
      await chooseMenuItem('Baseline scenario', /Delete/);
      await userEvent.click(await screen.findByRole('button', { name: 'Confirm delete' }));
      await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
      const doc = (await repo.find<ProjectDoc>(url as never)).doc() as unknown as ProjectDoc;
      expect(doc.referenceScenarioId).toBe(doc.scenarioOrder[0]);
      expect(doc.scenarios[doc.referenceScenarioId]!.name).toBe('Scale up');
    });

    it('renames the Project from its heading', async () => {
      const { repo, url } = await setup();
      await userEvent.click(await screen.findByRole('button', { name: 'Rename Project' }));
      const box = screen.getByLabelText('Project name');
      await userEvent.clear(box);
      await userEvent.type(box, 'Kenya 2026{Enter}');
      expect(await screen.findByRole('heading', { name: 'Kenya 2026' })).toBeInTheDocument();
      const doc = (await repo.find<ProjectDoc>(url as never)).doc() as unknown as ProjectDoc;
      expect(doc.name).toBe('Kenya 2026');
    });

    it('sets the Reference Scenario from the menu', async () => {
      const { repo, url } = await setup();
      await chooseMenuItem('Baseline scenario', 'Duplicate');
      await screen.findByRole('radio', { name: 'Baseline scenario (copy)' });
      await chooseMenuItem('Baseline scenario (copy)', 'Set as Reference Scenario');
      await waitFor(async () => {
        const doc = (await repo.find<ProjectDoc>(url as never)).doc() as unknown as ProjectDoc;
        expect(doc.referenceScenarioId).toBe(doc.scenarioOrder[1]);
      });
    });

    it("stamps every Scenario change made in the page with this device's display name", async () => {
      localStorage.setItem('lf-local:displayName', 'curious_kudu');
      const { repo, url } = await setup();
      await userEvent.click(await screen.findByRole('button', { name: 'New Scenario' }));
      await chooseMenuItem('Baseline scenario', 'Duplicate');
      await chooseMenuItem('Baseline scenario (copy)', 'Rename');
      const box = screen.getByLabelText('Scenario name');
      await userEvent.clear(box);
      await userEvent.type(box, 'Renamed{Enter}');
      await chooseMenuItem('Renamed', 'Set as Reference Scenario');
      await chooseMenuItem('Renamed', /Delete/);
      await userEvent.click(await screen.findByRole('button', { name: 'Confirm delete' }));
      const doc = (await repo.find<ProjectDoc>(url as never)).doc() as unknown as ProjectDoc;
      await waitFor(() => expect(doc.scenarioOrder).toHaveLength(2));
      const created = A.getAllChanges(doc as A.Doc<ProjectDoc>).map((c) =>
        parseChangeMessage(A.decodeChange(c).message),
      );
      // 1 create + add + duplicate + rename + set reference + delete
      expect(created.length).toBeGreaterThanOrEqual(6);
      expect(created.slice(1).every((m) => m?.by === 'curious_kudu')).toBe(true);
      expect(created[0]?.by).toBe('tester');
    });

    it('selecting a Scenario shows it in the Inputs tab', async () => {
      await setup();
      await chooseMenuItem('Baseline scenario', 'Duplicate');
      await userEvent.click(await screen.findByRole('radio', { name: 'Baseline scenario (copy)' }));
      expect(
        await screen.findByText(/Editing Scenario “Baseline scenario \(copy\)”/),
      ).toBeVisible();
    });

    it('lets the last tab be remembered per device', async () => {
      const { ui, view } = await setup();
      await userEvent.click(screen.getByRole('tab', { name: 'Results' }));
      view.unmount();
      render(ui());
      await userEvent.click(
        (await screen.findByRole('list', { name: 'Projects' })).querySelector('a')!,
      );
      expect(await screen.findByRole('tab', { name: 'Results' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    it('gives every icon-only button an accessible name', async () => {
      await setup();
      const unnamed = screen
        .getAllByRole('button')
        .filter((b) => !b.textContent?.trim() && !b.getAttribute('aria-label'));
      expect(unnamed).toEqual([]);
      expect(screen.getByRole('button', { name: 'History' })).toBeEnabled();
    });

    it('shows an Impact row only once both Scenarios have current Results', async () => {
      await setup();
      await chooseMenuItem('Baseline scenario', 'Duplicate');
      await userEvent.click(await screen.findByRole('tab', { name: 'Results' }));
      const table = await screen.findByTestId('impact-table');
      expect(table).toHaveTextContent('Reference Scenario has no Results');
      await userEvent.click(screen.getByRole('button', { name: 'Run all out-of-date' }));
      await waitFor(() => expect(table).not.toHaveTextContent('no Results'));
      expect(table).toHaveTextContent('Baseline scenario (copy)');
      expect(within(table).queryByText(/Run this Scenario|out of date/)).toBeNull();
    });
  });
});
