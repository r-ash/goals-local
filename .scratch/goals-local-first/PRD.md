# PRD: Goals local-first proof of concept

Status: ready-for-agent

## Read first

- `CONTEXT.md` — the domain glossary. **Use its terms** in code, UI copy, test names and commit messages (Project, Baseline, Scenario, Edit, Input series, Results, Out of date, Indicator, Reference Scenario, Impact, Collaborator, Project file, Conflict, Goals base year, Risk group, Product, PrEP coverage, PrEP product mix, ART coverage). Avoid the listed synonyms.
- `docs/adr/0001…0003` — decisions already made. Don't relitigate them; if your work contradicts one, stop and record it in the issue's `## Comments`.
- `vendor/VENDORED.md` — what's vendored and why.
- `docs/agents/issue-tracker.md` — how issues/status work in this repo.

## Problem

Analysts in sub-Saharan Africa use Spectrum/Goals to explore how scaling up HIV interventions changes the epidemic, but connectivity is unreliable. Existing tools (Spectrum web, Naomi/hint) assume a server is reachable. We want a proof of concept showing that an analyst can import a PJNZ, explore intervention Scenarios, run the Goals model and compare Results **entirely offline**, and collaborate with colleagues by syncing when a connection appears (or by passing a Project file around).

## Goal of the PoC

A user can:

1. Upload a PJNZ (online) → a **Project** is created and stored locally in the browser.
2. See the Project in a list and reopen it later — including after closing the browser and while offline.
3. Create, duplicate, rename and delete **Scenarios**. The first Scenario has no Edits.
4. Edit **PrEP coverage**, **PrEP product mix** and **ART coverage** for years after the **Goals base year**.
5. Click **Run** to compute **Results** for a Scenario in the browser; Results become **Out of date** when Edits change.
6. See five **Indicators** as line charts (2010–2050, base-year marker) with all Scenarios overlaid, and an **Impact** table vs the **Reference Scenario**.
7. Share a Project via link (sync through the server when online) or via a **Project file** (import merges).
8. Work offline throughout; on reconnect, changes sync; same-Input-series concurrent Edits show a **Conflict** the user can resolve.
9. Download Results as CSV.

## Non-goals

- Editors/displays for any input other than the three Interventions above. No condom, VMMC, behaviour-change, vaccine, cure editors.
- Accounts, login, permissions, roles. The share link *is* access.
- Sex/age breakdowns of Indicators (stretch only).
- Recreating Spectrum's UI or code structure. Use `~/projects/avenir/*`, `~/projects/naomi/*` purely as inspiration.
- Production hardening, deployment, i18n.

## Architecture (decided)

```
apps/web/            React 18 + TypeScript + Vite. PWA via vite-plugin-pwa (app shell + WASM precached).
                     automerge-repo with IndexedDB storage + WebSocket network adapter. Recharts. Tailwind.
apps/sync-server/    Node + TypeScript. automerge-repo sync server, NodeFS storage under ./data. Port 3030.
services/importer/   Python 3.12, uv, FastAPI. POST /import (multipart PJNZ) → Baseline. Port 8000.
                     Deps pinned: avenir-spectrum-import-pjnz==0.1.16, avenir-spectrum-common==0.1.26,
                     leapfrog-goals==1.0.7 (native model — parity reference and fallback runner only).
packages/model-wasm/ Emscripten build of vendor/leapfrog-core (Goals variant) + a TS wrapper. Built inside the
                     official emscripten/emsdk Docker image. Runs in a Web Worker.
packages/domain/     Shared TS: Baseline format, Input series catalogue, Edit application, Indicator formulas,
                     Impact, CSV. Pure functions, heavily unit-tested.
vendor/leapfrog-core/  Do not edit unless necessary; record patches in vendor/VENDORED.md.
fixtures/pjnz/       8 Goals PJNZ files. Only SouthAfrica.PJNZ is committed; tests must skip (not fail)
                     cleanly when a gitignored fixture is absent.
docker-compose.yml   sync-server + importer.
```

Package manager: pnpm workspaces (`corepack enable`). Node 24 is installed.

### The model boundary (`ModelRunner`)

The web app runs the model only through a `ModelRunner` interface (`run(params) → raw outputs subset`). The default implementation is WASM in a Web Worker. A server implementation (calling the importer service's `/run` using native `leapfrog-goals`) exists **only if** the WASM issue is parked — see issue 04.

Model call: equivalent to Python `leapfrog_goals.run_goals(params, output_years=range(first_year, final_year + 1))`, where `params` is the Goals parameter dict produced by `SpectrumCommon.Util.LeapfrogDataMapping.modvars_to_leapfrog(modvars_to_numpy(modvars), get_goals_ss(), "Goals")`. See `vendor/leapfrog-core/REFERENCE_goals_py_binding.cpp` and `REFERENCE_c_interface.cpp` for how upstream calls `leapfrog::Leapfrog<…, leapfrog::Goals>`. Arrays are **column-major (Fortran order)** — leapfrog uses R/Fortran indexing.

Only return the outputs the Indicators need (avoid marshalling ~24 MB): at least `p_totpop`, `p_hivpop`, `p_infections`, `p_hiv_deaths`, `h_artpop`, `hc1_artpop`, `hc2_artpop`.

### Baseline

What the importer returns and what's stored (immutably) in the Project:

- Metadata: country/projection name, first year, final year, Goals base year (calendar year; the leapfrog param `goals_base_year_idx` is a 0-based index from first year), source PJNZ filename, import timestamp, importer + package versions.
- Every Goals model parameter (≈162) with dtype, shape and column-major data. Scalars kept as scalars.
- Serialised compactly (e.g. JSON header + concatenated little-endian Float64/Int32 buffers, gzipped). Define the format once in `packages/domain` and mirror it in Python. Round-trip tests on both sides.

Stored in its own Automerge document as a single binary value (the Project document links to it). It is never mutated.

### Project document (Automerge)

Sketch — refine as needed, but keep the Edit semantics:

```ts
{
  schemaVersion: 1,
  name: string,
  baselineDocUrl: AutomergeUrl,
  createdAt: string,
  scenarios: { [scenarioId]: {
      name: string,
      createdAt: string,
      edits: { [inputSeriesKey]: Edit }   // at most one Edit per Input series
  } },
  scenarioOrder: string[],
  referenceScenarioId: string
}
Edit = { values: number[] /* one per year, full series */, editedBy: string /* display name */, editedAt: string }
```

- An **Edit replaces a whole Input series atomically** — always assign a fresh object/array to `edits[key]`, never mutate individual years in place. This is what makes Automerge's per-key conflict detection give whole-series Conflicts (ADR-0002).
- Input series keys are stable strings, e.g. `prep_cov|female|hrh`, `prep_mix|female|hrh` (values = products × years flattened, documented order), `art_cov|male`.
- Years up to and including the Goals base year in `values` must equal the Baseline (editors keep them read-only).

### Input series catalogue (`packages/domain`)

| Intervention | leapfrog param | Series per | Notes |
|---|---|---|---|
| PrEP coverage | `prep_cov` [sex, rg (9), year] | sex × Risk group | Fraction 0–1. rg order: none, LRH, MRH, HRH, IDU, MSM, MSM-LR, MSM-MR, MSM-HR. Female MSM groups don't exist — hide them. |
| PrEP product mix | `prep_method_mix` [sex, rg (10), product (10), year] | sex × Risk group (all products) | Shares 0–1 summing to 1 per year when coverage > 0. Products (index order, from `goals_simulation.hpp`): oral daily, oral monthly, oral + condom, injectable 1-month, injectable 2-month (CAB-LA), injectable 6-month (lenacapavir), ring, bNAbs, implant, PEP. rg order as above plus MSM-IDU. |
| ART coverage | `art15plus_num` [sex, year] with `art15plus_isperc` [sex, year] | sex | Only meaningful when `art_entry_option == 0`. An Edit sets coverage (fraction) and forces `art15plus_isperc = 1` for edited years after the base year. Baseline years where `isperc == 0` are numbers — show them as numbers, read-only. |

Verify these orders against `vendor/leapfrog-core/include/models/goals_simulation.hpp` and `SpectrumCommon/Util/LeapfrogDataMapping.py` (installed in the importer venv) before relying on them; record the verified orders in `packages/domain`. Do **not** use `art_coverage_rg` (ignored unless `art_entry_option == ART_ENTRY_PERCENT_BY_RISK_GROUP`) or `b_condom_prop` (frozen after base year by the model).

Applying a Scenario = Baseline params, with each Edit's values written into the corresponding slice. Pure function in `packages/domain`, unit-tested.

### Indicators (`packages/domain`)

Compute annually from raw outputs (all arrays column-major; `pAG` = single ages 0–80, `NS` = sex):

- **New infections** = Σ `p_infections` over age, sex.
- **Incidence 15–49** (per 1,000) = Σ `p_infections`[15–49] / (Σ `p_totpop`[15–49] − Σ `p_hivpop`[15–49]) at the *previous* year-end, × 1000.
- **Prevalence 15–49** (%) = Σ `p_hivpop`[15–49] / Σ `p_totpop`[15–49] × 100.
- **Number on ART** = Σ `h_artpop` + Σ `hc1_artpop` + Σ `hc2_artpop`.
- **AIDS deaths** = Σ `p_hiv_deaths` over age, sex.

These are PoC definitions — exact Spectrum equivalence is not required, but write a Python reference of the same formulas (importer tests) and check the TS versions agree on fixture outputs. Document any deviation you discover.

**Impact** for Scenario S vs Reference R over [a, b]: Σ(new infections R − S) and Σ(AIDS deaths R − S) for years a..b. Default periods: 2026–2030 and 2026–2050 (clip to the Project's final year).

## UX notes

- Layout: Project list → Project page with tabs/sections **Scenarios & Edits** and **Results**. Persistent header with Project name, online/offline/syncing indicator, display name.
- Editors: pick an Intervention → pick a series (sex × Risk group) → a year table (history greyed, read-only) plus a "reach X% by year Y, linear from the Goals base year, hold after" helper. Show which series have Edits in this Scenario; "Revert to Baseline" removes the Edit.
- PrEP product mix editor must keep shares summing to 100% (e.g. a remainder product, or normalise on save; show the sum). Warn when PrEP coverage > 0 but the mix is all zero (PrEP then has no effect).
- Results: one chart per Indicator, Scenario lines overlaid, consistent colours per Scenario, base-year vertical marker, x-axis 2010–final year. Out-of-date Scenarios visibly flagged with a Run action. Impact table below.
- Keep it clean and plain. Accessibility basics (labels, keyboard), but no design polish required.

## Engineering standards

- TypeScript `strict`. ESLint + Prettier. Python: ruff + pytest, uv.
- Root scripts: `pnpm test` (all unit tests: vitest + pytest + WASM parity when built), `pnpm e2e` (Playwright, starts services itself via `webServer` config), `pnpm dev`, `pnpm build`, `pnpm build:wasm`.
- Tests are the definition of done. Each issue's acceptance criteria must be covered by automated tests where feasible. Playwright for anything user-visible or sync/offline related (`context.setOffline(true)`, two browser contexts for Collaborators).
- Don't commit build artefacts. The WASM build output may be committed **only** if Docker is unavailable in a later environment — prefer building.
- Keep `README.md` current: how to run everything from a clean checkout.

## Rules for agents working this PRD

1. **Never write to anything outside `/Users/rob/projects/learning/lf-local`.** `~/projects/leapfrog`, `~/projects/avenir`, `~/projects/naomi` are read-only references. Don't run codegen or builds inside them.
2. Network use is limited to package registries (npm, PyPI), Docker Hub (`emscripten/emsdk`, base images) and docs. Don't push anywhere; there is no git remote.
3. One issue at a time. Update the issue's `Status:` line and append to its `## Comments` what you did, decisions made, and anything a human should know.
4. Commit when the issue's tests pass: `git add -A && git commit` with message `<NN>: <issue title>` and a short body, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
5. If blocked, don't thrash: record exactly what failed (commands, errors) in `## Comments`, set `Status: ready-for-human`, commit what's useful, and stop.
6. When you resolve a domain term not in `CONTEXT.md`, add it (glossary only — no implementation detail).
7. Prefer small, deep modules with simple interfaces; pure logic in `packages/domain`, side effects at the edges.
