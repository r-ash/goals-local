# 03 — History derivation (pure)

Status: done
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

### Agent notes (issue 03)

- Built `apps/web/src/lib/history.ts` (pure; Automerge is a web dependency, not domain's): `deriveHistory(doc, baselineReader?) -> HistoryEntry[]` newest first, `collapseEntries`, `summariseEdit`. Also `seriesLabel(key)` in domain `inputSeries.ts` (e.g. "PrEP coverage · Female · High-risk heterosexual"), unit-tested.
- Method: `getAllChanges` + `decodeChange`; per change `A.diff(doc, deps, [hash])` (paths decide what was touched), then `A.view` before/after to classify (added/deleted/renamed/edit set/revert, reference, project rename). Entries are time-sorted (ms; Automerge's default change time is seconds, normalised), ties by causal depth then hash. Kinds: all ten in the issue; `conflict-resolved`, `scenario-duplicated` come from the message action hint; first change = `project-created`.
- Decisions: the Baseline is a separate doc, so `deriveHistory` takes an optional `baselineReader(seriesKey)` to supply "before" for a first Edit (null without it; the summary then reads e.g. "2030: 40%"). Deleting the Reference Scenario's automatic reference reassignment does not make a separate `reference-changed` entry. Only `edit-set` entries collapse (same author + Scenario + series, <5 min between consecutive entries, adjacent in the time-ordered list). Product-mix summaries name the Product ("2030 Daily oral: 60% → 20%"). Memoised by heads (last result only). Entries carry `count` (changes folded in).
- Tests (`history.test.ts`, 17): every entry kind, label and "2030: 12% → 40%" summary, multi-entry change, 20 quick changes -> 1 entry (before/after correct), second author splits, >5 min gap splits, different series splits, merged diverged copies (both authors, merge-direction independent), legacy no-message -> Unknown / Edit `editedBy`, memoisation, 500-change perf.
- Measurement: 500 changes, alternating authors (worst case, 500 uncollapsed entries): **~270 ms** on this laptop in vitest (target 300 ms). It is close, so issue 04 should derive lazily when the blade opens (as the PRD says); if it ever matters, the cost is dominated by 2 `A.view` calls per change and could be cached incrementally by change hash.
- `pnpm test` and `pnpm lint` pass. No UI changed, so no screenshots or e2e run.
