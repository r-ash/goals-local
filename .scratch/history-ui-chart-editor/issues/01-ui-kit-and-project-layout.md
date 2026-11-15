# 01 — UI kit + sidebar/tabs Project layout

Status: done
Blocked by: none

## What to build

See PRD section C.

- Add the shadcn-style UI kit to `apps/web/src/components/ui/`: Radix primitives, `lucide-react` icons and Tailwind. It needs Button, IconButton with Tooltip, DropdownMenu, Tabs, Sheet, Dialog/AlertDialog and Badge.
- **Project page header:**
  - App name linking to the list.
  - Project name.
  - Icon buttons: Share link, Download Project file. Add a History placeholder icon button that is disabled with the tooltip "History (coming soon)"; issue 04 wires it up.
  - Sync badge and display name control.
- **Left Scenario sidebar.** Each item has a colour dot, name, Reference badge, status pill, conflict marker, Run icon button and a `⋯` menu with Rename, Duplicate, Set as Reference Scenario, Download as PJNZ and Delete (confirm dialog). Below the list: New Scenario and Run all out-of-date. Selecting a Scenario chooses the one shown in Inputs.
- **Main area tabs:**
  - Inputs, with sub-tabs PrEP coverage | PrEP product mix | ART coverage, each holding the existing editor.
  - Results: charts, show/hide per Scenario, Impact table, Download CSV icon button.
  - Remember the last tab per device.
- **Project list page:** cards, a primary Import PJNZ action, a secondary Open Project file, and a collapsible "Offline tools" panel.
- **Narrow screens:** below about 900 px the sidebar stacks above the tabs.
- **Tests:** update the e2e tests for the new structure (open menus and tabs where needed) without weakening assertions.

## Acceptance criteria

- [x] No Scenario row shows more than 2 visible buttons. All other Scenario actions are reachable from the `⋯` menu by keyboard (Radix default behaviour) and by mouse.
- [x] Every icon-only button has an accessible name and a tooltip.
- [x] Component tests for the Scenario sidebar item: menu actions call the right handlers; Delete asks for confirmation and is disabled for the last Scenario.
- [x] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass. Record the bundle and precache size before and after in Comments.
- [x] Screenshots of the Project list and the Project page (Inputs and Results tabs) at 1440×900 and 1024×768 are committed and reviewed per the PRD visual self-check. Fix any problems before finishing.

## Comments

### Agent notes (issue 01)

**Built**
- UI kit in `apps/web/src/components/ui/`: Button, IconButton (aria-label = tooltip text; disabled buttons get a focusable wrapper so the tooltip still shows), Tooltip, DropdownMenu, Tabs, Sheet (right-hand blade, unused until issue 04), Dialog, AlertDialog, Badge, `cn`. Deps: Radix (dropdown-menu, tabs, dialog, alert-dialog, tooltip, slot), lucide-react, clsx, tailwind-merge. Small overlay animations in `index.css`.
- Project page: header (name, years, Share link, Download Project file, History placeholder disabled "History (coming soon)", conflicts menu), left Scenario sidebar, Inputs/Results tabs, Inputs sub-tabs. Sidebar breaks to stacked below 900px (`min-[900px]` grid). Last main tab and Inputs sub-tab remembered in localStorage `lf-local:tabs`.
- Scenario row (`ScenarioSidebarItem`): colour dot + name (a visually-hidden radio inside a label selects the Scenario, so it is not a button), Run icon button, `...` menu (Rename, Duplicate, Set as Reference Scenario, Download as PJNZ, Delete). Reference badge, status pill (text unchanged: "No Results yet" / "Results up to date" / "Results out of date"), conflict count, edited-series count on a second line. Delete uses an AlertDialog ("Confirm delete"/"Keep"), disabled for the last Scenario.
- `ExportPjnzButton` became the `usePjnzExport` hook (file input + feedback live in the row so they survive the menu closing). Offline: menu item is disabled with the explanation inside the menu.
- Results tab: per-Scenario "Show in charts" checkboxes, Download CSV icon button, charts, Impact table.
- Project list: cards, primary "Import PJNZ", secondary "Open Project file", drop zone, collapsible "Offline tools" (`<details>`, auto-opens when an offline create is pending). The file inputs keep their labels ("New Project from PJNZ", "Open Project file").
- Header: sync badge + avatar/initials display name button (click to edit).
- Editors: on wide containers (container query >= 48rem) series list sits next to the detail editor; the long series list scrolls.

**Decisions**
- Selecting a Scenario = radio in the sidebar; no separate "Edit inputs" button. Default is the first Scenario. Duplicate does not auto-select the copy.
- Reference badge sits on the second line of the row so long names are not truncated. The old "Reference Scenario" select is gone (menu item instead); e2e now looks for the "Reference" badge.
- Run's aria-label stays exactly "Run" (existing tests rely on it); the row gives the Scenario context.
- Inputs tab content is kept mounted (`forceMount`) so a selected series survives visiting Results. Inputs sub-tabs unmount, so the selected series resets when switching sub-tab (acceptable for now).
- Editors are wrapped in `EditorBoundary`: the small unit-test Baseline has no prep_cov and the Inputs tab now mounts editors by default.
- Fixed while here: chart Y axis was clipping "8,000,000" (width 64 -> 84); the sr-only data tables caused horizontal scroll (wrapped in an sr-only div).
- The sentence above the editors avoids the phrase "Results out of date" because e2e/unit tests use `getByText` on it.
- Updated tests for moved UI (open the `...` menu, select Scenario radio, click Results tab); assertions unchanged in substance. New `e2e/helpers.ts`, `e2e/ui-layout.spec.ts` (<=2 visible buttons per row, accessible names on icon buttons, tab memory, stacking at 820px, no horizontal scroll at 820/400px). `LF_SCREENSHOTS=1 pnpm e2e e2e/ui-layout.spec.ts` regenerates the screenshots.
- New unit tests: `ScenarioSidebarItem.test.tsx` (menu handlers, keyboard, delete confirm / disabled for last, offline PJNZ, IconButton tooltip), App tests for menus/tabs.

**Measurements (production build)**
- Before: index JS 937.00 kB (287.07 kB gzip), CSS 12.88 kB (3.54 gzip), precache 14 entries 5280.25 KiB.
- After: index JS 1,086.20 kB (335.38 kB gzip), CSS 24.78 kB (5.64 gzip), precache 14 entries 5437.57 KiB (+157 KiB). Still a single chunk; Radix + lucide added ~150 kB.

**Visual self-check** (`.scratch/history-ui-chart-editor/screenshots/01-*.png`, 1440x900 and 1024x768: project-list, project-inputs, project-results, plus scenario-menu at 1440). Issues found and fixed: sidebar was `sticky` and drifted in full-page shots (removed); "Baseline..." truncated next to the Reference badge (badge moved to line 2); ART axis labels clipped; 9-34px horizontal overflow from sr-only tables; long series list made page very tall (now scrolls). Remaining nits: the Inputs series list is long on the left at 1440 (scrolls at 34rem); series-detail table is dense; the History icon is a greyed placeholder by design.

**Checks:** `pnpm test`, `pnpm lint`, `pnpm e2e` (24 tests) all pass; no servers left running.
