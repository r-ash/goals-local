# 14 — Download Results as CSV

Status: done
Blocked by: 07

## What to build

- "Download CSV" on the Results view, generated client-side (works offline): long format `scenario,indicator,year,value` for all Scenarios with Results, plus a second CSV (or section) for the Impact table. Include a header comment or filename with Project name and export date; flag Out-of-date Scenarios in a column.

## Acceptance criteria

- [x] Unit tests for CSV generation (escaping of Scenario names with commas/quotes, number formatting).
- [x] Playwright: download triggers and file content has expected rows for two Scenarios.

## Comments

Built (issue 14):
- `packages/domain/src/csv.ts` (pure): `resultsToCsv` (long format `scenario,indicator,year,value,out_of_date`, all years firstYear..finalYear, Scenarios without Results skipped), `impactToCsv` (`scenario,reference,period_from,period_to,infections_averted,aids_deaths_averted,out_of_date`), `csvField`/`csvNumber`/`csvFileName`.
- Each CSV starts with `#` comment lines: title, Project name, export date. Filenames `<Project>_results_<date>.csv` / `<Project>_impact_<date>.csv`.
- "Download CSV" button on the Results heading (disabled until some Scenario has Results). Downloads two files (Results, plus Impact when there are 2+ Scenarios) generated client-side via Blob, so it works offline.
- Decisions: Impact is vs the Reference Scenario and is also computed from Out-of-date Results (flagged `out_of_date=true` if either side is stale), unlike the on-screen table which blanks it. Numbers use 10 significant digits, locale-independent, blank for null. Text starting with `= + - @` gets a leading apostrophe to avoid spreadsheet formula injection. Line endings are CRLF. Because of the `#` comment lines, readers must use comment='#' (e.g. pandas `comment='#'`).
- Tests: `csv.test.ts` unit tests; `e2e/csv-download.spec.ts` (two Scenarios, one with comma/quote in its name, downloaded while offline). Full `pnpm test`, `pnpm lint`, `pnpm e2e` pass.
