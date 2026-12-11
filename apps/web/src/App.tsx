import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { RepoContext } from '@automerge/automerge-repo-react-hooks';
import type { Repo } from '@automerge/automerge-repo';
import { ProjectList } from './pages/ProjectList';
import { ProjectPage } from './pages/ProjectPage';
import { DisplayNameControl, DisplayNameProvider } from './lib/displayName';
import {
  Badge,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuSwitchItem,
  DropdownMenuTrigger,
  type BadgeTone,
} from './components/ui';
import { SyncMonitor, SyncMonitorContext, type SyncStatus } from './lib/syncStatus';

const STATUS_TEXT: Record<SyncStatus, string> = {
  offline: 'Offline',
  syncing: 'Syncing',
  synced: 'Synced',
};

const STATUS_DOT: Record<SyncStatus, string> = {
  offline: 'bg-slate-400',
  syncing: 'bg-amber-500',
  synced: 'bg-green-600',
};

const STATUS_TONE: Record<SyncStatus, BadgeTone> = {
  offline: 'neutral',
  syncing: 'amber',
  synced: 'green',
};

/** What the app does right now, in the sync menu. */
function syncExplanation(status: SyncStatus, paused: boolean): { title: string; body: string } {
  if (paused)
    return {
      title: 'Offline (switched off)',
      body: 'Changes are saved on this device only. Nobody else sees them, and you do not see theirs, until you go back online. Changes will sync when you go back online.',
    };
  if (status === 'offline')
    return {
      title: 'Offline',
      body: 'The sync server cannot be reached. Keep working: changes are saved on this device and sync by themselves when the connection comes back.',
    };
  return {
    title: status === 'syncing' ? 'Online, syncing' : 'Online',
    body: 'Changes are saved on this device and synced with everyone you share a Project with.',
  };
}

function SyncIndicator({ monitor }: { monitor: SyncMonitor }) {
  const status = useSyncExternalStore(monitor.subscribe, monitor.getSnapshot);
  const paused = useSyncExternalStore(monitor.subscribe, monitor.isPaused);
  const { title, body } = syncExplanation(status, paused);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Sync status: ${STATUS_TEXT[status]}. Open sync options`}
        className="rounded-full focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
      >
        <Badge
          data-testid="sync-status"
          data-status={status}
          data-paused={paused || undefined}
          tone={STATUS_TONE[status]}
          className="cursor-pointer gap-1.5 text-sm hover:brightness-95"
        >
          <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', STATUS_DOT[status])} />
          {STATUS_TEXT[status]}
        </Badge>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80" aria-label="Sync">
        <div className="px-2 py-1.5" data-testid="sync-explanation">
          <p className="flex items-center gap-2 font-medium text-slate-900">
            <span
              aria-hidden="true"
              className={cn('h-2.5 w-2.5 rounded-full', STATUS_DOT[status])}
            />
            {title}
          </p>
          <p className="mt-1 text-slate-600">{body}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuSwitchItem checked={!paused} onCheckedChange={(on) => monitor.setPaused(!on)}>
          Online
          <span className="block text-xs text-slate-500">
            {paused ? 'Switch on to reconnect and sync' : 'Switch off to work offline'}
          </span>
        </DropdownMenuSwitchItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
