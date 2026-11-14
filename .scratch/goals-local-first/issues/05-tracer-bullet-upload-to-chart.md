# 05 — Tracer bullet: upload PJNZ → local Project → Run → incidence chart

Status: ready-for-agent
Blocked by: 03 or 04

## What to build

The thinnest end-to-end path, local-first from day one.

- `automerge-repo` in the web app with IndexedDB storage (no network adapter yet is fine; issue 11 adds sync).
- Project list page: "New Project from PJNZ" (upload → importer `/import` → create Baseline doc + Project doc with one Scenario named e.g. "Baseline scenario" — check `CONTEXT.md`: the first Scenario has no Edits; don't call it "Baseline"); list of local Projects (keep an index doc or a local registry of Project URLs); open a Project.
- Project page: shows Project name, Goals base year, years; a **Run** button for the first Scenario; one Recharts line chart of **Incidence 15–49** for 2010–final year.
- Routing (e.g. React Router) with the Project's Automerge URL in the route.
- Domain functions: Baseline decode → params; apply Scenario (no Edits yet) → params; Indicators from raw outputs.

## Acceptance criteria

- [ ] Playwright: upload `fixtures/pjnz/SouthAfrica.PJNZ` → Project appears in list → open → Run → chart renders with points for 2010–2050.
- [ ] Playwright: reload the page → Project still listed and openable (IndexedDB persistence).
- [ ] Playwright: after creating the Project, `context.setOffline(true)`, reload → Project opens and Run still works (if WASM runner; skip with a clear reason if fallback runner).
- [ ] Unit tests for the domain functions used.
- [ ] Upload error (non-PJNZ) shows a readable message.

## Comments
