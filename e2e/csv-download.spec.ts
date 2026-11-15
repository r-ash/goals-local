import { existsSync, readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { resultsTab, scenarioAction } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

test('Download CSV: Results and Impact for two Scenarios, offline', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', acceptDownloads: true });
  const page = await ctx.newPage();
  const dir = mkdtempSync(join(tmpdir(), 'csv-'));
  try {
    await page.goto('/');
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await resultsTab(page).click();
    await expect(page.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
    await scenarioAction(page, 'Baseline scenario', 'Duplicate');
    await scenarioAction(page, 'Baseline scenario (copy)', 'Rename');
    await page.getByLabel('Scenario name').fill('Scale up, "fast"');
    await page.getByRole('button', { name: 'Save name' }).click();
    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });

    await ctx.setOffline(true);
    const downloads: { name: string; text: string }[] = [];
    page.on('download', async (d) => {
      const p = join(dir, d.suggestedFilename());
      await d.saveAs(p);
      downloads.push({ name: d.suggestedFilename(), text: readFileSync(p, 'utf8') });
    });
    await page.getByRole('button', { name: 'Download CSV' }).click();
    await expect.poll(() => downloads.length, { timeout: 10_000 }).toBe(2);

    const results = downloads.find((d) => d.name.includes('_results_'))!;
    const impact = downloads.find((d) => d.name.includes('_impact_'))!;
    const rl = results.text.trimEnd().split('\r\n');
    expect(rl[0]).toMatch(/^# /);
    expect(rl.some((l) => l.startsWith('# Project: '))).toBe(true);
    expect(rl).toContain('scenario,indicator,year,value,out_of_date');
    const rows = rl.filter((l) => !l.startsWith('#')).slice(1);
    expect(
      rows.filter((l) => l.startsWith('Baseline scenario,new_infections,')).length,
    ).toBeGreaterThan(30);
    expect(rows.some((l) => l.startsWith('"Scale up, ""fast""",aids_deaths,'))).toBe(true);
    expect(rows.every((l) => l.endsWith(',false'))).toBe(true);
    const il = impact.text
      .trimEnd()
      .split('\r\n')
      .filter((l) => !l.startsWith('#'));
    expect(il[0]).toContain('infections_averted');
    expect(il.length).toBeGreaterThanOrEqual(2);
    expect(il[1]).toMatch(/^"Scale up, ""fast""",Baseline scenario,2026,/);
  } finally {
    await ctx.close();
  }
});
