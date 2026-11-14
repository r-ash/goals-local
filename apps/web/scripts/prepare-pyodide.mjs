/* global console */
// Makes the Pyodide assets (offline PJNZ import) available under public/pyodide for dev/build.
// They are large and gitignored: assembled by packages/pyodide-import/scripts/fetch-assets.mjs.
// Never fatal: without them the "Create Project offline" feature is simply not offered.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../../../packages/pyodide-import/assets');
const dest = resolve(here, '../public/pyodide');
try {
  if (!existsSync(join(src, 'manifest.json'))) {
    execFileSync('node', [resolve(src, '../scripts/fetch-assets.mjs'), src], { stdio: 'inherit' });
  }
  if (!existsSync(join(dest, 'manifest.json'))) {
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    cpSync(src, dest, { recursive: true });
  }
} catch (e) {
  console.warn(`prepare-pyodide: skipped (${e instanceof Error ? e.message : e})`);
}
