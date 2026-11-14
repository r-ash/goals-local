# 14 — Download Results as CSV

Status: ready-for-agent
Blocked by: 07

## What to build

- "Download CSV" on the Results view, generated client-side (works offline): long format `scenario,indicator,year,value` for all Scenarios with Results, plus a second CSV (or section) for the Impact table. Include a header comment or filename with Project name and export date; flag Out-of-date Scenarios in a column.

## Acceptance criteria

- [ ] Unit tests for CSV generation (escaping of Scenario names with commas/quotes, number formatting).
- [ ] Playwright: download triggers and file content has expected rows for two Scenarios.

## Comments
