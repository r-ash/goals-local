import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { inputsTab, resultsTab, scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

// Female medium-risk heterosexual: SouthAfrica.PJNZ has a non-zero PrEP product mix there.
const SERIES = /Female · Medium-risk heterosexual/;

test.describe('PrEP coverage editor', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('scale-up lowers new infections (Impact > 0); Edit persists across reload; Revert restores the Baseline', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });

    await scenarioAction(page, 'Baseline scenario', 'Duplicate');
    await selectScenario(page, 'Baseline scenario (copy)');
    await page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }).click();
    const baselineValue = await page.getByLabel('Coverage 2030').inputValue();

    await page.getByLabel('Reach (%)').fill('60');
    await page.getByLabel('by year').fill('2030');
    await page.getByRole('button', { name: 'Apply scale-up' }).click();
    await expect(page.getByLabel('Coverage 2030')).toHaveValue('60');
    await expect(
      page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }),
    ).toContainText('edited');
    await expect(page.getByTestId('prep-no-mix-warning')).toHaveCount(0);

    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });
    await resultsTab(page).click();
    const row = page.getByTestId('impact-table').locator('tbody tr').first();
    const averted = Number((await row.locator('td').nth(1).innerText()).replace(/[^\d.-]/g, ''));
    expect(averted).toBeGreaterThan(0);

    await inputsTab(page).click();
    await page.getByTestId('values-details').locator('summary').click();
    // a further Edit makes the Scenario's Results Out of date
    await page.getByLabel('Coverage 2030').fill('70');
    await page.getByLabel('Coverage 2030').blur();
    await expect(page.locator('[data-status="out-of-date"]')).toHaveCount(1);

    // reload: the Edit persisted
    await page.waitForTimeout(500);
    await page.reload();
    await inputsTab(page).click();
    await selectScenario(page, 'Baseline scenario (copy)');
    await page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }).click();
    await expect(
      page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }),
    ).toContainText('edited');
    await expect(page.getByLabel('Coverage 2030')).toHaveValue('70');

    // Revert -> back to Baseline
    await page.getByRole('button', { name: 'Revert to Baseline' }).click();
    await expect(
      page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }),
    ).not.toContainText('edited');
    await expect(page.getByLabel('Coverage 2030')).toHaveValue(baselineValue);
  });
});
