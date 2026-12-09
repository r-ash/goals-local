import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { createAppRepo } from './lib/repo';
import { installTestHook } from './lib/testHook';
import { installOfflineImportInBackground } from './lib/offlineImport';
import './index.css';

// Local-first: documents live in IndexedDB; the WebSocket adapter syncs when a server is reachable.
const repo = createAppRepo();
if (import.meta.env.DEV) installTestHook(repo);

// PWA: precached app shell + WASM so a cold load works offline (production builds only).
// Then cache the offline PJNZ import tools in the background, so Projects can be created offline.
if (import.meta.env.PROD) {
  registerSW({ immediate: true });
  installOfflineImportInBackground().catch((e: unknown) =>
    console.warn('Offline import tools not cached:', e),
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App repo={repo} />
  </StrictMode>,
);
