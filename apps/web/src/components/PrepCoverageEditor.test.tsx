import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Repo, type Patch } from '@automerge/automerge-repo';
import {
  newProjectDoc,
  prepCovOffset,
  prepMixOffset,
  revertEdit,
  setEdit,
  type Baseline,
  type ProjectDoc,
  type Scenario,
} from '@lf-local/domain';
import { PrepCoverageEditor } from './PrepCoverageEditor';
import '@testing-library/jest-dom/vitest';

const N = 11; // 2020..2030, Goals base year 2024
const metadata = {
  country: 'X',
  projectionName: 'X',
  firstYear: 2020,
  finalYear: 2030,
  goalsBaseYear: 2024,
  sourceFilename: 'x.pjnz',
  importedAt: '',
  importerVersions: {},
};

function baseline(): Baseline {
  const cov = new Float64Array(2 * 9 * N);
  const mix = new Float64Array(2 * 10 * 10 * N);
  for (let y = 2; y < N; y++) cov[prepCovOffset(1, 2, y)] = 0.1; // female MRH
  for (let y = 0; y < N; y++) mix[prepMixOffset(1, 2, 0, y)] = 1;
  for (let y = 4; y < N; y++) cov[prepCovOffset(1, 3, y)] = 0.5; // female HRH, no mix
  return {
    metadata,
    params: {
      prep_cov: { kind: 'array', dtype: 'float64', shape: [2, 9, N], data: cov },
      prep_method_mix: { kind: 'array', dtype: 'float64', shape: [2, 10, 10, N], data: mix },
    },
  };
}

function Harness() {
  const [b] = useState(baseline);
  const [sc, setSc] = useState<Pick<Scenario, 'name' | 'edits'>>({ name: 'S', edits: {} });
  return (
    <>
      <PrepCoverageEditor
        baseline={b}
        scenario={sc}
        onSetEdit={(k, v) =>
          setSc((s) => {
            const next = { ...s, edits: { ...s.edits } };
            setEdit(next, k, v, 't');
            return next;
          })
        }
        onRevert={(k) =>
          setSc((s) => {
            const next = { ...s, edits: { ...s.edits } };
            revertEdit(next, k);
            return next;
          })
        }
      />
      <output data-testid="edits">{Object.keys(sc.edits).join(',')}</output>
    </>
  );
}

describe('PrepCoverageEditor', () => {
  it('lists sex x Risk group series without female MSM groups', () => {
    render(<Harness />);
    const grid = screen.getByRole('group', { name: 'PrEP coverage series' });
    expect(within(grid).getAllByRole('button')).toHaveLength(5 + 9);
    expect(within(grid).getByText('Female · High-risk heterosexual')).toBeInTheDocument();
    expect(within(grid).queryByText('Female · MSM')).toBeNull();
  });

  it('greys history, edits only years after the base year, and the helper writes an Edit', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: /Female · Medium-risk/ }));
    expect(screen.getAllByTestId('history-row').length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('Coverage 2024')).toBeNull();
    expect(screen.getByLabelText('Coverage 2025')).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Reach (%)'));
    await userEvent.type(screen.getByLabelText('Reach (%)'), '60');
    await userEvent.clear(screen.getByLabelText('by year'));
    await userEvent.type(screen.getByLabelText('by year'), '2028');
    await userEvent.click(screen.getByRole('button', { name: 'Apply scale-up' }));
    expect(screen.getByTestId('edits')).toHaveTextContent('prep_cov|female|mrh');
    expect(screen.getByLabelText('Coverage 2028')).toHaveValue('60');
    expect(screen.getByLabelText('Coverage 2030')).toHaveValue('60');
    expect(screen.getByLabelText('Coverage 2026')).toHaveValue('35');
    // the series button shows the edited marker
    expect(screen.getByRole('button', { name: /Female · Medium-risk/ })).toHaveTextContent(
      'edited',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Revert to Baseline' }));
    expect(screen.getByTestId('edits')).toHaveTextContent('');
    expect(screen.getByLabelText('Coverage 2030')).toHaveValue('10');
    expect(screen.getByRole('button', { name: 'Revert to Baseline' })).toBeDisabled();
  });

  it('shows the drag chart with the Values table collapsed by default and a lock hint', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: /Female · Medium-risk/ }));
    expect(screen.getByTestId('series-drag-chart')).toBeInTheDocument();
    expect(screen.getByTestId('values-details')).not.toHaveAttribute('open');
    expect(screen.getByText(/ignore your locked years/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Lock 2027' }));
    expect(screen.getByRole('button', { name: 'Unlock 2027' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('commits a typed year value and rejects invalid ones', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: /Female · Medium-risk/ }));
    const cell = screen.getByLabelText('Coverage 2027');
    await userEvent.clear(cell);
    await userEvent.type(cell, '150{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(/between 0% and 100%/);
    expect(screen.getByTestId('edits')).toHaveTextContent('');
    await userEvent.clear(cell);
    await userEvent.type(cell, '25{Enter}');
    expect(screen.getByTestId('edits')).toHaveTextContent('prep_cov|female|mrh');
    expect(screen.getByLabelText('Coverage 2028')).toHaveValue('10');
  });

  it('warns when coverage is above zero but the PrEP product mix is all zero', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: /Female · High-risk/ }));
    expect(screen.getByTestId('prep-no-mix-warning')).toHaveTextContent(/no effect/);
    await userEvent.click(screen.getByRole('button', { name: /Female · Medium-risk/ }));
    expect(screen.queryByTestId('prep-no-mix-warning')).toBeNull();
  });
});

describe('Edits in an Automerge Project document', () => {
  it('replaces the whole series: no per-year puts into an existing values array', async () => {
    const repo = new Repo();
    const handle = repo.create<ProjectDoc>(
      newProjectDoc({ name: 'p', baselineDocUrl: 'x', baselineMetadata: metadata }),
    );
    const sid = handle.doc().scenarioOrder[0]!;
    const key = 'prep_cov|female|mrh';
    handle.change((d) => setEdit(d.scenarios[sid]!, key, new Array(N).fill(0.1), 't'));
    const patches: Patch[] = [];
    handle.on('change', (e) => patches.push(...e.patches));
    handle.change((d) => setEdit(d.scenarios[sid]!, key, new Array(N).fill(0.4), 't'));
    expect(handle.doc().scenarios[sid]!.edits[key]!.values).toEqual(new Array(N).fill(0.4));
    const inPlace = patches.filter(
      (p) => p.action === 'put' && typeof p.path[p.path.length - 1] === 'number',
    );
    expect(inPlace).toEqual([]);
    expect(
      patches.some((p) => p.action === 'put' && p.path.join('/').endsWith(`edits/${key}`)),
    ).toBe(true);
  });
});
