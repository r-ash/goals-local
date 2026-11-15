# 01 — UI kit + sidebar/tabs Project layout

Status: ready-for-agent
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

- [ ] No Scenario row shows more than 2 visible buttons. All other Scenario actions are reachable from the `⋯` menu by keyboard (Radix default behaviour) and by mouse.
- [ ] Every icon-only button has an accessible name and a tooltip.
- [ ] Component tests for the Scenario sidebar item: menu actions call the right handlers; Delete asks for confirmation and is disabled for the last Scenario.
- [ ] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass. Record the bundle and precache size before and after in Comments.
- [ ] Screenshots of the Project list and the Project page (Inputs and Results tabs) at 1440×900 and 1024×768 are committed and reviewed per the PRD visual self-check. Fix any problems before finishing.

## Comments
