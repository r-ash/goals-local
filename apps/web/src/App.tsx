import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { RepoContext } from '@automerge/automerge-repo-react-hooks';
import type { Repo } from '@automerge/automerge-repo';
import { ProjectList } from './pages/ProjectList';
import { ProjectPage } from './pages/ProjectPage';
import { DisplayNameControl, DisplayNameProvider } from './lib/displayName';
import { SyncMonitor, type SyncStatus } from './lib/syncStatus';

const STATUS_TEXT: Record<SyncStatus, string> = {
  offline: 'Offline',
  syncing: 'Syncing',
  synced: 'Synced',
};

const STATUS_CLASS: Record<SyncStatus, string> = {
  offline: 'bg-gray-200 text-gray-800',
  syncing: 'bg-amber-100 text-amber-900',
  synced: 'bg-green-100 text-green-900',
};

function SyncIndicator({ monitor }: { monitor: SyncMonitor }) {
  const status = useSyncExternalStore(monitor.subscribe, monitor.getSnapshot);
  return (
    <span
      role="status"
      aria-label="Sync status"
      data-testid="sync-status"
      data-status={status}
      className={`rounded px-2 py-0.5 text-sm ${STATUS_CLASS[status]}`}
    >
      {STATUS_TEXT[status]}
    </span>
  );
}

export function App({ repo, Router = HashRouter }: { repo: Repo; Router?: typeof HashRouter }) {
  const monitor = useMemo(() => new SyncMonitor(repo), [repo]);
  useEffect(() => {
    monitor.start();
    return () => monitor.dispose();
  }, [monitor]);
  return (
    <RepoContext.Provider value={repo}>
      <DisplayNameProvider>
        <Router>
          <header className="flex flex-wrap items-center gap-4 border-b p-4">
            <Link to="/" className="text-2xl font-semibold">
              lf-local
            </Link>
            <SyncIndicator monitor={monitor} />
            <span className="ml-auto">
              <DisplayNameControl />
            </span>
          </header>
          <main className="mx-auto max-w-4xl p-6">
            <Routes>
              <Route path="/" element={<ProjectList />} />
              <Route path="/project/:id" element={<ProjectPage />} />
            </Routes>
          </main>
        </Router>
      </DisplayNameProvider>
    </RepoContext.Provider>
  );
}
