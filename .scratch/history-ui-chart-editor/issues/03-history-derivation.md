# 03 — History derivation (pure)

Status: ready-for-agent
Blocked by: 02

## What to build

See PRD section A.

- A pure module, `deriveHistory(doc) -> HistoryEntry[]`, newest first. It works from an Automerge Project doc.
- **Walking the changes:** go through the changes in causal order (`getAllChanges`/`decodeChange`, or `topoHistoryTraversal` + `inspectChange`). For each one, diff its parents' heads against its own (`Automerge.diff`, `view`). Classify the patches into entry kinds:
  - `edit-set`, `edit-revert`, `conflict-resolved` (via the message action hint),
  - `scenario-added`, `scenario-duplicated` (hint), `scenario-renamed`, `scenario-deleted`,
  - `reference-changed`, `project-renamed`, `project-created`.
  - A single change that touches several things yields several entries.
- **Each entry has:**
  - `author`: from the message; else the Edit's `editedBy` for Edit changes; else `"Unknown"`.
  - `time` (device clock), `scenarioId`, and the Scenario name at that time (the last known name for deleted Scenarios).
  - For Edit entries: `seriesKey`, a human series label (reuse the existing series labels), `before` and `after` values (Baseline or Edit values, computed via `view`), and a changed-years summary giving the year with the largest absolute change.
- **Collapsing:** adjacent entries with the same author, Scenario and series, less than 5 minutes apart, collapse. Earliest `before`, latest `after`, latest time.
- **Concurrent changes:** changes from two Collaborators made at the same time both appear, ordered by time, then by hash for stability.
- **Memoization:** memoize by heads.
- **Speed:** measure derivation for a doc with 500 changes.

## Acceptance criteria

- [ ] Unit tests with real Automerge docs, one per entry kind, including the series label and the "2030: 12% → 40%" summary for an Edit.
- [ ] Unit test for collapsing: 20 quick changes to one series by one author make 1 entry with the correct `before`/`after`; a change by a second author in between splits it; a gap over 5 minutes splits it.
- [ ] Unit test: merging two diverged copies (as sync or a Project file import would) yields entries from both authors.
- [ ] Unit test: legacy changes with no message give author `Unknown`, or the Edit's `editedBy`.
- [ ] A 500-change derivation time is recorded in Comments (target under 300 ms). If it's slower, implement an incremental or cached approach.
- [ ] Full `pnpm test` and `pnpm lint` pass.

## Comments
