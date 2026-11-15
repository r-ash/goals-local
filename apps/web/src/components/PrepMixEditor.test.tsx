import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  prepCovOffset,
  prepMixOffset,
  revertEdit,
  setEdit,
  type Baseline,
  type Scenario,
} from '@lf-local/domain';
import { PrepMixEditor } from './PrepMixEditor';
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
      <PrepMixEditor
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

const cell = (product: string, year: number) => screen.getByLabelText(`${product} ${year}`);
const MRH = /Female · Medium-risk/;

/** jsdom has no layout: report a fixed size so Recharts' ResponsiveContainer renders. */
class FixedResizeObserver {
  constructor(private cb: ResizeObserverCallback) {}
  observe(target: Element) {
    const rect = { width: 720, height: 240, top: 0, left: 0, right: 720, bottom: 240, x: 0, y: 0 };
    this.cb(
      [{ target, contentRect: rect, borderBoxSize: [], contentBoxSize: [] } as never],
      this as never,
    );
  }
  unobserve() {}
  disconnect() {}
}

describe('PrepMixEditor', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', FixedResizeObserver);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists series without female MSM groups', () => {
    render(<Harness />);
    const grid = screen.getByRole('group', { name: 'PrEP product mix series' });
    expect(within(grid).getAllByRole('button')).toHaveLength(10 + 5);
    expect(within(grid).queryByText('Female · MSM')).toBeNull();
    expect(within(grid).getByText('Male · MSM')).toBeInTheDocument();
  });

  it('shows only years after the base year with shares and running sums', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: MRH }));
    expect(screen.queryByLabelText('Oral daily 2024')).toBeNull();
    expect(cell('Oral daily', 2025)).toHaveValue('100');
    expect(cell('Ring', 2025)).toHaveValue('0');
    expect(screen.getByTestId('mix-sum-2025')).toHaveTextContent('100%');
  });

  it('blocks saving while a year does not sum to 100%, and Normalise fixes it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: MRH }));
    const save = screen.getByRole('button', { name: 'Save mix' });
    expect(save).toBeDisabled();
    await userEvent.clear(cell('Ring', 2027));
    await userEvent.type(cell('Ring', 2027), '50{Enter}');
    expect(screen.getByTestId('mix-sum-2027')).toHaveTextContent('150%');
    expect(save).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(/2027.*sum to 100%/);
    expect(screen.getByTestId('edits')).toHaveTextContent('');

    await userEvent.click(screen.getByRole('button', { name: 'Normalise to 100%' }));
    expect(screen.getByTestId('mix-sum-2027')).toHaveTextContent('100%');
    expect(cell('Oral daily', 2027)).toHaveValue('66.7');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(screen.getByTestId('edits')).toHaveTextContent('prep_mix|female|mrh');
    expect(screen.getByRole('button', { name: MRH })).toHaveTextContent('edited');
  });

  it('"From year Y, set mix to" fills later years; saving writes one whole-series Edit; Revert undoes it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: MRH }));
    await userEvent.clear(screen.getByLabelText('Target share Oral daily'));
    await userEvent.type(screen.getByLabelText('Target share Oral daily'), '50');
    await userEvent.clear(screen.getByLabelText('Target share Injectable 6-month (lenacapavir)'));
    await userEvent.type(
      screen.getByLabelText('Target share Injectable 6-month (lenacapavir)'),
      '50',
    );
    await userEvent.clear(screen.getByLabelText('From year'));
    await userEvent.type(screen.getByLabelText('From year'), '2027');
    await userEvent.click(screen.getByRole('button', { name: 'Apply mix' }));
    expect(cell('Oral daily', 2026)).toHaveValue('100');
    expect(cell('Oral daily', 2027)).toHaveValue('50');
    expect(cell('Injectable 6-month (lenacapavir)', 2030)).toHaveValue('50');
    expect(screen.getByTestId('edits')).toHaveTextContent(''); // not saved until Save
    await userEvent.click(screen.getByRole('button', { name: 'Save mix' }));
    expect(screen.getByTestId('edits')).toHaveTextContent('prep_mix|female|mrh');

    await userEvent.click(screen.getByRole('button', { name: 'Revert mix to Baseline' }));
    expect(screen.getByTestId('edits')).toHaveTextContent('');
    expect(cell('Oral daily', 2030)).toHaveValue('100');
  });

  it('helper rejects target shares that do not sum to 100%', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: MRH }));
    await userEvent.clear(screen.getByLabelText('Target share Oral daily'));
    await userEvent.type(screen.getByLabelText('Target share Oral daily'), '60');
    await userEvent.click(screen.getByRole('button', { name: 'Apply mix' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/sum to 100%/);
  });

  it('transition option blends from the base-year mix', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: MRH }));
    await userEvent.clear(screen.getByLabelText('Target share Oral daily'));
    await userEvent.type(screen.getByLabelText('Target share Oral daily'), '0');
    await userEvent.clear(screen.getByLabelText('Target share Ring'));
    await userEvent.type(screen.getByLabelText('Target share Ring'), '100');
    await userEvent.clear(screen.getByLabelText('From year'));
    await userEvent.type(screen.getByLabelText('From year'), '2028');
    await userEvent.click(screen.getByLabelText(/Transition linearly/));
    await userEvent.click(screen.getByRole('button', { name: 'Apply mix' }));
    expect(cell('Ring', 2026)).toHaveValue('50');
    expect(cell('Oral daily', 2026)).toHaveValue('50');
    expect(cell('Ring', 2028)).toHaveValue('100');
  });

  it('warns when coverage is above zero but the product mix is all zero', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: /Female · High-risk/ }));
    expect(screen.getByTestId('prep-mix-no-mix-warning')).toHaveTextContent(/no effect/);
    await userEvent.click(screen.getByRole('button', { name: MRH }));
    expect(screen.queryByTestId('prep-mix-no-mix-warning')).toBeNull();
  });

  it('mix chart has one area per Product with a non-zero share and follows the saved Edit', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: MRH }));
    const chart = screen.getByTestId('mix-chart');
    expect(chart.querySelectorAll('.recharts-area-area')).toHaveLength(1); // Oral daily only
    expect(chart).toHaveTextContent('Oral daily');

    await userEvent.clear(screen.getByLabelText('Target share Oral daily'));
    await userEvent.type(screen.getByLabelText('Target share Oral daily'), '50');
    await userEvent.clear(screen.getByLabelText('Target share Ring'));
    await userEvent.type(screen.getByLabelText('Target share Ring'), '50');
    await userEvent.clear(screen.getByLabelText('From year'));
    await userEvent.type(screen.getByLabelText('From year'), '2027');
    await userEvent.click(screen.getByRole('button', { name: 'Apply mix' }));
    // an unsaved draft does not change the chart
    expect(screen.getByTestId('mix-chart').querySelectorAll('.recharts-area-area')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Save mix' }));
    expect(screen.getByTestId('mix-chart').querySelectorAll('.recharts-area-area')).toHaveLength(2);
    expect(screen.getByTestId('mix-chart')).toHaveTextContent('Ring');
  });
});
