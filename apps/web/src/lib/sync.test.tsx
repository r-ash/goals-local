import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { NetworkAdapter, Repo, type PeerId } from '@automerge/automerge-repo';
import { App } from '../App';
import { NAME_ADJECTIVES, NAME_ANIMALS } from '@lf-local/domain';
import {
  DisplayNameControl,
  DisplayNameProvider,
  loadDisplayName,
  loadOrCreateDisplayName,
} from './displayName';
import { shareLink } from './share';
import { SyncMonitor } from './syncStatus';

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

class FakeAdapter extends NetworkAdapter {
  disconnected = false;
  isReady = () => true;
  whenReady = () => Promise.resolve();
  connect(peerId: PeerId) {
    this.peerId = peerId;
  }
  disconnect() {
    this.disconnected = true;
  }
  send() {}
}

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

  it('switched off by hand, drops the connection, stays offline and remembers it for the tab', () => {
    const adapter = new FakeAdapter();
    const repo = new Repo({ network: [adapter] });
    const m = new SyncMonitor(repo);
    m.start();
    m.setPaused(true);
    expect(adapter.disconnected).toBe(true);
    expect(repo.networkSubsystem.adapters).toHaveLength(0);
    expect(m.isPaused()).toBe(true);
    expect(m.getSnapshot()).toBe('offline');
    expect(new SyncMonitor(repo).isPaused()).toBe(true); // e.g. after a reload
    m.dispose();
  });
});

describe('sync menu', () => {
  it('explains what happens and has a switch to go offline', async () => {
    render(<App repo={new Repo()} Router={MemoryRouter as never} />);
    await userEvent.click(screen.getByRole('button', { name: /Sync status/ }));
    const toggle = screen.getByRole('menuitemcheckbox', { name: /Online/ });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('sync-explanation')).toHaveTextContent(/saved on this device only/);
    expect(screen.getByTestId('sync-status')).toHaveAttribute('data-paused', 'true');
  });
});

describe('display name', () => {
  it('generates and stores a name on first launch, and lets the user change it', async () => {
    render(
      <DisplayNameProvider>
        <DisplayNameControl />
      </DisplayNameProvider>,
    );
    const generated = screen.getByTestId('display-name').textContent!;
    expect(generated).toMatch(/^[a-z]+_[a-z]+$/);
    expect(generated).not.toBe('Anonymous');
    expect(loadDisplayName()).toBe(generated);
    await userEvent.click(screen.getByRole('button', { name: /Change/ }));
    const input = screen.getByLabelText('Name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Sipho');
    await userEvent.click(screen.getByRole('button', { name: 'Save display name' }));
    expect(screen.getByTestId('display-name')).toHaveTextContent('Sipho');
    expect(loadDisplayName()).toBe('Sipho');
  });

  it('generates deterministically from an injected random source when none is stored', () => {
    const name = loadOrCreateDisplayName(() => 0);
    expect(name).toBe(`${NAME_ADJECTIVES[0]}_${NAME_ANIMALS[0]}`);
    expect(loadDisplayName()).toBe(name);
  });

  it('never replaces a stored name', () => {
    localStorage.setItem('lf-local:displayName', 'Thandi');
    expect(loadOrCreateDisplayName(() => 0.5)).toBe('Thandi');
    render(<App repo={new Repo()} Router={MemoryRouter as never} />);
    expect(screen.getByTestId('display-name')).toHaveTextContent('Thandi');
    expect(loadDisplayName()).toBe('Thandi');
    expect(screen.getByTestId('sync-status')).toHaveTextContent('Offline');
  });
});
