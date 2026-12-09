# Architecture overview

How lf-local is put together. For domain terms see `CONTEXT.md`. For the reasons behind the big
decisions see `docs/adr/`.

## The big picture

```mermaid
flowchart LR
  subgraph Browser["Browser (one per Collaborator)"]
    UI["React UI<br/>pages + components"]
    LIB["App services<br/>apps/web/src/lib"]
    DOM["Domain logic<br/>packages/domain"]
    W["Web Worker<br/>Goals model (WASM)"]
    PY["Web Worker (optional)<br/>Pyodide importer"]
    IDB[("IndexedDB<br/>lf-local (Automerge docs)<br/>lf-local-results (Results)")]
    LS[("localStorage<br/>Project list, display name")]
    SW["Service worker<br/>app shell + WASM cache"]
  end
  subgraph Server["Backend (optional at runtime)"]
    SYNC["sync-server :3030<br/>automerge-repo relay"]
    DISK[("./data<br/>Automerge docs on disk")]
    IMP["importer :8000<br/>FastAPI: /import /export"]
  end
  UI --> LIB --> DOM
  LIB -- postMessage --> W
  LIB -- postMessage --> PY
  LIB <--> IDB
  LIB <--> LS
  LIB <-- "WebSocket (Automerge sync)" --> SYNC
  SYNC <--> DISK
  LIB -- "HTTP (PJNZ upload/download)" --> IMP
```

The central idea (ADR-0001, ADR-0002):

- A **Project** consists of two Automerge documents:
  - The **Baseline doc** is immutable. It holds the gzipped model parameters extracted from the PJNZ.
  - The **Project doc** is small and mergeable: its name, Scenarios, and each Scenario's Edits.
- These two docs are the only things that sync.
- **Results are never synced.** Each browser runs the model itself in WASM, in about 20 ms, and
  caches the Results locally.
- The backend does only two things:
  - It relays and stores Automerge docs.
  - It turns a PJNZ into a Baseline (and back again, for export).
- The model never runs on the server.

## Repository layout and layers

| Layer | Where | What it does | Depends on |
| --- | --- | --- | --- |
| **UI** | `apps/web/src/pages`, `apps/web/src/components`, `apps/web/src/components/ui` | React views: Project list, Project page (header, Scenario sidebar, tabs), the three Intervention editors, drag chart, History blade, charts, Impact table, Conflict panel; plus the small UI kit | App services, domain |
| **App services** | `apps/web/src/lib` | Glue between the UI and the outside world: Repo setup (`repo.ts`), Project registry and import (`projects.ts`), routing helpers, sync status, Conflicts, Project file, Results cache, model runner, offline import, PJNZ export | automerge-repo, domain, model-wasm |
| **Domain** | `packages/domain` | Pure TypeScript with no React and no Automerge runtime: Baseline binary format, Input series layout, Edits and validation, `applyScenario`, Indicator formulas, Impact, CSV | nothing (fflate only) |
| **Model** | `packages/model-wasm` | Vendored leapfrog C++ (`vendor/leapfrog-core`) compiled to WASM with Emscripten. Includes a TypeScript wrapper and a Web Worker. Implements the domain's `ModelRunner` interface | domain (types) |
| **Offline importer** (optional) | `packages/pyodide-import` | Runs the Python PJNZ importer in the browser via Pyodide | Pyodide assets |
| **Sync server** | `apps/sync-server` | A Node automerge-repo `Repo` with a WebSocket server adapter and filesystem storage. It shares every document with every peer and has no business logic | automerge-repo |
| **Importer** | `services/importer` | Python FastAPI service. `POST /import` turns a PJNZ into a Baseline. `POST /export` turns the original PJNZ plus Edits into a new PJNZ. `GET /health` | avenir-spectrum-import-pjnz |

The domain package is where most of the logic lives. It is unit-tested without a browser.
Interfaces such as `ModelRunner` and `ResultsCache` let tests swap in fakes.

## Where things are stored on a user's machine

You can inspect all of these in Chrome DevTools under **Application**.

| What | Where | Synced? |
| --- | --- | --- |
| Project docs and Baseline docs (Automerge binary: incremental changes plus compacted snapshots, keyed by document id) | IndexedDB database **`lf-local`** (`IndexedDBStorageAdapter` in `apps/web/src/lib/repo.ts`) | Yes, via the sync server |
| List of Projects shown on this device's Projects page | localStorage key **`lf-local:projects`** (an array of `automerge:` URLs) | No |
| Your display name (generated `adjective_animal` on first load; shown as `editedBy` and stamped on every Project doc change) | localStorage key **`lf-local:displayName`** | No |
| Your manual Locked years: `{projectId: {scenarioId: {seriesKey: [years]}}}` (`lib/locks.ts`; personal, never part of an Edit) | localStorage key **`lf-local:locks`** | No |
| Last selected Project page tab and Inputs sub-tab (`lib/tabMemory.ts`) | localStorage key **`lf-local:tabs`** | No |
| Last Results per Scenario, with the input hash they came from | IndexedDB database **`lf-local-results`** | No (ADR-0001) |
| App shell, JS, the WASM model | Cache Storage (Workbox precache), **production builds only** | n/a |
| Pyodide offline-import tools (~20 MB, only when requested) | Cache Storage **`lf-pyodide`**, production builds only | n/a |

On the server, the sync server writes the same Automerge docs to `apps/sync-server/data/` (or the
`sync-data` volume in Docker).

The list in localStorage is a convenience index of which Projects to show. The documents themselves
live in the Automerge Repo. Opening a share link calls `registerProject`, which adds that Project
to the local list.

## Routing

- The app uses react-router's **`HashRouter`** (`apps/web/src/App.tsx`) with two routes:
  - `#/`: the Project list (`pages/ProjectList.tsx`).
  - `#/project/:id`: one Project (`pages/ProjectPage.tsx`).
- `:id` is the Project doc's Automerge document id, which is its `automerge:` URL without the scheme
  (`lib/routes.ts`). The page turns the id back into a URL and calls `useDocument(url)`.
  automerge-repo looks the document up in IndexedDB first, then asks connected peers.
- The share link (`lib/share.ts`) is the app's own URL plus `#/project/<id>`. Anyone holding the id
  can open the Project. There is no auth in this PoC.
- Why a hash router:
  - The part after `#` never goes to a server. Any static host or the service worker can always
    serve the same `index.html`, offline included, with no server rewrite rules.
  - The share link is self-contained.

## How an Edit gets from one Collaborator to another

```mermaid
sequenceDiagram
  participant A as Browser A (React + Repo)
  participant AI as A's IndexedDB
  participant S as sync-server
  participant B as Browser B (React + Repo)
  A->>A: editor calls changeProject(d => d.scenarios[s].edits[key] = {...})
  A->>A: Automerge records a change (actor, seq, deps); UI re-renders at once
  A->>AI: change persisted (works with no connection)
  A->>S: Automerge sync message over WebSocket (only changes S lacks)
  S->>S: apply, write to ./data
  S->>B: sync message to every peer that has this doc open
  B->>B: apply, DocHandle emits "change", useDocument re-renders
  B->>B: Scenario shows "Out of date" (input hash changed); B presses Run to recompute locally
```

The steps in detail:

1. **Local change.**
   - An editor (for example `PrepCoverageEditor`) validates the whole series with the domain's
     `validateEdit`.
   - It then writes `{values, editedBy, editedAt}` into `scenarios[id].edits[seriesKey]` through the
     `change` function from `useDocument`.
   - Automerge records this as a binary change. React re-renders immediately; nothing waits on the
     network.
2. **Persist.** automerge-repo's storage subsystem writes the change to IndexedDB. Closing the tab is
   safe from this point on.
3. **Sync out.**
   - For each connected peer, automerge-repo runs the Automerge sync protocol.
   - The two sides exchange their current "heads" (hashes of the latest changes) and a Bloom filter,
     then send only the changes the other side is missing.
   - Messages are binary (CBOR) over the WebSocket.
4. **Relay.**
   - The sync server is itself an automerge-repo `Repo`. It applies the change, stores it on disk
     and syncs it onward.
   - With `sharePolicy: () => true` it serves any document to any peer that asks.
5. **Sync in.**
   - Browser B opened the share link, so B's Repo had already requested that document from the server
     and the server knows B has it.
   - B receives the change and applies it. The `DocHandle` fires `change` and `useDocument`
     re-renders.
6. **Results.**
   - B's cached Results were computed from an input hash (`packages/domain/src/results.ts`: Baseline
     id plus the Scenario's Edits). That hash no longer matches, so the Scenario shows **Out of
     date**.
   - B runs the model locally with the Run button. No Results ever cross the wire.

The browser's **connection to the backend** is:

- **One long-lived WebSocket** per tab to the sync server (`BrowserWebSocketClientAdapter`,
  `VITE_SYNC_URL`, default `ws://localhost:3030`). When it drops, the adapter tries to reconnect every
  2 seconds.
- **Plain HTTP requests** to the importer, only when creating a Project from a PJNZ or exporting a
  PJNZ.

Nothing else talks to the backend.

**Offline and reconnecting:**

- While offline, steps 1–2 still happen. Step 3 waits until the socket reconnects.
- On reconnect, the sync protocol works out what each side is missing and sends it both ways. No
  separate "upload my pending changes" queue is needed, because the Automerge history *is* the queue.

**Conflicts:**

- If A and B both set the *same* Input series of the *same* Scenario while out of touch, Automerge
  keeps both values. It deterministically picks one as the visible value.
- `lib/conflicts.ts` uses `Automerge.getConflicts` to find the other value, and `ConflictPanel` lets a
  user choose one.
- Choosing writes that Edit again as a new change, which supersedes both values.
- Edits to *different* series merge silently. That's why an Edit replaces a whole series rather than
  single year cells (ADR-0002).

**Header sync badge:** `lib/syncStatus.ts` shows Offline, Syncing or Synced, decided as follows:

- **Offline** when there is no connected peer, or when the browser reports `navigator.onLine === false`.
- **Syncing** when the server hasn't yet acknowledged this document's latest heads.
- **Synced** otherwise.

## Running the model

The path from a Run click to the charts:

1. `ProjectPage` decodes the Baseline doc (`decodeBaseline`: gunzip, then binary to typed arrays).
2. `applyScenario(baseline, scenario.edits)` copies the Baseline parameters and overwrites the edited
   series.
3. `runner.run(params, years)` posts the parameters to the model Web Worker (`packages/model-wasm`).
4. The worker loads `lf_goals.wasm` once. It copies each parameter into WASM memory through a small
   C ABI (`cpp/lf_wasm.cpp`: `lf_set_f64`, `lf_run`, `lf_output_ptr` and so on). It then calls
   leapfrog's `run_goals` and transfers the output arrays back.
5. `computeIndicators(raw)` (domain) reduces the raw arrays to these Indicators:
   - New infections.
   - Incidence and prevalence, both for ages 15–49.
   - Number on ART.
   - AIDS deaths.
6. The Results go into the `lf-local-results` IndexedDB store with their input hash, and the charts
   render.

On the WASM build:

- `packages/model-wasm/build.sh` runs `em++` inside the `emscripten/emsdk` Docker image.
- leapfrog's generated `py_interface` adapters expect nanobind, so a tiny shim header
  (`cpp/shim/nanobind/nanobind.h`) lets them compile unchanged without Python.
- A parity test compares WASM output with the native `leapfrog-goals` Python wheel. The worst
  relative difference is about 1e-11.

## Charts

The charts use **Recharts** (`LineChart`) in `apps/web/src/components/IndicatorChart.tsx`:

- **One chart per Indicator.** Indicator titles and number formats come from `lib/indicatorDefs.ts`.
- **Data shape.** `lib/chartData.ts` pivots the per-Scenario series into one row per year from 2010
  to the final year, with one column per Scenario id. That is the shape Recharts wants.
- **One `<Line>` per Scenario.**
  - Colours come from a fixed palette indexed by the Scenario's position, so a Scenario keeps its
    colour across every chart.
  - Out-of-date Scenarios are drawn dashed and faded, with "(out of date)" in the legend.
- **Goals base year marker.** A dashed `ReferenceLine` marks where history ends and projection
  begins.
- **Accessible table.** Each chart has a visually hidden `<table>` with the same numbers, for screen
  readers and for the e2e tests to assert on.

The Intervention editors keep the exact-values year table (in a collapsible Values section for PrEP
coverage and ART coverage; see the drag chart below).

## UI kit and Project page layout

- **UI kit** (`apps/web/src/components/ui/`): shadcn-style source, owned by this repo, built on
  Radix primitives, `lucide-react` icons and Tailwind. It has Button, IconButton (with Tooltip),
  DropdownMenu, Tabs, Sheet (the blade), Dialog, AlertDialog, Badge and Tooltip. There is no heavy
  component library. Every icon-only button has an `aria-label` that matches its tooltip, and an
  e2e test asserts it.
- **Tailwind v4 note:** borders default to `currentColor`. `index.css` sets a light neutral default
  border colour in `@layer base`, so plain `border` classes look right.
- **Project page** (`pages/ProjectPage.tsx`):
  - A header bar has the app name, display name control and sync badge.
  - A Project title row carries icon buttons for Share link, Download Project file and History.
  - A left sidebar lists Scenarios (`ScenarioSidebarItem`): colour dot, name, Reference badge,
    Results status pill, Run, and a `⋯` menu for Rename, Duplicate, Set as Reference, Download as
    PJNZ and Delete (confirm dialog).
  - The main area has **Inputs** and **Results** tabs. Inputs has sub-tabs for the three
    Interventions. Results has the Indicator charts, a show/hide legend, Impact and Download CSV.
  - Below about 900 px the sidebar stacks above the tabs.
  - The last tab is remembered per device (`lib/tabMemory.ts`).

## History and the author stamp

- **Author stamp.** Every change to a Project doc goes through one helper, `lib/projectChange.ts`,
  and records `{"v":1,"by":"<display name>","action"?:"..."}` as the Automerge change message
  (`packages/domain/src/changeMessage.ts` encodes and parses it). `action` is a hint for things a
  diff can't tell apart, such as `resolve-conflict`.
- **Display names.** On first load a device gets a generated `adjective_animal` name
  (`packages/domain/src/names.ts`), stored in `lf-local:displayName`. A stored name is never
  replaced.
- **Derivation** (`lib/history.ts`, pure, tested with real Automerge documents). It runs only when
  the blade opens and is memoised by document heads:
  1. Walk the change graph. Diff each change against its parents with `Automerge.diff`.
  2. Turn the patches into **History entries** in domain language (Edit set or reverted, Conflict
     resolved, Scenario added, renamed, duplicated or deleted, Reference changed, Project renamed
     or created). The message hint is used where a diff is ambiguous. Older changes with no
     message show "Unknown", or the Edit's own `editedBy`.
  3. Collapse adjacent entries by the same author for the same Input series of the same Scenario
     that are less than 5 minutes apart (`collapseEntries`). A drag therefore gives one entry.
  4. Summaries use the year with the largest absolute change.
- **Blade** (`components/HistoryBlade.tsx`, a Sheet): newest first, day headings, relative times
  with the exact time on hover, a Scenario filter (deleted Scenarios keep their last name and
  show "(deleted)"), expandable per-year tables, and a footnote that times come from each
  Collaborator's device. It updates live from the `DocHandle` `change` event. It is view only.

## The drag chart and personal locks

- **Reshape rule** (`packages/domain/src/reshape.ts`, pure): when free year Y is dragged to v, the
  years between the nearest earlier locked year and Y are interpolated. If a manually locked year
  follows, the years in between are interpolated too and the rest is unchanged. Otherwise every
  later year is held at v. Locked years never change. See PRD section D for worked examples.
- **`SeriesDragChart`** (`components/SeriesDragChart.tsx`): custom SVG with pointer events and
  `setPointerCapture`.
  - It shows three point states: History (grey band, always locked), manually locked, and free.
  - It has a padlock row, right-click or long-press to lock, and keyboard support (arrows change the
    value, `L` locks).
  - The preview is live. Release calls the existing `validateEdit` and writes **one Edit**. Escape
    cancels.
  - The axis does not rescale mid-drag.
  - `LockedDragChart` wires it to this device's locks (`lib/locks.ts`) and the editors.
- **Where locks live:** localStorage key `lf-local:locks`, as calendar years per Project, Scenario
  and series key. They are not in the Edit and are not synced. Reverting a series clears its
  locks, and duplicating a Scenario does not copy them. The "Reach X%" helper and the Values table
  ignore locks.
- ART coverage plots only the history years that hold a coverage (a gap otherwise); PrEP product
  mix has a read-only stacked-area chart (`PrepMixChart` in `PrepMixEditor.tsx`).

## Importing a PJNZ

There are two paths, and both produce identical Baseline bytes:

- **Online (normal):**
  - The browser uploads the PJNZ to `POST /import`.
  - The importer reads Spectrum modvars with `avenir-spectrum-import-pjnz` and maps them to
    leapfrog's Goals parameter names (`pjnz.py`).
  - It returns the gzipped Baseline in a small custom binary format (header comment in
    `packages/domain/src/baseline.ts`). The format is mirrored in `baseline.py`.
  - The browser then creates the Baseline doc and the Project doc in its local Repo.
- **Offline (optional):**
  - The same Python code runs in the browser under Pyodide, in a Web Worker
    (`lib/offlineImport.worker.ts`).
  - The tools must have been downloaded once while online, in a production build.

## Sharing without the server

"Download Project file" writes both Automerge docs, with a small header, into one `.lfproj` file
(`lib/projectFile.ts`).

When you open one:

- If the Project isn't on this device yet, it is added.
- If it is, the file is **merged** into the local copy (`repo.import`, which uses Automerge
  `loadIncremental`).

Conflicts from a file show up exactly like synced ones. You can share by USB stick, email or
WhatsApp.

## Tooling

- **pnpm workspace:** `pnpm-workspace.yaml` lists `apps/*`, `packages/*` and `services/*`. Packages
  refer to each other as `workspace:*`, so there is no publishing step.
- **Root commands:** `pnpm dev`, `pnpm test`, `pnpm lint` and `pnpm e2e` run across all packages from
  the root.
- **Python tooling:** the importer is a separate uv project.
- **Tests:**
  - Vitest for unit tests, with jsdom for React.
  - pytest for the importer.
  - Playwright for e2e. It starts all three services and uses real browser contexts, with
    `context.setOffline` for the offline scenarios.
- **Production vs dev:** the PWA service worker exists only in production builds. `pnpm offline`
  builds the web app and runs preview (:4173) with the sync server and importer. In `pnpm dev`
  (:5173) there is no offline caching.
