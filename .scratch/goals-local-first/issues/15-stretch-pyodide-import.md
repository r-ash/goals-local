# 15 — STRETCH: offline Project creation via Pyodide import

Status: ready-for-agent
Blocked by: 05

## What to build

Spike moving the "PJNZ bytes → Baseline" boundary into the browser (ADR-0003 says it should be possible): load Pyodide in a worker, `micropip` install the pinned pure-Python wheels (`avenir-common`, `avenir-spectrum-common`, `avenir-spectrum-import-pjnz` and their deps), import a PJNZ entirely client-side, produce identical Baseline bytes to the server importer.

- If it works: offer "Create Project offline" when the importer is unreachable (lazy-load Pyodide only then), cache its assets for offline use.
- If a dependency won't load, document exactly which and why, set `Status: ready-for-human`. Don't spend the rest of the weekend here.

## Acceptance criteria

- [ ] Node or Playwright test: Pyodide import of SouthAfrica produces Baseline bytes equal (after decode) to the server importer's.
- [ ] Download size and import time recorded in `## Comments`.

## Comments
