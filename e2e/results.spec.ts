import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { resultsTab } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

const CHARTS = [
  'new-infections-chart',
  'incidence-chart',
  'prevalence-chart',
  'art-chart',
  'aids-deaths-chart',
];

test.describe('Results: Indicators, Run, Out of date, local cache', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('Run shows five charts; reload shows them from cache; an Edit makes them Out of date; Run clears it', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    const run = page.getByRole('button', { name: 'Run', exact: true });
    await expect(run).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('No Results yet')).toBeVisible();

    await run.click();
    await resultsTab(page).click();
    for (const id of CHARTS) await expect(page.getByTestId(id)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Results up to date')).toBeVisible();
    await expect(page.getByText(/Goals base year \d{4}/).first()).toBeVisible();

    // reload: charts come from the local cache without Run
    await page.reload();
    for (const id of CHARTS) await expect(page.getByTestId(id)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Results up to date')).toBeVisible();

    // test-only hook adds an Edit until the editors exist
    await page.evaluate(() =>
      (
        window as unknown as {
          __lfTest: { addEdit(i: number, k: string, v: number[]): Promise<void> };
        }
      ).__lfTest.addEdit(0, 'art_cov|male', Array(81).fill(0.5)),
    );
    await expect(page.getByText('Results out of date')).toBeVisible();
    await expect(page.getByTestId('incidence-chart')).toBeVisible(); // old Results still shown
    await page.reload();
    await expect(page.getByText('Results out of date')).toBeVisible();

    await run.click();
    await expect(page.getByText('Results up to date')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Results out of date')).toHaveCount(0);
  });
});
