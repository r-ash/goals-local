# 13 — Project file: export and import-with-merge

Status: done
Blocked by: 05 (best after 12)

## What to build

- "Download Project file": a single file (e.g. `.lfproj`) containing the saved Automerge binaries of the Project doc and its Baseline doc, plus a small header (format version, Project name, doc URLs). Must work offline.
- "Open Project file": if the Project (same doc URL) isn't local, add it; if it is, **merge** the file's changes into the local doc (Automerge merge/load incremental). Then sync as normal if online.
- Conflicts arising from a file import show exactly like synced ones (issue 12).

## Acceptance criteria

- [x] Unit tests: export → import into empty repo reproduces the Project; import into a diverged copy merges both sides' Edits.
- [x] Playwright: A exports; B (no server, offline) imports and sees the Project; B edits and exports; A imports B's file → A has B's Edit and its own.

## Comments

### Agent notes (issue 13)

**Built**
- `apps/web/src/lib/projectFile.ts`: `.lfproj` format = magic (8 B) | u32 header length | JSON header (format version, Project name, Project + Baseline doc URLs, byte lengths) | Project doc bytes | Baseline doc bytes (both from `repo.export`, i.e. Automerge `save`). Decoder validates magic, version, lengths and URLs and throws a user-facing error otherwise.
- Import uses `repo.import(binary, { docId })`, which does `Automerge.loadIncremental` into the doc with that id: a plain add when the Project is new, a merge when it is already local (Baseline is immutable, so merging it is a no-op). Then flush to IndexedDB, register in the local list, navigate to it. Normal sync happens afterwards if online.
- UI: "Download Project file" button on the Project page (works offline, no network), "Open Project file" input on the Project list. Conflicts from imported files show through the existing issue 12 panel (unit-tested).

**Tests**
- Unit (`projectFile.test.ts`): export -> import into empty Repo reproduces Project + Baseline; diverged copies merge both sides' Edits (and converge both directions); same-series Edits from a file yield a Conflict; invalid/truncated files rejected.
- Playwright (`e2e/project-file.spec.ts`): A exports; B offline (no server) imports, sees A's Edit, edits another series and exports; A (with its own newer Edit) imports B's file: has both, no duplicate Project in the list.
- Full `pnpm test`, `pnpm lint`, `pnpm e2e` (19) pass.

**For a human**
- Project files contain full Automerge history, so they grow with edits; the Baseline dominates size.
- Importing a file never removes local changes; there is no "replace" mode.
