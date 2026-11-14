# 07 — Scenarios: manage, overlay, Reference Scenario, Impact

Status: ready-for-agent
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
