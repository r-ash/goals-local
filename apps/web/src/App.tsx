import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { RepoContext } from '@automerge/automerge-repo-react-hooks';
import type { Repo } from '@automerge/automerge-repo';
import { ProjectList } from './pages/ProjectList';
import { ProjectPage } from './pages/ProjectPage';
import { DisplayNameControl, DisplayNameProvider } from './lib/displayName';
import { Badge, type BadgeTone } from './components/ui';
import { SyncMonitor, SyncMonitorContext, type SyncStatus } from './lib/syncStatus';

const STATUS_TEXT: Record<SyncStatus, string> = {
  offline: 'Offline',
  syncing: 'Syncing',
  synced: 'Synced',
};

const STATUS_TONE: Record<SyncStatus, BadgeTone> = {
  offline: 'neutral',
  syncing: 'amber',
  synced: 'green',
};

function SyncIndicator({ monitor }: { monitor: SyncMonitor }) {
  const status = useSyncExternalStore(monitor.subscribe, monitor.getSnapshot);
  return (
    <Badge
      role="status"
      aria-label="Sync status"
      data-testid="sync-status"
      data-status={status}
      tone={STATUS_TONE[status]}
      className="text-sm"
    >
      {STATUS_TEXT[status]}
    </Badge>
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
      <SyncMonitorContext.Provider value={monitor}>
        <DisplayNameProvider>
          <Router>
            <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
              <Link to="/" className="text-xl font-semibold tracking-tight text-slate-900">
                Goals
              </Link>
              <span className="ml-auto flex flex-wrap items-center gap-3">
                <SyncIndicator monitor={monitor} />
                <DisplayNameControl />
              </span>
            </header>
            <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
              <Routes>
                <Route path="/" element={<ProjectList />} />
                <Route path="/project/:id" element={<ProjectPage />} />
              </Routes>
            </main>
          </Router>
        </DisplayNameProvider>
      </SyncMonitorContext.Provider>
    </RepoContext.Provider>
  );
}
