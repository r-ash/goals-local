# Fixtures

## `pjnz/`

Eight Goals PJNZ files copied from SpectrumEngine's test resources. Only `SouthAfrica.PJNZ` is
committed; the rest are gitignored and tests skip (not fail) when they are absent.

## `reference/`

Native (`leapfrog-goals==1.0.7`) reference runs of each Baseline, used by later issues to check the
WASM model and the TypeScript Indicator formulas:

- `<Country>.json.gz` — raw outputs (`p_totpop`, `p_hivpop`, `p_infections`, `p_hiv_deaths`,
  `h_artpop`, `hc1_artpop`, `hc2_artpop`; base64 little-endian Float64, column-major, with
  `shape`) plus the Python-computed Indicators (`newInfections`, `incidence15to49`,
  `prevalence15to49`, `numberOnArt`, `aidsDeaths`; one value per year in `years`, `null` = undefined).
- `<Country>.baseline.gz` — the Baseline (`packages/domain` format) the reference was computed from.

Only the South Africa files are committed. Regenerate everything present with:

```sh
cd services/importer && uv run python -m importer.reference            # all fixtures
cd services/importer && uv run python -m importer.reference Ghana.PJNZ # one fixture
```

## Demo fixture

Survey command: `cd services/importer && uv run python -m importer.demo`. It compares native new
infections 2026-2035 for the Baseline against a run where female high-risk-heterosexual PrEP
coverage ramps linearly from the Goals base year to 40% by 2030 (held after) with 100% oral daily
PrEP in that group's product mix.

| fixture      | Goals base year | art_entry_option | infections 2026-35, Baseline | with PrEP | averted | % averted |
| ------------ | --------------- | ---------------- | ---------------------------- | --------- | ------- | --------- |
| Azerbaijan   | 2023            | 0                | 3,146                        | 3,032     | 114     | 3.64      |
| Botswana     | 2025            | 0                | 13,842                       | 13,549    | 293     | 2.12      |
| DRC          | 2023            | 0                | 40,901                       | 40,537    | 364     | 0.89      |
| Ethiopia     | 2025            | 0                | 73,566                       | 70,796    | 2,771   | 3.77      |
| Ghana        | 2025            | 0                | 168,291                      | 166,920   | 1,372   | 0.82      |
| South Africa | 2025            | 0                | 1,920,660                    | 1,903,178 | 17,481  | 0.91      |
| Zambia       | 2025            | 0                | 68,889                       | 68,005    | 885     | 1.28      |
| Zimbabwe     | 2025            | 0                | 55,890                       | 54,530    | 1,361   | 2.43      |

**Demo fixture: `Ethiopia.PJNZ`** — largest relative effect among the larger epidemics (-3.8%, 2,771
infections averted over 2026-2035; Azerbaijan is similar in relative terms but tiny in absolute
terms). It is gitignored, so for anything that must run from a clean clone use `SouthAfrica.PJNZ`
(-0.9%, 17,481 averted — visible, but smaller relative to its large epidemic).

All fixtures have `art_entry_option == 0` (number/percent on ART), so ART coverage Edits are
meaningful everywhere. In every fixture the Baseline product mix for female high-risk
heterosexual is all zeros in the final year, so existing Baseline PrEP coverage has no effect until
a product mix is edited in (see the quirk in `vendor/VENDORED.md`).
