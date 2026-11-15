import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fireEvent } from '@testing-library/react';
import {
  artOffset,
  reachArtTarget,
  revertEdit,
  setEdit,
  type Baseline,
  type Scenario,
} from '@lf-local/domain';
import { ArtCoverageEditor } from './ArtCoverageEditor';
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

function baseline(option = 0): Baseline {
  const num = new Float64Array(2 * N);
  const perc = new Int32Array(2 * N);
  for (let y = 0; y < N; y++) {
    num[artOffset(1, y)] = y < 4 ? 1000 + y : 0.4; // female: numbers to 2023, then 40%
    perc[artOffset(1, y)] = y < 4 ? 0 : 1;
  }
  return {
    metadata,
    params: {
      art15plus_num: { kind: 'array', dtype: 'float64', shape: [2, N], data: num },
      art15plus_isperc: { kind: 'array', dtype: 'int32', shape: [2, N], data: perc },
      art_entry_option: { kind: 'scalar', dtype: 'int32', value: option },
    },
  };
}

function Harness({ option = 0 }: { option?: number }) {
  const [b] = useState(() => baseline(option));
  const [sc, setSc] = useState<Pick<Scenario, 'name' | 'edits'>>({ name: 'S', edits: {} });
  return (
    <>
      <ArtCoverageEditor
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

describe('ArtCoverageEditor', () => {
  it('shows a series per sex, history (numbers) read-only and years after the base year editable', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const group = screen.getByRole('group', { name: 'ART coverage series' });
    expect(within(group).getAllByRole('button')).toHaveLength(2);
    await user.click(within(group).getByRole('button', { name: /Female/ }));
    expect(screen.getAllByTestId('art-history-row').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1,002 on ART/, { selector: 'td' })).toHaveLength(2); // coverage + Baseline columns
    expect(screen.queryByLabelText('ART coverage 2024')).toBeNull();
    expect(screen.getByLabelText('ART coverage 2025')).toHaveValue('40');
  });

  it('applies the helper, then Revert removes the Edit', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: /Female/ }));
    await user.clear(screen.getByLabelText('Reach (%)'));
    await user.type(screen.getByLabelText('Reach (%)'), '60');
    await user.clear(screen.getByLabelText('by year'));
    await user.type(screen.getByLabelText('by year'), '2029');
    await user.click(screen.getByRole('button', { name: 'Apply scale-up' }));
    expect(screen.getByTestId('edits')).toHaveTextContent('art_cov|female');
    expect(screen.getByLabelText('ART coverage 2029')).toHaveValue('60');
    expect(screen.getByLabelText('ART coverage 2025')).toHaveValue('44');
    await user.click(screen.getByRole('button', { name: 'Revert to Baseline' }));
    expect(screen.getByTestId('edits')).toBeEmptyDOMElement();
    expect(screen.getByLabelText('ART coverage 2029')).toHaveValue('40');
  });

  it('rejects an out-of-range typed value', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: /Female/ }));
    const cell = screen.getByLabelText('ART coverage 2027');
    await user.clear(cell);
    await user.type(cell, '150');
    await user.tab();
    expect(screen.getByRole('alert')).toHaveTextContent(/between 0% and 100%/);
    expect(screen.getByTestId('edits')).toBeEmptyDOMElement();
  });

  it('is shown as unavailable with an explanation when art_entry_option != 0', () => {
    render(<Harness option={2} />);
    expect(screen.getByTestId('art-unavailable')).toHaveTextContent(/art_entry_option/);
    expect(screen.queryByRole('group', { name: 'ART coverage series' })).toBeNull();
  });

  describe('drag chart', () => {
    const MT = 16;
    const PLOT_H = 236;
    const H = 280;
    const yFor = (v: number, yMax: number) => MT + PLOT_H * (1 - v / yMax);
    beforeEach(() => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        () =>
          ({
            top: 0,
            left: 0,
            width: 720,
            height: H,
            right: 720,
            bottom: H,
            x: 0,
            y: 0,
          }) as DOMRect,
      );
    });
    afterEach(() => vi.restoreAllMocks());
    function ptr(el: Element, type: string, init: MouseEventInit = {}) {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
      Object.defineProperty(e, 'pointerId', { value: 1 });
      Object.defineProperty(e, 'pointerType', { value: 'mouse' });
      fireEvent(el, e);
    }
    const point = (year: number) => document.querySelector(`[data-year="${year}"]`)!;

    it('omits number-valued history years and shows the note', async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole('button', { name: /Female/ }));
      expect(screen.getByTestId('series-drag-chart')).toBeInTheDocument();
      // 2020-2023 are numbers: no point; 2024 (base year) holds a coverage: History point
      expect(point(2022)).toBeNull();
      expect(point(2023)).toBeNull();
      expect(point(2024)).toHaveAttribute('data-state', 'history');
      expect(point(2025)).toHaveAttribute('data-state', 'free');
      expect(screen.getByTestId('art-gap-note')).toHaveTextContent(
        'History before 2024 is given as numbers on ART, not coverage',
      );
    });

    it('dragging saves a valid Edit that ramps from the base-year coverage', async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole('button', { name: /Female/ }));
      const p = point(2028);
      // yMax = 1.2 x 40% = 48%; drag 2028 down to 24%
      ptr(p, 'pointerdown', { clientX: 0, clientY: yFor(0.4, 0.48) });
      ptr(p, 'pointermove', { clientY: yFor(0.3, 0.48) });
      ptr(p, 'pointermove', { clientY: yFor(0.24, 0.48) });
      ptr(p, 'pointerup', {});
      expect(screen.getByTestId('edits')).toHaveTextContent('art_cov|female');
      expect(screen.getByLabelText('ART coverage 2028')).toHaveValue('24');
      expect(screen.getByLabelText('ART coverage 2026')).toHaveValue('32'); // 40 -> 24 over 4 years
      expect(screen.getByLabelText('ART coverage 2030')).toHaveValue('24');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('anchors at 0% when the base year holds a number (same as the reach helper)', async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole('button', { name: /Male/ })); // all numbers, base year too
      expect(point(2024)).toBeNull();
      expect(screen.getByTestId('art-gap-note')).toBeInTheDocument();
      const p = point(2028);
      // yMax = 10% (floor); drag 2028 up to 8%
      ptr(p, 'pointerdown', { clientX: 0, clientY: yFor(0, 0.1) });
      ptr(p, 'pointermove', { clientY: yFor(0.04, 0.1) });
      ptr(p, 'pointermove', { clientY: yFor(0.08, 0.1) });
      ptr(p, 'pointerup', {});
      expect(screen.getByLabelText('ART coverage 2028')).toHaveValue('8');
      expect(screen.getByLabelText('ART coverage 2026')).toHaveValue('4'); // 0 -> 8 over 4 years
      // the same value the helper would give for a ramp to 8% by 2028
      const helper = reachArtTarget(baseline(), 'male', 0.08, 2028);
      expect(helper[2026 - 2020]).toBeCloseTo(0.04, 3);
    });

    it('shows no chart when ART coverage is unavailable', () => {
      render(<Harness option={2} />);
      expect(screen.getByTestId('art-unavailable')).toBeInTheDocument();
      expect(screen.queryByTestId('series-drag-chart')).toBeNull();
    });
  });
});
