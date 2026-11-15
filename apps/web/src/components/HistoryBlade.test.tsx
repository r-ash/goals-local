import * as A from '@automerge/automerge';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  addScenario,
  deleteScenario,
  encodeChangeMessage,
  newProjectDoc,
  renameScenario,
  setEdit,
  type BaselineMetadata,
  type ProjectDoc,
} from '@lf-local/domain';
import { HistoryBlade } from './HistoryBlade';
import '@testing-library/jest-dom/vitest';

const meta: BaselineMetadata = {
  country: 'X',
  projectionName: 'X',
  firstYear: 2020,
  finalYear: 2030,
  goalsBaseYear: 2022,
  sourceFilename: 'x.PJNZ',
  importedAt: '',
  importerVersions: {},
};
const KEY = 'prep_cov|female|hrh';
const NOW_S = 1_800_000_000;
const NOW = (NOW_S + 3600) * 1000;

function build(): A.Doc<ProjectDoc> {
  let t = NOW_S;
  const msg = (by: string, action?: string) => ({
    message: encodeChangeMessage(by, action),
    time: (t += 10),
  });
  let doc = A.change(A.init<ProjectDoc>(), msg('wandering_wombat', 'create-project'), (d) => {
    Object.assign(d, newProjectDoc({ name: 'Proj', baselineDocUrl: 'u', baselineMetadata: meta }));
  });
  doc = A.change(doc, msg('wandering_wombat'), (d) => void addScenario(d, 'Scale-up'));
  doc = A.change(doc, msg('curious_kudu'), (d) => {
    setEdit(
      d.scenarios[d.scenarioOrder[1]!]!,
      KEY,
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.4],
      'curious_kudu',
    );
  });
  doc = A.change(doc, msg('curious_kudu'), (d) => void addScenario(d, 'Temp'));
  doc = A.change(doc, msg('wandering_wombat'), (d) =>
    renameScenario(d, d.scenarioOrder[1]!, 'Scale-up v2'),
  );
  doc = A.change(doc, msg('wandering_wombat'), (d) => deleteScenario(d, d.scenarioOrder[2]!));
  return doc;
}

function setup(doc = build()) {
  const project = doc as unknown as ProjectDoc;
  const ui = (d: ProjectDoc) => (
    <HistoryBlade open onOpenChange={() => {}} project={d} now={() => NOW} />
  );
  const r = render(ui(project));
  return { ...r, ui, doc };
}

describe('HistoryBlade', () => {
  it('lists entries newest first with author, description and time', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'History' })).toBeInTheDocument();
    const rows = screen.getAllByTestId('history-entry');
    expect(rows[0]).toHaveTextContent('wandering_wombat deleted Scenario “Temp”');
    expect(rows[1]).toHaveTextContent('renamed Scenario “Scale-up” to “Scale-up v2”');
    const edit = rows.find((r) => r.textContent?.includes('curious_kudu set'))!;
    expect(edit).toHaveTextContent('PrEP coverage · Female · High-risk heterosexual');
    expect(edit).toHaveTextContent('in “Scale-up”');
    expect(edit).toHaveTextContent('2030: 40%');
    expect(within(edit).getByText('59 min ago')).toBeInTheDocument();
    expect(rows[rows.length - 1]).toHaveTextContent('created the Project');
    expect(screen.getByRole('region', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByText(/Times come from each Collaborator/)).toBeInTheDocument();
  });

  it('shows the exact time on hover', () => {
    setup();
    const t = screen.getAllByTestId('history-entry')[0]!.querySelector('time')!;
    expect(t.getAttribute('title')).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}, \d\d:\d\d:\d\d$/);
  });

  it('filters by Scenario, marking deleted ones', async () => {
    setup();
    const select = screen.getByLabelText('Show');
    expect(within(select).getByRole('option', { name: 'Temp (deleted)' })).toBeInTheDocument();
    await userEvent.selectOptions(
      select,
      within(select).getByRole('option', { name: 'Temp (deleted)' }),
    );
    const rows = screen.getAllByTestId('history-entry');
    expect(rows).toHaveLength(2); // added, deleted
    for (const r of rows) expect(r).toHaveTextContent('Temp');
    await userEvent.selectOptions(select, 'All Scenarios');
    expect(screen.getAllByTestId('history-entry').length).toBeGreaterThan(4);
  });

  it('expands an Edit row to the changed years', async () => {
    setup();
    const edit = screen
      .getAllByTestId('history-entry')
      .find((r) => r.textContent?.includes('curious_kudu set'))!;
    expect(within(edit).queryByRole('table')).toBeNull();
    await userEvent.click(within(edit).getByRole('button', { name: /Show changed years/ }));
    const table = within(edit).getByRole('table');
    expect(within(table).getByText('2030')).toBeInTheDocument();
    expect(within(table).getByText('40%')).toBeInTheDocument();
    expect(within(table).queryByText('2025')).toBeNull();
  });

  it('shows an empty state for a Project with no changes beyond creation', () => {
    const doc = A.change(A.init<ProjectDoc>(), {}, () => {});
    setup(doc as A.Doc<ProjectDoc>);
    expect(screen.getByText(/No changes yet/)).toBeInTheDocument();
  });

  it('updates live when the document changes', () => {
    const { rerender, ui, doc } = setup();
    const before = screen.getAllByTestId('history-entry').length;
    const next = A.change(
      doc,
      { message: encodeChangeMessage('new_gnu'), time: NOW_S + 500 },
      (d) => renameScenario(d, d.scenarioOrder[0]!, 'Renamed'),
    );
    rerender(ui(next as unknown as ProjectDoc));
    expect(screen.getAllByTestId('history-entry')).toHaveLength(before + 1);
    expect(screen.getAllByTestId('history-entry')[0]).toHaveTextContent('new_gnu renamed');
  });
});
