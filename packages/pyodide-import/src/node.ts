import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadPyodide } from 'pyodide';
import { createPyodideImporter, type PyodideImporter } from './index';

/** Node-side importer reading from the directory produced by `scripts/fetch-assets.mjs`. */
export function createNodePyodideImporter(
  assetDir: string,
  onProgress?: (m: string) => void,
): Promise<PyodideImporter> {
  const dir = assetDir.endsWith('/') ? assetDir : `${assetDir}/`;
  return createPyodideImporter({
    loadPyodide,
    indexURL: dir,
    readAsset: async (p) => new Uint8Array(await readFile(join(dir, p))),
    onProgress,
  });
}
