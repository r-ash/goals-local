# 06 — Drag-to-edit chart for PrEP coverage

Status: done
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

- [x] Component tests (jsdom, synthetic pointer events):
  - Dragging a free point calls `onSetEdit` once on release, with values matching `reshapeSeries`.
  - A history point and a manually locked point cannot be dragged.
  - A padlock toggle changes the state and `aria-pressed`.
  - Right-click toggles a lock.
  - ArrowUp changes the value by 0.5% and `L` toggles the lock.
  - Escape cancels a drag.
- [x] Playwright with real mouse drags on the fixture:
  - Lock 2027 after dragging it up, then drag 2030 up.
  - Open Values: 2028–2029 lie strictly between the 2027 and 2030 values; 2025–2026 are unchanged; years after 2030 equal the 2030 value.
  - Reload: the Edit and the lock both persist.
  - The Edit makes Results Out of date, and running the Scenario changes new infections.
- [x] Screenshots committed and reviewed. The three point states must be clearly distinguishable; check this explicitly in the screenshot review.
- [x] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass.

## Comments

- Built `SeriesDragChart` (`apps/web/src/components/SeriesDragChart.tsx`): custom SVG, pointer events with `setPointerCapture`, History band, dashed Baseline, three point states (small grey dot = History, solid accent dot = locked by you, hollow accent circle = free) with a legend, padlock row (History padlocks are non-button `role=img` "2023: history, cannot be edited"; others are `aria-pressed` buttons "Lock 2028" / "Unlock 2027"), right-click and 500 ms touch long-press to toggle, roving-tabindex keyboard (ArrowUp/Down 0.5%, Shift 5%, Left/Right move focus, `L` locks), tooltip, live preview, one save on release (no save if the value did not change), Escape cancels, y-axis frozen at pointer-down.
- Wired into `PrepCoverageEditor` (props `projectId`, `scenarioId`, `colour` from ProjectPage; locks come from `useLocks`). Toolbar (reach helper, Revert) stays above the chart with the hint "This helper and the Values table ignore your locked years." ConflictPanel stays above. The year table is in a native `<details data-testid="values-details">` titled "Values", closed by default.
- Decisions: (1) added a small "Full 0-100% scale" checkbox. With the PRD's auto-zoom (max(10%, 1.2 x series max)) a drag cannot go above the axis top, so large scale-ups need either repeated drags or this toggle. (2) I changed the PrEP coverage editor layout: the series list is now a 3-column grid above the editor, and the editor/chart gets the full width. With the old 2-column layout the chart was about 500 px wide, too tight for 41 year points. (3) The grabbed point keeps its offset from the pointer so it does not jump. (4) Year points use `aria-label="Point 2028"` so they never collide with the existing `Coverage 2028` input labels the e2e tests use. (5) The chart has `min-width: 560px` inside an `overflow-x-auto` wrapper for narrow screens.
- ART coverage editor is not touched (a later issue).
- Tests: `SeriesDragChart.test.tsx` (11 tests: drag/reshape match, locks respected, click no-op, history + locked not draggable, Escape, padlock aria-pressed, right-click, long-press, keyboard, keyboard on locked, legend), 1 new `PrepCoverageEditor` test. E2E `e2e/drag-chart.spec.ts` with real mouse drags on SouthAfrica (base year 2025): drags 2027 up and right-click locks it, tries to drag it (no change), drags 2030 up, opens Values and checks 2026 and 2027 unchanged, 2028-2029 strictly between, later years equal 2030; Out of date then Run changes the Impact; reload keeps Edit and lock; keyboard ArrowUp saves; Revert clears the lock. Existing `prep-editor.spec.ts` now opens Values before typing in the table (UI moved, assertions unchanged). The e2e helper waits for the chart to settle before each drag because the axis rescales after each saved Edit (found two flaky runs without it).
- Visual self-check: screenshots `screenshots/06-drag-chart-1440x900.png` and `-1024x768.png` (SouthAfrica, two Scenarios, one Edit, 2027 locked). Checked: the three states are clearly distinct (small grey dot in the grey History band; solid red dot at 2027; hollow red circles elsewhere; locked padlock is red and filled vs faint grey open padlocks); legend explains all three plus Baseline; no overlap of tooltip and axis; no horizontal page scroll. First pass at 1440 showed the chart clipped at 2050 and padlocks overlapping, which led to the full-width layout, smaller padlocks, and a lower min-width. Known: at 1024 px axis text renders small (about 8 px) because the SVG scales down; acceptable for the PoC.
- `pnpm lint`, `pnpm test`, and `pnpm e2e` pass (see final e2e result in the commit).
