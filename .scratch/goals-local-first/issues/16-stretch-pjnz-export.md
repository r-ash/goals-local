# 16 — STRETCH: export a Scenario as a PJNZ

Status: ready-for-agent
Blocked by: 10

## What to build

Server-side (`services/importer`, needs a connection): given the original PJNZ (or a re-upload) and a Scenario's Edits, write the edited PrEP coverage, PrEP product mix and ART coverage back into Spectrum modvars and produce a PJNZ via SpectrumEngine's exporter (`Tools/ExportPJNZ` in `~/projects/avenir/SpectrumEngine` — read-only reference; use the published package if one exists on PyPI, else document). The reverse of `modvars_to_leapfrog` for these three inputs must be written (note unit differences: modvars store % ×100).

- Consider whether the server needs the original PJNZ: if so, decide whether the Project stores it (size!) or the user re-supplies it; document the choice.

## Acceptance criteria

- [ ] pytest: export SouthAfrica with an Edit, re-import → Baseline equals original Baseline with that Edit applied.
- [ ] Web: "Download as PJNZ" on a Scenario (disabled offline with explanation).

## Comments
