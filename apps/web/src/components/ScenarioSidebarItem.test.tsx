import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ScenarioSidebarItem, type ScenarioSidebarItemProps } from './ScenarioSidebarItem';
import { IconButton } from './ui';

function setup(over: Partial<ScenarioSidebarItemProps> = {}) {
  const handlers = {
    onSelect: vi.fn(),
    onRun: vi.fn(),
    onRename: vi.fn(),
    onDuplicate: vi.fn(),
    onSetReference: vi.fn(),
    onDelete: vi.fn(),
  };
  render(
    <ul>
      <ScenarioSidebarItem
        id="s1"
        scenario={{ name: 'Scale up', edits: {} }}
        colour="#2563eb"
        selected={false}
        isReference={false}
        isOnly={false}
        status="none"
        running={false}
        runDisabled={false}
        conflictCount={0}
        sourceFilename="x.PJNZ"
        {...handlers}
        {...over}
      />
    </ul>,
  );
  return handlers;
}

const openMenu = () =>
  userEvent.click(screen.getByRole('button', { name: 'Actions for Scale up' }));

describe('ScenarioSidebarItem', () => {
  it('shows at most two visible buttons: Run and the menu', () => {
    setup();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Run',
      'Actions for Scale up',
    ]);
  });

  it('selects the Scenario and runs it', async () => {
    const h = setup();
    await userEvent.click(screen.getByRole('radio', { name: 'Scale up' }));
    expect(h.onSelect).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(h.onRun).toHaveBeenCalled();
  });

  it('duplicates and sets the Reference Scenario from the menu', async () => {
    const h = setup();
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Duplicate' }));
    expect(h.onDuplicate).toHaveBeenCalledTimes(1);
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: /Set as Reference/ }));
    expect(h.onSetReference).toHaveBeenCalledTimes(1);
  });

  it('is reachable by keyboard: Enter opens the menu, arrows move, Enter chooses', async () => {
    const h = setup();
    screen.getByRole('button', { name: 'Actions for Scale up' }).focus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu');
    await userEvent.keyboard('{ArrowDown}{Enter}'); // Rename is first, so this lands on Duplicate
    expect(h.onDuplicate).toHaveBeenCalledTimes(1);
  });

  it('renames through an inline name box', async () => {
    const h = setup();
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const box = await screen.findByLabelText('Scenario name');
    await userEvent.clear(box);
    await userEvent.type(box, 'Faster{Enter}');
    expect(h.onRename).toHaveBeenCalledWith('Faster');
  });

  it('asks for confirmation before deleting, and Keep cancels', async () => {
    const h = setup();
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }));
    expect(h.onDelete).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Keep' }));
    expect(h.onDelete).not.toHaveBeenCalled();
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm delete' }));
    expect(h.onDelete).toHaveBeenCalledTimes(1);
  });

  it('disables Delete for the last Scenario', async () => {
    const h = setup({ isOnly: true });
    await openMenu();
    const item = await screen.findByRole('menuitem', { name: /Delete/ });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(item);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(h.onDelete).not.toHaveBeenCalled();
  });

  it('offers Download as PJNZ, disabled with an explanation while offline', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    window.dispatchEvent(new Event('offline'));
    try {
      setup();
      await openMenu();
      const item = await screen.findByRole('menuitem', { name: /Download as PJNZ/ });
      expect(item).toHaveAttribute('aria-disabled', 'true');
      expect(item).toHaveAccessibleDescription(/needs an internet connection/);
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      window.dispatchEvent(new Event('online'));
    }
  });

  it('shows the Reference badge, the status pill and a conflict marker', () => {
    setup({ isReference: true, status: 'out-of-date', conflictCount: 2 });
    expect(screen.getByText('Reference')).toBeInTheDocument();
    expect(screen.getByText('Results out of date')).toHaveAttribute('data-status', 'out-of-date');
    expect(screen.getByText('2 conflicts')).toBeInTheDocument();
  });

  it('disables Run while the model is busy', () => {
    setup({ runDisabled: true });
    expect(screen.getByRole('button', { name: 'Run' })).toBeDisabled();
  });
});

describe('IconButton', () => {
  it('names the button and shows the same text as a tooltip on focus', async () => {
    render(<IconButton label="Share link" icon={<span>i</span>} />);
    const button = screen.getByRole('button', { name: 'Share link' });
    await userEvent.tab();
    expect(button).toHaveFocus();
    await waitFor(() => expect(screen.getAllByText('Share link').length).toBeGreaterThan(0));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Share link');
  });

  it('still has a tooltip when disabled', async () => {
    render(<IconButton label="History (coming soon)" icon={<span>i</span>} disabled />);
    expect(screen.getByRole('button', { name: 'History (coming soon)' })).toBeDisabled();
    await userEvent.tab(); // focuses the wrapper
    expect(await screen.findByRole('tooltip')).toHaveTextContent('History (coming soon)');
  });
});
