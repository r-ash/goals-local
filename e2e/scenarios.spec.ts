import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { openScenarioMenu, resultsTab, scenarioAction } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.describe('Scenarios: duplicate, rename, overlay, Impact', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('duplicate -> rename -> run both -> two lines per chart and an Impact row; deleting the Reference reassigns it', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });

    await scenarioAction(page, 'Baseline scenario', 'Duplicate');
    await scenarioAction(page, 'Baseline scenario (copy)', 'Rename');
    await page.getByLabel('Scenario name').fill('Scale up');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByRole('list', { name: 'Scenarios' })).toContainText('Scale up');

    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });
    await resultsTab(page).click();
    for (const id of ['incidence-chart', 'art-chart']) {
      await expect(page.getByTestId(id).locator('.recharts-line')).toHaveCount(2);
    }
    const table = page.getByTestId('impact-table');
    await expect(table.getByText('Scale up')).toBeVisible();
    await expect(table).toContainText('Infections averted');
    await expect(table).not.toContainText('Run this Scenario');

    // hiding a Scenario removes its line
    await page.getByLabel('Show Scale up in charts').uncheck();
    await expect(page.getByTestId('incidence-chart').locator('.recharts-line')).toHaveCount(1);

    // delete the Reference Scenario (the first); the remaining one becomes the reference
    await scenarioAction(page, 'Baseline scenario', /Delete/);
    await page.getByRole('button', { name: 'Confirm delete' }).click();
    await expect(page.getByRole('list', { name: 'Scenarios' }).getByRole('listitem')).toHaveCount(
      1,
    );
    await expect(page.getByText('Reference', { exact: true })).toBeVisible();
    await openScenarioMenu(page, 'Scale up');
    await expect(page.getByRole('menuitem', { name: /Delete/ })).toBeDisabled();
  });
});
