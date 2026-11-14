# 08 — PrEP coverage editor (and the shared Edit machinery)

Status: ready-for-agent
Blocked by: 07

## What to build

- `packages/domain`: Input series catalogue entry for PrEP coverage (keys, labels, sex × Risk group, female MSM groups excluded), read series from Baseline, apply Edit into params, validate (0–1, history years equal Baseline).
- Shared Edit operations: set Edit (always assigns a whole new value — ADR-0002), revert to Baseline (delete key), list edited series. Store `editedBy` (display name; use a placeholder until issue 11 adds names) and `editedAt`.
- Editor UI in the Scenario view: choose Intervention (PrEP coverage) → grid of series (sex × Risk group) showing current 2030 value and an "edited" marker → selected series year table (years ≤ Goals base year read-only/greyed, after it editable, shown as %) + "Reach X% by year Y" helper (linear from base-year value, hold after Y) + Revert.
- Warning on series where coverage > 0 but the PrEP product mix for that sex × Risk group is all zero (PrEP has no effect).
- Editing makes that Scenario's Results Out of date.

## Acceptance criteria

- [ ] Unit tests: series extraction, Edit application into `prep_cov`, helper interpolation, validation.
- [ ] Unit test: setting an Edit replaces the whole series object (no per-year mutation in Automerge).
- [ ] Playwright on the demo fixture: duplicate first Scenario → set a PrEP scale-up via the helper → Run both → new infections lower in the edited Scenario after the base year; Impact shows infections averted > 0.
- [ ] Playwright: reload → Edit persisted; Revert → series back to Baseline.

## Comments
