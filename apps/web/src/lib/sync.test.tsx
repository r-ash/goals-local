import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Repo } from '@automerge/automerge-repo';
import { App } from '../App';
import { DisplayNameControl, DisplayNameProvider, loadDisplayName } from './displayName';
import { shareLink } from './share';
import { SyncMonitor } from './syncStatus';

afterEach(() => localStorage.clear());

describe('shareLink', () => {
  it('contains the Project document id under the app route', () => {
    expect(shareLink('abc123', { origin: 'https://x.org', pathname: '/app/' })).toBe(
      'https://x.org/app/#/project/abc123',
    );
  });
});

describe('SyncMonitor', () => {
  it('is offline with no connection to a server', () => {
    const m = new SyncMonitor(new Repo());
    m.start();
    expect(m.getSnapshot()).toBe('offline');
    m.dispose();
  });
});

describe('display name', () => {
  it('prompts on first launch, stores the name, and lets the user change it', async () => {
    render(
      <DisplayNameProvider>
        <DisplayNameControl />
      </DisplayNameProvider>,
    );
    await userEvent.type(screen.getByLabelText(/Choose a display name/), 'Thandi');
    await userEvent.click(screen.getByRole('button', { name: 'Save display name' }));
    expect(screen.getByTestId('display-name')).toHaveTextContent('Thandi');
    expect(loadDisplayName()).toBe('Thandi');
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    const input = screen.getByLabelText('Name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Sipho');
    await userEvent.click(screen.getByRole('button', { name: 'Save display name' }));
    expect(loadDisplayName()).toBe('Sipho');
  });

  it('does not prompt again when a name is already stored', () => {
    localStorage.setItem('lf-local:displayName', 'Thandi');
    render(<App repo={new Repo()} Router={MemoryRouter as never} />);
    expect(screen.getByTestId('display-name')).toHaveTextContent('Thandi');
    expect(screen.getByTestId('sync-status')).toHaveTextContent('Offline');
  });
});
