import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePjnzExport } from './usePjnzExport';
import { editsPayload } from '../lib/exportPjnz';
import '@testing-library/jest-dom/vitest';

const scenario = {
  name: 'Scale up',
  edits: {
    'art_cov|male': { values: [0.5, 0.6], editedBy: 'A', editedAt: '2026-01-01' },
  },
};

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
  window.dispatchEvent(new Event(value ? 'online' : 'offline'));
}

afterEach(() => setOnline(true));

function Harness({ exporter }: { exporter?: Parameters<typeof usePjnzExport>[1] }) {
  const x = usePjnzExport(scenario, exporter);
  return (
    <div>
      <button type="button" disabled={!x.online} onClick={x.openPicker}>
        Export
      </button>
      {x.fileInput}
      {x.reason && <p>{x.reason}</p>}
      {x.feedback}
    </div>
  );
}

describe('usePjnzExport', () => {
  it('sends only the Scenario Edits as plain arrays', () => {
    expect(editsPayload(scenario)).toEqual({ 'art_cov|male': [0.5, 0.6] });
  });

  it('explains why it is unavailable offline, and clears the explanation when back online', async () => {
    setOnline(false);
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
    expect(screen.getByText(/needs an internet connection/)).toBeVisible();
    setOnline(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled());
    expect(screen.queryByText(/needs an internet connection/)).toBeNull();
  });

  it('exports with the file the user picks and reports skipped series', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const exporter = vi.fn().mockResolvedValue({
      bytes: new Uint8Array([1]),
      filename: 'x-scenario.PJNZ',
      skipped: ['prep_cov|male|none'],
    });
    render(<Harness exporter={exporter} />);
    const file = new File(['zip'], 'x.PJNZ');
    await userEvent.upload(screen.getByLabelText('Original PJNZ for Scale up'), file);
    await waitFor(() => expect(exporter).toHaveBeenCalledWith(file, scenario));
    expect(await screen.findByRole('status')).toHaveTextContent('prep_cov|male|none');
  });

  it('shows the importer error', async () => {
    const exporter = vi
      .fn()
      .mockRejectedValue(new Error('is this the PJNZ the Project was created from?'));
    render(<Harness exporter={exporter} />);
    await userEvent.upload(
      screen.getByLabelText('Original PJNZ for Scale up'),
      new File(['z'], 'x.PJNZ'),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('created from');
  });
});
