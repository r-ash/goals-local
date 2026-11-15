# 06 — Drag-to-edit chart for PrEP coverage

Status: ready-for-agent
Blocked by: 01, 05

## What to build

See PRD section D.

- A reusable `SeriesDragChart` component: custom SVG with pointer events and `setPointerCapture`. Features:
  - History band, Baseline dashed line, Scenario line and points.
  - Three visual point states with a legend, and the padlock row.
  - Right-click and long-press to toggle a lock; browser context menu suppressed on points.
  - Keyboard: arrows, Shift+arrows, `L`.
  - Tooltip, live preview during a drag, one save on release, Escape cancels.
  - Fixed y-scale during a drag.
- **Use in the PrEP coverage editor:**
  - Toolbar with the reach helper and Revert, plus the one-line hint that the helper and table ignore manual locks.
  - The chart.
  - A collapsible "Values" section with the existing table, closed by default.
  - The ConflictPanel stays above the chart.

## Acceptance criteria

- [ ] Component tests (jsdom, synthetic pointer events):
  - Dragging a free point calls `onSetEdit` once on release, with values matching `reshapeSeries`.
  - A history point and a manually locked point cannot be dragged.
  - A padlock toggle changes the state and `aria-pressed`.
  - Right-click toggles a lock.
  - ArrowUp changes the value by 0.5% and `L` toggles the lock.
  - Escape cancels a drag.
- [ ] Playwright with real mouse drags on the fixture:
  - Lock 2027 after dragging it up, then drag 2030 up.
  - Open Values: 2028–2029 lie strictly between the 2027 and 2030 values; 2025–2026 are unchanged; years after 2030 equal the 2030 value.
  - Reload: the Edit and the lock both persist.
  - The Edit makes Results Out of date, and running the Scenario changes new infections.
- [ ] Screenshots committed and reviewed. The three point states must be clearly distinguishable; check this explicitly in the screenshot review.
- [ ] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass.

## Comments
