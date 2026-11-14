# 13 — Project file: export and import-with-merge

Status: ready-for-agent
Blocked by: 05 (best after 12)

## What to build

- "Download Project file": a single file (e.g. `.lfproj`) containing the saved Automerge binaries of the Project doc and its Baseline doc, plus a small header (format version, Project name, doc URLs). Must work offline.
- "Open Project file": if the Project (same doc URL) isn't local, add it; if it is, **merge** the file's changes into the local doc (Automerge merge/load incremental). Then sync as normal if online.
- Conflicts arising from a file import show exactly like synced ones (issue 12).

## Acceptance criteria

- [ ] Unit tests: export → import into empty repo reproduces the Project; import into a diverged copy merges both sides' Edits.
- [ ] Playwright: A exports; B (no server, offline) imports and sees the Project; B edits and exports; A imports B's file → A has B's Edit and its own.

## Comments
