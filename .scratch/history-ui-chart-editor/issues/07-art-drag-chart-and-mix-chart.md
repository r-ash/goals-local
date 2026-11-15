# 07 — ART coverage drag chart + PrEP product mix stacked chart

Status: ready-for-agent
Blocked by: 06

## What to build

See PRD section D, "ART coverage", and the product mix chart.

- **ART coverage editor** uses `SeriesDragChart`:
  - Plot only history years that hold a coverage. Leave a gap and show the note for history years given as numbers.
  - The editable range starts from `artEditableBaseline`.
  - `leftAnchorAtBase` follows the `reachArtTarget` rule.
  - When `artCoverageAvailable` is false, keep the existing explanation and show no chart.
- **PrEP product mix editor:** add a read-only stacked-area chart of Product shares by year for the selected series. Use Recharts AreaChart with stackOffset `expand` (or equivalent), years from 2010 to final, and a legend with Product names. Editing stays in the table and helpers.

## Acceptance criteria

- [ ] Component tests: the ART chart omits number-valued history years and shows the note; dragging ART saves a valid coverage Edit using the base-year anchor rule; the unavailable case shows the explanation and no chart.
- [ ] Component test: the mix chart renders one area per Product with non-zero share and updates when the mix Edit changes.
- [ ] Playwright: drag ART 2030 up on the demo fixture; the Values table shows the ramp, and Run changes number on ART.
- [ ] Screenshots committed and reviewed.
- [ ] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass.

## Comments
