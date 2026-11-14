/// <reference lib="webworker" />
// Runs the PJNZ importer (Pyodide) off the main thread. Loaded lazily, only when the user
// creates a Project while the importer service is unreachable.
import {
  createPyodideImporter,
  PjnzImportError,
  type PyodideImporter,
} from '@lf-local/pyodide-import';

export type OfflineImportRequest = {
  id: number;
  base: string;
  pjnz: Uint8Array;
  filename: string;
};
export type OfflineImportResponse =
  | { id: number; type: 'progress'; message: string }
  | { id: number; type: 'done'; baseline: Uint8Array }
  | { id: number; type: 'error'; message: string; userFacing: boolean };

let importer: Promise<PyodideImporter> | undefined;

self.onmessage = async (e: MessageEvent<OfflineImportRequest>) => {
  const { id, base, pjnz, filename } = e.data;
  const post = (m: OfflineImportResponse, transfer: Transferable[] = []) =>
    (self as unknown as Worker).postMessage(m, transfer);
  try {
    importer ??= createPyodideImporter({
      indexURL: base,
      loadPyodide: async (o) => {
        const mod = (await import(/* @vite-ignore */ `${base}pyodide.mjs`)) as {
          loadPyodide: (o: {
            indexURL: string;
          }) => ReturnType<Parameters<typeof createPyodideImporter>[0]['loadPyodide']>;
        };
        return mod.loadPyodide(o);
      },
      readAsset: async (p) => {
        const res = await fetch(base + p);
        if (!res.ok) throw new Error(`Could not load ${p} (HTTP ${res.status})`);
        return new Uint8Array(await res.arrayBuffer());
      },
      onProgress: (message) => post({ id, type: 'progress', message }),
    });
    const baseline = await (await importer).importPjnz(pjnz, filename);
    post({ id, type: 'done', baseline }, [baseline.buffer]);
  } catch (err) {
    importer = undefined; // allow a retry after a failed start
    post({
      id,
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
      userFacing: err instanceof PjnzImportError,
    });
  }
};
