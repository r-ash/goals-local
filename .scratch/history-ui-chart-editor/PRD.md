# PRD: History blade, clearer UI, drag-to-edit input chart

Status: ready-for-agent

## Read first

- `CONTEXT.md` is the glossary. Use its terms in UI copy and code: **History**, **History entry**, **Locked year**, **Collaborator**, **Edit**, **Input series**, **Scenario**, **Goals base year**.
- `docs/adr/*.md`, especially ADR-0002 (whole-series Edits, immutable Baseline).
- `docs/architecture.md` is the current architecture: layers, storage, sync, charts.
- `.scratch/goals-local-first/PRD.md` and its issues describe what already exists. Its "Engineering standards" still apply.

## Problem

The PoC works, but:

1. Collaborators can't see what changed in a Project, when, or who did it.
2. The Project page is one long column. Each Scenario row has about 8 text buttons side by side, so it's hard to scan.
3. Inputs can only be edited by typing numbers or using the "reach X% by year Y" helper. There is no visual way to shape a scale-up curve.

## Goals

### A. History blade (view only)

- A **History** icon button in the Project header opens a blade, a right-hand slide-over panel, listing the Project's **History entries**, newest first.
- **What an entry looks like:** one row per meaningful change, in plain domain language. It covers every Project change:
  - Edit set or changed on an Input series. Example: *wandering_wombat set PrEP coverage · Female · High-risk heterosexual in "Scale-up"*. Include a short summary such as "2030: 12% → 40%", using the year with the largest absolute change.
  - Edit reverted to Baseline.
  - Conflict resolved.
  - Scenario added, renamed, duplicated (if detectable; otherwise "added") or deleted.
  - Reference Scenario changed.
  - Project renamed or created.
  - Changes that came from a Project file import or from sync are listed like any other change, under their author.
- **Collapsing:** changes by the same author to the same Input series of the same Scenario, less than 5 minutes apart and adjacent in the list, collapse into one entry. "Before" comes from the earliest change and "after" from the latest. Dragging on the chart therefore produces one entry, not dozens.
- **Expandable rows:** an Edit entry expands to show which years changed, before → after, as a compact table of only the changed years (as percentages).
- **When:**
  - Show relative time ("3 min ago", "yesterday 14:05"), with the exact local date and time on hover.
  - Group rows under day headings.
  - Times come from the author's device clock. Say so in a small footnote: "Times come from each Collaborator's device".
- **Filter:** "All Scenarios" or one Scenario. Deleted Scenarios still appear under their last known name, marked "(deleted)".
- **Live updates:** the list updates live while open, including changes arriving by sync.
- **View only.** No undo or restore actions (the user decided this).
- **Old changes:** changes made before this feature carry no author. Show them as "Unknown", except that an Edit change may use the Edit's own `editedBy` field when present.
- **Performance:** derive History lazily, only when the blade opens, and memoize by document heads. It must stay usable at 500 changes (target under 300 ms to derive on a laptop); measure and record the time in the issue.

### B. Who: generated display names

- **First load:** on a device's first load, if no display name is stored, generate one in the form `adjective_animal`, lowercase with an underscore (e.g. `wandering_wombat`, `curious_kudu`). Use a built-in word list of about 60 adjectives × 60 animals, preferably African animals. Store it in the existing localStorage key.
- **Existing names:** a stored name is never replaced. The header control keeps showing the name and lets the user change it at any time.
- **No "Anonymous":** the generated name replaces the old `Anonymous` placeholder everywhere.
- **Author stamp:** every change a Collaborator makes to a Project doc records who made it. This includes Scenario management, conflict resolution and Project creation. It is stored in the Automerge change message as JSON, e.g. `{"v":1,"by":"wandering_wombat","action":"resolve-conflict"}`. `action` is an optional hint for things a diff can't distinguish.
  - Route all change sites through one helper so none are missed.
  - `useDocument`'s change function and `DocHandle.change` accept `{ message }`.
- **Entry descriptions:** come from diffing each change against its parents (`Automerge.diff` / `view` / `decodeChange`). Do not rely only on message hints, because older changes have none.

### C. Clearer UI (sidebar + tabs, shadcn-style)

**UI kit**

- Add Radix UI primitives and `lucide-react` icons, styled with Tailwind, shadcn-style. The component source lives in `apps/web/src/components/ui/`, covering Button, IconButton with Tooltip, DropdownMenu, Tabs, Sheet (the blade), Dialog/AlertDialog, Badge, Tooltip.
- Don't add a heavy component library (no MUI or Mantine).
- Keep the PWA precache size reasonable and record the bundle size before and after.

**Project page layout**

- **Header bar:**
  - App name, linking to the Project list.
  - Project name.
  - Icon buttons with tooltips: Share link, Download Project file, History.
  - Sync status badge.
  - Display name control: initials avatar plus name; clicking it lets you edit the name.
- **Left sidebar, Scenarios.** Each item shows:
  - Colour dot (the same colour as its chart line), name, and a "Reference" badge.
  - Results status pill: current, out of date or not run. Conflict marker if relevant.
  - Run icon button.
  - `⋯` menu: Rename, Duplicate, Set as Reference Scenario, Download as PJNZ (with the existing disabled-offline explanation), Delete. Delete uses a confirm dialog and stays disabled for the last Scenario.
  - Clicking a Scenario selects it as the one shown in the Inputs tab.
  - Below the list: "New Scenario" and "Run all out-of-date".
- **Main area, tabs:**
  - **Inputs** has sub-tabs PrEP coverage | PrEP product mix | ART coverage. Each shows the existing compact series list (sex × Risk group with current value and edited marker) next to the selected series' editor.
  - **Results** shows the Indicator charts grid. Per-Scenario show/hide toggles move here (e.g. a checkbox legend). It also has the Impact table and Download CSV (an icon button with a tooltip).
  - The page remembers the last tab per device.
- **Narrow screens:** below about 900 px wide, the sidebar stacks above the tabs. No horizontal page scroll.
- **Conflicts:** the global conflicts badge stays visible, in the header or sidebar, and still navigates to the conflicted Scenario and series.

**Project list page**

- Cards per Project.
- A primary "Import PJNZ" action (file picker; drag-and-drop is a nice-to-have) and a secondary "Open Project file".
- The offline import tools section is less prominent: a collapsible "Offline tools" panel.

**Accessibility and tests**

- Every icon button has an accessible name: an `aria-label` matching its tooltip.
- Keep the accessible names the e2e tests rely on where sensible. Where an action moves into a menu, update the e2e tests to open the menu. Never weaken an assertion just to pass.

### D. Drag-to-edit input chart (experiment)

This is for **PrEP coverage and ART coverage**. **PrEP product mix** gets a read-only stacked-area chart of Product shares over time, with editing staying in the table and helpers.

**Layout of a series editor**

1. Toolbar: the "Reach X% by year Y" helper and Revert to Baseline, as today.
2. The **drag chart**, which is the main view.
3. A collapsible **Values** section, closed by default, containing the existing exact-values year table.

**Chart**

- Custom SVG; Recharts is not required for this. Use pointer events with `setPointerCapture` so mouse, pen and touch all work. `d3-scale` is allowed but optional.
- Line plus a circle at each year. X range runs from 2010 (or the first year, if later) to the final year. Y axis is 0–100% coverage, auto-zooming to max(10%, 1.2 × the series maximum) but never above 100%. The axis must not rescale mid-drag.
- The Baseline is a faint dashed grey line behind the Scenario's line.
- A hover or drag tooltip shows the year and value.
- Values are clamped to 0–100% and rounded to 0.1%.
- **Live preview:** the drag previews live and saves **one Edit on release**, through the existing `validateEdit` / `setEdit`. Pressing Escape mid-drag cancels.

**Locked years (see CONTEXT.md)**

- **History years** (up to and including the Goals base year) are always locked.
  - Draw them inside a light grey shaded band labelled "History".
  - Points are small grey filled dots, with a grey padlock that is not a button (accessible text: "2023: history, cannot be edited").
  - They cannot be dragged.
- **Manually locked years:** solid accent-colour dot, with an accent padlock button in the padlock row (`aria-pressed="true"`, label "Unlock 2027"). They cannot be dragged until unlocked.
- **Free years:** hollow circle (white fill, accent stroke). It grows on hover with an `ns-resize` cursor. The padlock row shows a faint open-padlock button ("Lock 2028").
- A small legend explains the three states.

**How to lock**

- The **padlock row** under the x-axis has one toggle per year.
- **Shortcut:** right-click a point, or long-press it (~500 ms) on touch, to toggle its lock. Suppress the browser context menu on points.
- **Keyboard:** points are focusable (roving tabindex is fine). ArrowUp/ArrowDown changes the value by ±0.5% (±5% with Shift) using the same reshape rule. `L` toggles the lock. Each key press may save an Edit; History collapsing handles the noise.

**Locks are personal**

- Manual locks are stored on this device only, in localStorage keyed by Project id, Scenario id and series key, as a list of calendar years.
- They are not part of the Edit and are not synced (the user decided this).
- Reverting a series to Baseline clears this device's manual locks for it.
- Duplicating a Scenario does not copy locks.

**Reshape rule.** This is a pure function in `packages/domain`, unit-tested with the examples below. When free year Y is dragged to value v:

- Let L be the nearest locked year before Y. One always exists, because the Goals base year is locked. Years strictly between L and Y are linearly interpolated from value(L) to v.
- If a manually locked year R exists after Y, years strictly between Y and R are linearly interpolated from v to value(R). R and later years are unchanged.
- If there is no locked year after Y, every year after Y is set to v (scale up, then hold, matching the "reach" helper).
- Locked years never change. Y becomes v.

Worked examples (base year 2024 at 5%):

- **Example 1.** Nothing else locked; drag 2030 to 40%:
  - 2025–2029 ramp linearly from 5% to 40%.
  - 2030 and later are 40%.
- **Example 2.** 2027 locked at 20%; drag 2030 to 40%:
  - 2025–2026 are unchanged.
  - 2028–2029 ramp from 20% to 40%.
  - 2031 and later are 40%.
- **Example 3.** As example 2, plus 2035 locked at 50%; drag 2030 to 40%:
  - 2031–2034 ramp from 40% to 50%.
  - 2035 and later are unchanged.

**ART coverage**

- The Baseline may express history years as numbers of people rather than coverage (`artBaselineIsPerc`). Plot only the history years that hold a coverage. Where a history year holds a number, leave a gap and show a note: "History before YYYY is given as numbers on ART, not coverage".
- The editable range starts from `artEditableBaseline` values.
- At the base year, the left anchor value follows the same rule as `reachArtTarget`: the base-year coverage, or 0% if the base year holds a number.
- If ART coverage is unavailable for the Project (`artCoverageAvailable` is false), show the existing explanation instead of the chart.

**Other**

- The "Reach X% by year Y" helper and typing in the Values table ignore manual locks; they behave exactly as today. Document this in a one-line hint.
- Conflicts on a series still show the existing ConflictPanel above the chart.

## Non-goals

- Undo, restore or time travel from the History.
- Syncing locks.
- Drag editing for PrEP product mix.
- Accounts, server-side Project index, backups.
- A full design system or theming; no dark mode required.

## Engineering standards

These are the same as the previous PRD, plus:

- Pure logic (History derivation, collapsing, descriptions, the reshape rule, name generation) goes in `packages/domain` or an equally pure module. It gets unit tests that use real Automerge documents where relevant: `@automerge/automerge` may be a dev or test dependency of domain, or put the History derivation in `apps/web/src/lib/history.ts` with tests there.
- **Visual self-check.** Every issue that changes the UI must take Playwright screenshots at 1440×900 and 1024×768 of the screens it touched, on the Ethiopia or SouthAfrica fixture with at least two Scenarios and one Edit.
  - Save them to `.scratch/history-ui-chart-editor/screenshots/<issue>-<name>.png` and commit them.
  - Open them with the Read tool and critically check for clutter, overlap, truncation, misalignment, unclear states and walls of text buttons. Fix what you find before finishing.
  - Note what you checked in `## Comments`.
- All existing unit tests and the e2e suite must pass at the end of every issue (`pnpm test`, `pnpm lint`, `pnpm e2e`).

## Rules for agents working this PRD

1. **Never write to anything outside `/Users/rob/projects/learning/lf-local`.** `~/projects/leapfrog`, `~/projects/avenir` and `~/projects/naomi` are read-only references.
2. Use the network only for package registries (npm, PyPI) and docs. Don't push anywhere; there is no git remote.
3. Work on one issue at a time. Update the issue's `Status:` line, and append to its `## Comments` what you did, the decisions you made and anything a human should know.
4. Commit when the issue's tests pass: `git add -A && git commit` with the message `<NN>: <issue title>` and a short body, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
5. If blocked, don't thrash. Record exactly what failed (commands, errors) in `## Comments`, set `Status: ready-for-human`, commit what's useful and stop.
6. When you resolve a domain term not in `CONTEXT.md`, add it. The glossary takes terms only, no implementation detail.
7. Prefer small, deep modules with simple interfaces. Pure logic goes in `packages/domain`; side effects stay at the edges.
8. Never ask the human questions. Nobody is available until they return. Make the sensible call, and record it in `## Comments`.
9. Don't leave dev servers or other background processes running when you finish.
