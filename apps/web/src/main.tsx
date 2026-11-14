import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Repo } from '@automerge/automerge-repo';
import { IndexedDBStorageAdapter } from '@automerge/automerge-repo-storage-indexeddb';
import { App } from './App';
import { installTestHook } from './lib/testHook';
import './index.css';

// Local-first: documents live in IndexedDB. The network adapter arrives with sync (issue 11).
const repo = new Repo({ storage: new IndexedDBStorageAdapter('lf-local') });
if (import.meta.env.DEV) installTestHook(repo);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App repo={repo} />
  </StrictMode>,
);
