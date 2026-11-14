# 16 — STRETCH: export a Scenario as a PJNZ

Status: done
Blocked by: 10

## What to build

Server-side (`services/importer`, needs a connection): given the original PJNZ (or a re-upload) and a Scenario's Edits, write the edited PrEP coverage, PrEP product mix and ART coverage back into Spectrum modvars and produce a PJNZ via SpectrumEngine's exporter (`Tools/ExportPJNZ` in `~/projects/avenir/SpectrumEngine` — read-only reference; use the published package if one exists on PyPI, else document). The reverse of `modvars_to_leapfrog` for these three inputs must be written (note unit differences: modvars store % ×100).

- Consider whether the server needs the original PJNZ: if so, decide whether the Project stores it (size!) or the user re-supplies it; document the choice.

## Acceptance criteria

- [x] pytest: export SouthAfrica with an Edit, re-import → Baseline equals original Baseline with that Edit applied.
- [x] Web: "Download as PJNZ" on a Scenario (disabled offline with explanation).

## Comments

### Agent notes (issue 16)

**Built**
- `services/importer/src/importer/export.py` (`export_pjnz(original_bytes, edits)`) and `POST /export` (multipart: `file` = original PJNZ, `edits` = JSON `{inputSeriesKey: number[]}`; response = PJNZ, `X-Export-Skipped` header lists series that could not be written). Web: `ExportPjnzButton` ("Download as PJNZ" on every Scenario row), `lib/exportPjnz.ts`, `lib/useOnline.ts`.
- Tests: `services/importer/tests/test_export.py` (7), `components/ExportPjnzButton.test.tsx` (4), `e2e/pjnz-export.spec.ts` (2). Full `pnpm test` and `pnpm e2e` (23) pass.

**Key decisions**
- **The published exporter is not usable for this.** `avenir-spectrum-export-pjnz` (PyPI 0.1.2 / `Tools.ExportPJNZ`) rebuilds a PJNZ from modvars but writes only `.PJN` and `.DP` (its `RN/` dir is empty): PrEP data (`.RN`), `.HV`, `.CS`, `.FP4` would be lost, so it cannot carry PrEP edits and its output would no longer be a Goals PJNZ. Not added as a dependency.
- Instead the exporter **patches the original PJNZ**: all zip entries are copied unchanged except `.RN` (`<PrEPCoverage MV>`, `<MethodMix MV5>`) and `.DP` (`<HAARTBySex MV>` + `<HAARTBySexPerNum MV>`) where only the edited rows' year cells are rewritten. An export with no edits is byte-identical per entry (tested). Reverse of `modvars_to_leapfrog`: PrEP coverage and mix written as percent (x100); ART coverage written as percent in HAARTBySex and the PerNum flag set to 1 (percent). Only years after the Goals base year are written.
- **The server needs the original PJNZ; the Project does not store it** (1-25 MB per file, would bloat every synced Project doc and Project file). The user re-selects the original PJNZ when exporting. The server rejects a PJNZ whose year span does not match the Edits' series length (422, readable message). It cannot detect a different PJNZ with the same years; PoC limitation.
- Not representable in a PJNZ (skipped, reported in the UI): `none` (not sexually active) risk group coverage/mix, female MSM groups, and male ring share (males have no ring row in the .RN file).
- "Download as PJNZ" is disabled offline (`navigator.onLine`) with a visible explanation; fetch failure online also gives a readable "importer unreachable" message.

**For a human: probable importer bug (not fixed, pinned package)**
`Tools.ImportPJNZ.RN.import_MethodMix` (0.1.16, same in the SpectrumEngine checkout) does `row += 1` per risk group as if a header row preceded each group, but `SouthAfrica.RN` has none (rows are contiguous and each row is labelled with risk group in column 3, sex in col 4). Result: for every risk group but the first male one, the imported PrEP product mix is read from rows shifted by one per group (e.g. SouthAfrica male MRH imports as 100% PEP although the file says 100% oral daily). This is very likely the cause of the "female HRH product mix is all zeros" quirk in VENDORED.md. The exporter therefore writes mix by the row *labels* (the file-correct position), so a re-import through the buggy importer only round-trips the male LRH mix; the test for that case edits male LRH, and female HRH is checked by reading the exported `.RN` rows directly. Worth reporting upstream / patching the importer if PrEP mix Baselines matter.

**Other**
- ART/PrEP round-trip test: export SouthAfrica with 4 edits, re-import, all ~162 params equal original Baseline with the Edits applied (history untouched).
