import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { createAppRepo } from './lib/repo';
import { installTestHook } from './lib/testHook';
import './index.css';

// Local-first: documents live in IndexedDB; the WebSocket adapter syncs when a server is reachable.
const repo = createAppRepo();
if (import.meta.env.DEV) installTestHook(repo);

// PWA: precached app shell + WASM so a cold load works offline (production builds only).
if (import.meta.env.PROD) registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App repo={repo} />
  </StrictMode>,
);
