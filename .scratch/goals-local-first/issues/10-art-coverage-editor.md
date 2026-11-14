# 10 — ART coverage editor

Status: ready-for-agent
Blocked by: 08

## What to build

- Catalogue entry: one Input series per sex for adult (15+) ART coverage, backed by `art15plus_num` + `art15plus_isperc` (PRD table). Baseline years with `isperc == 0` displayed as numbers (read-only); editable years after the Goals base year as % coverage. Applying an Edit writes fractions into `art15plus_num` and sets `art15plus_isperc = 1` for edited years.
- If the Baseline's `art_entry_option != 0`, show the editor as unavailable with an explanation (don't silently do nothing).
- Same editor shell, helper ("reach X% by year Y") and Revert as issue 08.

## Acceptance criteria

- [ ] Unit tests: extraction, application (incl. isperc flip), validation, unavailable case.
- [ ] Playwright on the demo fixture: lower female ART coverage to 60% by 2030 in a Scenario → Run → Number on ART lower and AIDS deaths higher than the first Scenario after the base year.

## Comments
