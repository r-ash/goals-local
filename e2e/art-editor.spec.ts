import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { inputsSubTab, resultsTab, scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.describe('ART coverage editor', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('lowering female ART coverage to 60% by 2030 reduces people on ART and raises AIDS deaths', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });

    await scenarioAction(page, 'Baseline scenario', 'Duplicate');
    await selectScenario(page, 'Baseline scenario (copy)');
    await inputsSubTab(page, 'ART coverage').click();
    const art = page.getByTestId('art-coverage-editor');
    await art.getByRole('button', { name: /Female/ }).click();
    await art.getByTestId('values-details').locator('summary').click();
    const baselineValue = Number(await art.getByLabel('ART coverage 2030').inputValue());
    expect(baselineValue).toBeGreaterThan(60); // so 60% is a genuine lowering
    await art.getByLabel('Reach (%)').fill('60');
    await art.getByLabel('by year').fill('2030');
    await art.getByRole('button', { name: 'Apply scale-up' }).click();
    await expect(art.getByLabel('ART coverage 2030')).toHaveValue('60');
    await expect(art.getByRole('button', { name: /Female/ })).toContainText('edited');

    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });

    await resultsTab(page).click();
    // The (screen-reader) data table behind each chart: column 1 = first Scenario, 2 = edited copy
    const value = async (chart: string, year: number, col: number) =>
      Number(
        await page
          .getByTestId(`${chart}-data`)
          .locator(`tr[data-year="${year}"] td`)
          .nth(col)
          .innerText(),
      );
    for (const chart of ['art-chart', 'aids-deaths-chart']) {
      expect(await value(chart, 2025, 0)).toBeCloseTo(await value(chart, 2025, 1), 0); // base year: same
    }
    const artBase = await value('art-chart', 2030, 0);
    const artEdit = await value('art-chart', 2030, 1);
    const deathsBase = await value('aids-deaths-chart', 2030, 0);
    const deathsEdit = await value('aids-deaths-chart', 2030, 1);
    console.log(`2030 on ART ${artBase} -> ${artEdit}; AIDS deaths ${deathsBase} -> ${deathsEdit}`);
    expect(artEdit).toBeLessThan(artBase);
    expect(deathsEdit).toBeGreaterThan(deathsBase);

    // and the Impact table agrees: AIDS deaths averted is negative
    const row = page.getByTestId('impact-table').locator('tbody tr').first();
    const deathsAverted = Number(
      (await row.locator('td').nth(2).innerText()).replace(/[^\d.-]/g, ''),
    );
    expect(deathsAverted).toBeLessThan(0);
  });
});
