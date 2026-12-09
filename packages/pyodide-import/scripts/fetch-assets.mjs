/* global process, fetch, console */
// Assembles the self-hosted Pyodide asset directory used for offline Project creation:
//   <out>/pyodide core (from the npm `pyodide` package), the Pyodide-built wheels the importer needs
//   (numpy, pydantic, ... from the Pyodide CDN, checked against pyodide-lock.json sha256),
//   the pinned pure-Python wheels in wheels.json (from PyPI, sha256 checked),
//   the importer's Python sources (services/importer/src/importer, the same code the server runs)
//   plus py/azure_stubs.py, and manifest.json listing every file (used to prefetch for offline use).
// Files in <out> that are no longer part of the set are deleted.
//
// The Avenir wheels are installed with deps=false, so only what a PJNZ import actually imports is
// shipped. Deliberately left out (their declared dependencies, unused on the import path):
//   scipy (AvenirCommon BayesianCalibrator), pandas (SpectrumCommon EPP readers), and
//   azure-storage-blob/azure-core with cryptography, cffi, requests, isodate (blob storage, which
//   is imported at module load: py/azure_stubs.py stands in for it).
// Usage: node scripts/fetch-assets.mjs <outDir>
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = resolve(here, '..');
const out = resolve(process.argv[2] ?? join(pkgDir, 'assets'));
const require = createRequire(import.meta.url);
const pyodideDir = dirname(require.resolve('pyodide/package.json'));
const pyodideVersion = JSON.parse(readFileSync(join(pyodideDir, 'package.json'), 'utf8')).version;
const CDN = `https://cdn.jsdelivr.net/pyodide/v${pyodideVersion}/full/`;

/** Packages we ask Pyodide to load itself (their dependency closure comes from the lockfile). */
export const BUILTIN_PACKAGES = ['micropip', 'numpy', 'pydantic', 'ujson', 'typing-extensions'];
const CORE = [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
];
const PY_SOURCES = ['__init__.py', 'baseline.py', 'pjnz.py', 'goals_ss.py', 'versions.py'];
/** Pyodide-only Python modules from this package's py/ directory. */
const PY_STUBS = ['azure_stubs.py'];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
mkdirSync(out, { recursive: true });
mkdirSync(join(out, 'py', 'importer'), { recursive: true });

async function download(url, dest, expectedSha) {
  if (existsSync(dest) && (!expectedSha || sha256(readFileSync(dest)) === expectedSha)) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (expectedSha && sha256(buf) !== expectedSha) throw new Error(`sha256 mismatch for ${url}`);
  writeFileSync(dest, buf);
}

const files = [];
// sha256 per file: any content change (even to an unversioned name like py/importer/pjnz.py)
// changes the manifest, which is how the web app knows to refresh its cached copy.
const add = (rel) =>
  files.push({
    path: rel,
    size: statSync(join(out, rel)).size,
    sha256: sha256(readFileSync(join(out, rel))),
  });

for (const f of CORE) {
  copyFileSync(join(pyodideDir, f), join(out, f));
  add(f);
}
const lock = JSON.parse(readFileSync(join(out, 'pyodide-lock.json'), 'utf8'));
const closure = new Set();
const visit = (name) => {
  const key = name.toLowerCase().replace(/_/g, '-');
  const p = lock.packages[key] ?? lock.packages[name];
  if (!p) throw new Error(`package ${name} not in pyodide-lock.json`);
  if (closure.has(p)) return;
  closure.add(p);
  for (const d of p.depends ?? []) visit(d);
};
BUILTIN_PACKAGES.forEach(visit);
for (const p of closure) {
  await download(CDN + p.file_name, join(out, p.file_name), p.sha256);
  add(p.file_name);
}
mkdirSync(join(out, 'wheels'), { recursive: true });
const wheels = JSON.parse(readFileSync(join(pkgDir, 'wheels.json'), 'utf8'));
for (const w of wheels) {
  await download(w.url, join(out, 'wheels', w.file), w.sha256);
  add(`wheels/${w.file}`);
}
for (const f of PY_SOURCES) {
  copyFileSync(
    resolve(pkgDir, '../../services/importer/src/importer', f),
    join(out, 'py', 'importer', f),
  );
  add(`py/importer/${f}`);
}
for (const f of PY_STUBS) {
  copyFileSync(join(pkgDir, 'py', f), join(out, 'py', f));
  add(`py/${f}`);
}

// Drop anything left over from an earlier, larger asset set.
const keep = new Set([...files.map((f) => f.path), 'manifest.json']);
const prune = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) prune(full);
    else if (!keep.has(relative(out, full).split('\\').join('/'))) rmSync(full);
  }
};
prune(out);

const manifest = {
  pyodideVersion,
  builtinPackages: BUILTIN_PACKAGES,
  wheels: wheels.map((w) => `wheels/${w.file}`),
  // Stubs first: they must be importable before the importer runs.
  pySources: [...PY_STUBS.map((f) => `py/${f}`), ...PY_SOURCES.map((f) => `py/importer/${f}`)],
  files,
  totalBytes: files.reduce((a, f) => a + f.size, 0),
};
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(
  `pyodide assets: ${files.length} files, ${(manifest.totalBytes / 1e6).toFixed(1)} MB -> ${out}`,
);
