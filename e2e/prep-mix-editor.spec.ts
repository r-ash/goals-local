import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { inputsSubTab, inputsTab, resultsTab, scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

// Female medium-risk heterosexual: SouthAfrica.PJNZ has a non-zero PrEP product mix there.
const SERIES = /Female · Medium-risk heterosexual/;

test.describe('PrEP product mix editor', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('switching oral to 50% oral / 50% injectable 6-month from 2027 changes infections', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });

    // Scenario A: PrEP coverage scale-up to 60% by 2030, mix as in the Baseline
    await scenarioAction(page, 'Baseline scenario', 'Duplicate');
    await selectScenario(page, 'Baseline scenario (copy)');
    await page
      .getByRole('group', { name: 'PrEP coverage series' })
      .getByRole('button', { name: SERIES })
      .click();
    await page.getByLabel('Reach (%)').fill('60');
    await page.getByLabel('by year').fill('2030');
    await page.getByRole('button', { name: 'Apply scale-up' }).click();
    await expect(page.getByLabel('Coverage 2030')).toHaveValue('60');

    // Scenario B: a copy of A (same coverage), with the mix switched from 2027
    await scenarioAction(page, 'Baseline scenario (copy)', 'Duplicate');
    await selectScenario(page, 'Baseline scenario (copy) (copy)');
    await inputsSubTab(page, 'PrEP product mix').click();
    const mix = page.getByTestId('prep-mix-editor');
    await mix
      .getByRole('group', { name: 'PrEP product mix series' })
      .getByRole('button', { name: SERIES })
      .click();
    const oralBefore = await mix.getByLabel('Oral daily 2030', { exact: true }).inputValue();
    expect(Number(oralBefore)).toBeGreaterThan(0);

    await mix.getByLabel('Target share Oral daily').fill('50');
    await mix.getByLabel('Target share Injectable 6-month (lenacapavir)').fill('50');
    await mix.getByLabel('From year').fill('2027');
    await mix.getByRole('button', { name: 'Apply mix' }).click();
    await expect(mix.getByLabel('Oral daily 2027', { exact: true })).toHaveValue('50');
    await expect(mix.getByTestId('mix-sum-2030')).toHaveText('100%');
    await mix.getByRole('button', { name: 'Save mix' }).click();
    await expect(mix.getByRole('button', { name: SERIES })).toContainText('edited');

    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(3, { timeout: 90_000 });
    await resultsTab(page).click();
    const rows = page.getByTestId('impact-table').locator('tbody tr');
    await expect(rows).toHaveCount(2);
    const num = async (i: number) =>
      Number((await rows.nth(i).locator('td').nth(1).innerText()).replace(/[^\d.-]/g, ''));
    const averted = [await num(0), await num(1)];
    console.log(`infections averted [coverage only, coverage + injectable mix]: ${averted}`);
    expect(averted[0]).toBeGreaterThan(0);
    // different, and (injectable is more effective / better adhered than oral daily) more averted
    expect(averted[1]).not.toBe(averted[0]);
    expect(averted[1]).toBeGreaterThan(averted[0]!);

    // the mix Edit persists across reload
    await page.waitForTimeout(500);
    await page.reload();
    await inputsTab(page).click();
    await selectScenario(page, 'Baseline scenario (copy) (copy)');
    await inputsSubTab(page, 'PrEP product mix').click();
    await page.getByTestId('prep-mix-editor').getByRole('button', { name: SERIES }).click();
    await expect(
      page.getByTestId('prep-mix-editor').getByLabel('Injectable 6-month (lenacapavir) 2027'),
    ).toHaveValue('50');
  });
});
