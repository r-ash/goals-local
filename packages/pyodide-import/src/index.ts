/**
 * Offline Project creation: "PJNZ bytes -> Baseline bytes" running entirely in Pyodide, using the
 * very same Python importer code as the server (`services/importer/src/importer`) on top of the
 * pinned Avenir wheels. See `scripts/fetch-assets.mjs` for how the asset directory is assembled.
 *
 * This module is environment-agnostic: the caller supplies `loadPyodide` and an asset reader
 * (fs in Node, fetch in a browser worker), so it can run in either.
 */
import type { PyodideInterface } from 'pyodide';

export interface AssetManifest {
  pyodideVersion: string;
  builtinPackages: string[];
  wheels: string[];
  pySources: string[];
  files: { path: string; size: number; sha256: string }[];
  totalBytes: number;
}

export interface PyodideImporterOptions {
  /** Pyodide's `loadPyodide`, given the base URL/dir the core + builtin wheels are served from. */
  loadPyodide: (options: { indexURL: string }) => Promise<PyodideInterface>;
  /** Base URL (browser) or directory (Node) of the asset directory, ending in a slash. */
  indexURL: string;
  /** Reads a file relative to the asset directory (e.g. `wheels/loguru-0.8.0-py3-none-any.whl`). */
  readAsset: (path: string) => Promise<Uint8Array>;
  onProgress?: (message: string) => void;
}

export interface PyodideImporter {
  /** PJNZ bytes -> gzipped Baseline bytes (identical format to the server's `/import`). */
  importPjnz(pjnz: Uint8Array, filename: string): Promise<Uint8Array>;
}

/** Thrown for problems with the PJNZ itself (not a Goals PJNZ, unreadable, ...). */
export class PjnzImportError extends Error {}

const RUN_IMPORT = `
import sys
import azure_stubs  # before any Avenir module: they import azure blob storage at load
from importer.baseline import encode_baseline
from importer.pjnz import ImportFailure, import_pjnz_bytes

def run_import(data, filename):
    try:
        return encode_baseline(import_pjnz_bytes(bytes(data), filename)), None
    except ImportFailure as e:
        return None, str(e)
`;

export async function createPyodideImporter(
  opts: PyodideImporterOptions,
): Promise<PyodideImporter> {
  const say = opts.onProgress ?? (() => {});
  const manifest = JSON.parse(
    new TextDecoder().decode(await opts.readAsset('manifest.json')),
  ) as AssetManifest;

  say('Starting Python');
  const py = await opts.loadPyodide({ indexURL: opts.indexURL });
  say('Loading Python libraries');
  await py.loadPackage(manifest.builtinPackages);

  say('Installing the PJNZ importer');
  py.FS.mkdirTree('/tmp/wheels');
  const mp = py.pyimport('micropip');
  for (const wheel of manifest.wheels) {
    const local = `/tmp/wheels/${wheel.split('/').pop()}`;
    py.FS.writeFile(local, await opts.readAsset(wheel));
    // deps=false: we ship only what a PJNZ import imports (see scripts/fetch-assets.mjs).
    await mp.install.callKwargs(`emfs:${local}`, { deps: false });
  }
  for (const src of manifest.pySources) {
    const dest = `/home/pyodide/${src.replace(/^py\//, '')}`;
    py.FS.mkdirTree(dest.slice(0, dest.lastIndexOf('/')));
    py.FS.writeFile(dest, await opts.readAsset(src));
  }
  py.runPython(`import sys\nsys.path.insert(0, '/home/pyodide')\n${RUN_IMPORT}`);
  const runImport = py.globals.get('run_import');
  say('Ready');

  return {
    async importPjnz(pjnz, filename) {
      const proxy = py.toPy(pjnz);
      let result;
      try {
        result = runImport(proxy, filename);
      } finally {
        proxy.destroy?.();
      }
      const [bytes, error] = result.toJs() as [Uint8Array | undefined, string | null];
      result.destroy?.();
      if (error) throw new PjnzImportError(error);
      if (!bytes) throw new Error('The offline importer returned nothing.');
      return new Uint8Array(bytes);
    },
  };
}
