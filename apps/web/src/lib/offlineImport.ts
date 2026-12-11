import { UserFacingError } from './projects';
import type { OfflineImportRequest, OfflineImportResponse } from './offlineImport.worker';

/** Where the self-hosted Pyodide assets are served from (see `scripts/prepare-pyodide.mjs`). */
export function pyodideBase(): string {
  return new URL(`${import.meta.env.BASE_URL}pyodide/`, location.href).href;
}

export const PYODIDE_CACHE = 'lf-pyodide';

interface Manifest {
  files: { path: string; size: number; sha256?: string }[];
  totalBytes: number;
}

/**
 * Synthetic cache entry (never served) holding the manifest the cached files were downloaded for.
 * The files under /pyodide/ are cached CacheFirst and some have unversioned names (pyodide.asm.wasm,
 * py/importer/*.py), so this is how a newer deployment is noticed and the cache refreshed.
 */
const INSTALLED = '__installed-manifest__';

async function loadManifest(): Promise<{ text: string; manifest: Manifest } | undefined> {
  try {
    // NetworkFirst in the service worker: the deployed manifest when online, the cached one offline.
    const res = await fetch(`${pyodideBase()}manifest.json`);
    if (!res.ok) return undefined;
    const text = await res.text();
    return { text, manifest: JSON.parse(text) as Manifest };
  } catch {
    return undefined;
  }
}

async function allCached(cache: Cache, m: Manifest): Promise<boolean> {
  for (const f of m.files) if (!(await cache.match(pyodideBase() + f.path))) return false;
  return true;
}

/** True once the offline import tools for this deployment are all in the service worker cache. */
export async function offlineImportReady(): Promise<boolean> {
  try {
    const cache = await caches.open(PYODIDE_CACHE);
    const installed = await cache.match(pyodideBase() + INSTALLED);
    const current = await loadManifest();
    if (!installed || !current || (await installed.text()) !== current.text) return false;
    return await allCached(cache, current.manifest);
  } catch {
    return false;
  }
}

/**
 * Makes sure the offline import tools (~20 MB) are cached, so a Project can be created from a PJNZ
 * with no connection. Called in the background on every start of a production build: a no-op once
 * they are cached for this deployment; after a deployment that changed them, the old files are
 * dropped and the new set downloaded. Skipped on the dev server (no service worker) and when the
 * browser asks to save data.
 */
export async function installOfflineImportInBackground(): Promise<void> {
  if (import.meta.env.DEV || !('serviceWorker' in navigator) || !('caches' in window)) return;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) {
    return;
  }
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    // First visit: the new service worker claims this page shortly (clientsClaim).
    await new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
    );
  }
  if (await offlineImportReady()) return;
  const current = await loadManifest();
  if (!current) return; // not deployed here, or offline
  const base = pyodideBase();
  const cache = await caches.open(PYODIDE_CACHE);
  // Drop files from an earlier deployment (the manifest itself was just refreshed).
  for (const req of await cache.keys()) {
    if (!req.url.endsWith('/manifest.json')) await cache.delete(req);
  }
  for (const f of current.manifest.files) {
    // Through the service worker (CacheFirst), which stores each file.
    const res = await fetch(base + f.path);
    if (!res.ok) throw new Error(`Could not download ${f.path} (HTTP ${res.status})`);
    await res.arrayBuffer();
  }
  if (!(await allCached(cache, current.manifest))) {
    throw new Error('offline import tools downloaded but not cached (no active service worker?)');
  }
  await cache.put(base + INSTALLED, new Response(current.text));
}

/** The on-device import tools could not be loaded (not downloaded yet, or not deployed here). */
export class OfflineImportUnavailableError extends UserFacingError {}

let worker: Worker | undefined;
let nextId = 1;

/**
 * PJNZ -> Baseline bytes entirely on this device (Pyodide in a Web Worker, loaded lazily). This is
 * the default way to import; it rejects with `OfflineImportUnavailableError` when the tools cannot
 * be loaded, so the caller can fall back to the import service.
 */
export function importPjnzOffline(
  file: File,
  onProgress?: (message: string) => void,
): Promise<Uint8Array> {
  return file.arrayBuffer().then(
    (buf) =>
      new Promise<Uint8Array>((resolve, reject) => {
        const w = (worker ??= new Worker(new URL('./offlineImport.worker.ts', import.meta.url), {
          type: 'module',
        }));
        const id = nextId++;
        const onMessage = (e: MessageEvent<OfflineImportResponse>) => {
          const m = e.data;
          if (m.id !== id) return;
          if (m.type === 'progress') return onProgress?.(m.message);
          w.removeEventListener('message', onMessage);
          if (m.type === 'done') return resolve(m.baseline);
          reject(
            m.userFacing
              ? new UserFacingError(`This file could not be imported: ${m.message}`)
              : new OfflineImportUnavailableError(
                  `Could not reach the import service, and this device does not have the offline import tools yet. They download automatically the first time the app is opened online. (${m.message})`,
                ),
          );
        };
        w.addEventListener('message', onMessage);
        const req: OfflineImportRequest = {
          id,
          base: pyodideBase(),
          pjnz: new Uint8Array(buf),
          filename: file.name,
        };
        w.postMessage(req, [req.pjnz.buffer]);
      }),
  );
}
