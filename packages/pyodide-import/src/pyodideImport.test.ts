import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeBaseline, type Baseline } from '@lf-local/domain';
import { PjnzImportError, type PyodideImporter } from './index';
import { createNodePyodideImporter } from './node';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = resolve(here, '..');
const assetDir = join(pkgDir, 'assets');
const repo = resolve(pkgDir, '../..');
const sa = join(repo, 'fixtures/pjnz/SouthAfrica.PJNZ');
const serverBaseline = join(repo, 'fixtures/reference/SouthAfrica.baseline.gz');

// The asset directory is gitignored; build it on first use. If that needs the network and there
// is none, skip (not fail) rather than break an offline `pnpm test`.
let available = existsSync(join(assetDir, 'manifest.json'));
if (!available) {
  try {
    execFileSync('node', [join(pkgDir, 'scripts/fetch-assets.mjs'), assetDir], {
      stdio: 'inherit',
    });
    available = true;
  } catch {
    console.warn('pyodide-import: could not assemble Pyodide assets (offline?); skipping tests');
  }
}

describe.skipIf(!available)('Pyodide PJNZ import (in-process, no server)', () => {
  let importer: PyodideImporter;
  const timings: Record<string, number> = {};

  beforeAll(async () => {
    const t0 = performance.now();
    importer = await createNodePyodideImporter(assetDir);
    timings.setupMs = performance.now() - t0;
  }, 300_000);

  it('imports SouthAfrica to the same Baseline as the server importer', async () => {
    const t0 = performance.now();
    const bytes = await importer.importPjnz(new Uint8Array(readFileSync(sa)), 'SouthAfrica.PJNZ');
    timings.importMs = performance.now() - t0;
    console.log(`pyodide import timings (ms): ${JSON.stringify(timings)}`);

    const mine = decodeBaseline(bytes);
    const server = decodeBaseline(new Uint8Array(readFileSync(serverBaseline)));
    const meta = (b: Baseline) => {
      const m: Record<string, unknown> = { ...b.metadata };
      // Differ by design: when it ran, and which native packages were installed.
      delete m.importedAt;
      delete m.importerVersions;
      return m;
    };
    expect(meta(mine)).toEqual(meta(server));
    expectParamsEqual(mine, server);
  }, 300_000);

  it('rejects a file that is not a PJNZ with a readable message', async () => {
    await expect(importer.importPjnz(new TextEncoder().encode('hello'), 'x.PJNZ')).rejects.toThrow(
      PjnzImportError,
    );
    await expect(importer.importPjnz(new TextEncoder().encode('hello'), 'x.PJNZ')).rejects.toThrow(
      /not a PJNZ/,
    );
  });
});

function expectParamsEqual(a: Baseline, b: Baseline) {
  expect(Object.keys(a.params).sort()).toEqual(Object.keys(b.params).sort());
  for (const k of Object.keys(b.params)) {
    expect(a.params[k], `param ${k}`).toEqual(b.params[k]);
  }
}
