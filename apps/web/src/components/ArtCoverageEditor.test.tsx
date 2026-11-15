import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { artOffset, revertEdit, setEdit, type Baseline, type Scenario } from '@lf-local/domain';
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
});
