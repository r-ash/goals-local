# 02 — Importer: PJNZ → Baseline, plus native reference outputs

Status: ready-for-agent
Blocked by: 01

## What to build

- **Baseline format** (PRD "Baseline") defined in `packages/domain` (TS encode/decode) and mirrored in `services/importer` (Python encode/decode). Round-trip tested on both sides, and cross-language (Python-encoded bytes decode in TS to identical values — use a committed small golden file or a test that shells out).
- `POST /import` (multipart PJNZ) → Baseline bytes (`application/octet-stream`) plus metadata. Uses `Tools.ImportPJNZ.Importer.GB_ImportProjectionFromFile` → `modvars_to_numpy` → `modvars_to_leapfrog(..., get_goals_ss(), "Goals")`. Clear 4xx errors for non-PJNZ / non-Goals files.
- **Native reference tool** (`services/importer`, CLI or test helper): for each fixture, run `leapfrog_goals.run_goals` on the Baseline params and write the Indicator-relevant raw outputs + Python-computed Indicators (PRD formulas) to `fixtures/reference/<Country>.json.gz` (gitignored except SouthAfrica). Later issues compare against these.
- **Demo fixture selection**: for each fixture, natively compute new infections 2026–2035 for the Baseline vs a modified run where female HRH PrEP coverage ramps to 0.4 by 2030 with 100% oral daily in the product mix. Record in `## Comments` and in `fixtures/README.md` which fixture shows a clear PrEP effect; name it the **demo fixture**. Also verify and record which fixtures have `art_entry_option == 0`.
- Verify the Input series index orders listed in the PRD against the vendored C++ and SpectrumCommon mapping; record verified orders in `packages/domain` (constants with comments citing source lines).

## Acceptance criteria

- [ ] pytest: every present fixture imports; Baseline round-trips; metadata has first/final year and Goals base year (calendar year).
- [ ] `GET /import` with a non-PJNZ returns 4xx with a readable message.
- [ ] Cross-language Baseline decode test passes.
- [ ] `fixtures/reference/SouthAfrica.json.gz` committed; others generated locally by a documented command.
- [ ] Demo fixture chosen and documented, with the numbers.
- [ ] Note: `SpectrumCommon` prints "Default data storage connection is not configured." — harmless; suppress or ignore.

## Comments
