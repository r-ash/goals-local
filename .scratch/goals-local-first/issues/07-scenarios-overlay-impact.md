# 07 — Scenarios: manage, overlay, Reference Scenario, Impact

Status: done
Blocked by: 06

## What to build

- Scenario list in the Project page: create (empty Edits), duplicate (copies Edits), rename, delete (not the last one; confirm in-page — `confirm()` is fine in normal browsers but prefer an in-page confirm), reorder optional.
- Charts overlay all Scenarios that have Results, one consistent colour per Scenario, legend with Out-of-date markers, toggle Scenario visibility.
- **Reference Scenario** selector (defaults to first Scenario; stored in the Project doc).
- **Impact table**: for each non-reference Scenario, infections averted and AIDS deaths averted over 2026–2030 and 2026–final year (PRD formula); blank/flagged when either side's Results are missing or Out of date.

## Acceptance criteria

- [ ] Unit tests: Impact calculation (incl. clipping to final year, negative values when a Scenario is worse).
- [ ] Playwright: create second Scenario via duplicate → rename → both run → two lines per chart → Impact table row present.
- [ ] Deleting the Reference Scenario reassigns the reference to the first remaining Scenario.

## Comments

### Agent notes (issue 07)

**Built**
- `packages/domain/src/scenarios.ts`: pure draft-mutating ops `addScenario`, `duplicateScenario` (copies Edits as fresh objects, placed after source, named "<name> (copy)"), `renameScenario`, `deleteScenario` (refuses last; reassigns Reference Scenario to first remaining), `setReferenceScenario`, `effectiveReferenceId` (falls back to first Scenario if a merge leaves a dangling reference), plus `computeImpact` (Σ(R−S) over [from,to] clipped to final year; null if period empty or values missing; negative when S is worse) and `defaultImpactPeriods` (2026–2030, 2026–final).
- Web: Scenario list rows with colour swatch, Rename (inline form), Duplicate, Delete (in-page confirm, disabled for last Scenario), "Show in charts" toggle (local view state, not synced), New Scenario button, Reference Scenario selector (shown with >1 Scenario, stored in Project doc), `components/ImpactTable.tsx`.
- Impact row shows blank with a reason ("Run this Scenario", "Results out of date", "Reference Scenario has no Results/out of date") unless both sides' Results are current. Periods that start after the Project's final year are dropped (the small test fixture ends before 2026).

**Tests**: domain unit tests (Impact incl. clipping, negative, null cases; management ops), web tests (duplicate/rename/delete/reference reassignment, Impact blank-until-run), Playwright `e2e/scenarios.spec.ts` (duplicate -> rename -> run both -> two lines per chart -> Impact row -> hide -> delete Reference). Full `pnpm test`, `pnpm lint`, `pnpm e2e` (10 passed) pass.

**Notes for a human**: deleting a Scenario does not purge its local Results cache entry (harmless, orphaned). Since Edits are not yet applied by `applyScenario` (issue 08), duplicated Scenarios give identical Results/zero Impact for now.
