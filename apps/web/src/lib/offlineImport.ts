import { UserFacingError } from './projects';
import type { OfflineImportRequest, OfflineImportResponse } from './offlineImport.worker';

/** Where the self-hosted Pyodide assets are served from (see `scripts/prepare-pyodide.mjs`). */
export function pyodideBase(): string {
  return new URL(`${import.meta.env.BASE_URL}pyodide/`, location.href).href;
}

export const PYODIDE_CACHE = 'lf-pyodide';

interface Manifest {
  files: { path: string; size: number }[];
  totalBytes: number;
}

async function loadManifest(): Promise<Manifest | undefined> {
  try {
    const res = await fetch(`${pyodideBase()}manifest.json`);
    if (!res.ok) return undefined;
    return (await res.json()) as Manifest;
  } catch {
    return undefined;
  }
}

/** Download size of the offline import tools in bytes (undefined if not deployed / unreachable). */
export async function offlineImportSize(): Promise<number | undefined> {
  return (await loadManifest())?.totalBytes;
}

/** True once every offline-import asset is in the service worker's cache. */
export async function offlineImportReady(): Promise<boolean> {
  try {
    const cache = await caches.open(PYODIDE_CACHE);
    const manifest = await cache.match(`${pyodideBase()}manifest.json`);
    if (!manifest) return false;
    const m = (await manifest.json()) as Manifest;
    for (const f of m.files) if (!(await cache.match(pyodideBase() + f.path))) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Downloads every offline-import asset while online. The service worker caches `/pyodide/*`
 * (CacheFirst), so after this the importer works with no connection.
 */
export async function downloadOfflineImport(
  onProgress?: (doneBytes: number, totalBytes: number) => void,
): Promise<void> {
  const base = pyodideBase();
  const manifest = await loadManifest();
  if (!manifest) throw new UserFacingError('The offline import tools are not available here.');
  let done = 0;
  for (const f of [{ path: 'manifest.json', size: 0 }, ...manifest.files]) {
    const res = await fetch(base + f.path);
    if (!res.ok) throw new UserFacingError(`Could not download ${f.path} (HTTP ${res.status}).`);
    await res.arrayBuffer();
    done += f.size;
    onProgress?.(done, manifest.totalBytes);
  }
  // Without a controlling service worker nothing was cached (e.g. the dev server).
  if (!(await offlineImportReady())) {
    throw new UserFacingError(
      import.meta.env.DEV
        ? 'Offline tools cannot be saved on the dev server (it has no service worker). Run `pnpm offline` and use http://localhost:4173 instead.'
        : 'The files were downloaded but could not be saved for offline use: no service worker is active on this page (e.g. a private window that blocks them).',
    );
  }
}

let worker: Worker | undefined;
let nextId = 1;

/** PJNZ -> Baseline bytes entirely on this device (Pyodide in a Web Worker, loaded lazily). */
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
            new UserFacingError(
              m.userFacing
                ? `This file could not be imported: ${m.message}`
                : `The offline importer could not start. It needs its tools downloaded once while online (${m.message}).`,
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
