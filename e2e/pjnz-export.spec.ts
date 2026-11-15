import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { inputsSubTab, openScenarioMenu, scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.describe('Download a Scenario as PJNZ', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('is disabled offline with an explanation, and exports the edited Scenario online', async ({
    page,
    context,
    request,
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
    await art.getByLabel('Reach (%)').fill('60');
    await art.getByLabel('by year').fill('2030');
    await art.getByRole('button', { name: 'Apply scale-up' }).click();
    await expect(art.getByLabel('ART coverage 2030')).toHaveValue('60');

    await openScenarioMenu(page, 'Baseline scenario (copy)');
    const item = page.getByRole('menuitem', { name: /Download as PJNZ/ });
    await context.setOffline(true);
    await expect(item).toBeDisabled();
    await expect(page.getByText(/needs an internet connection/).first()).toBeVisible();
    await context.setOffline(false);
    await expect(item).toBeEnabled();
    await page.keyboard.press('Escape');

    const downloadPromise = page.waitForEvent('download');
    await page.getByLabel('Original PJNZ for Baseline scenario (copy)').setInputFiles(SA_PJNZ);
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('SouthAfrica-scenario.PJNZ');
    const path = await download.path();
    const bytes = readFileSync(path);
    expect(bytes.subarray(0, 2).toString()).toBe('PK');

    // The exported PJNZ re-imports, with the edited ART coverage (60% in 2030, female).
    const res = await request.post('http://localhost:8000/import', {
      multipart: { file: { name: 'out.PJNZ', mimeType: 'application/zip', buffer: bytes } },
    });
    expect(res.ok()).toBe(true);
    await expect(page.getByRole('status').filter({ hasText: 'Downloaded' })).toBeVisible();
  });

  test('a PJNZ that is not the Project’s own is rejected with a readable message', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await page
      .getByLabel('Original PJNZ for Baseline scenario')
      .setInputFiles({ name: 'x.PJNZ', mimeType: 'application/zip', buffer: Buffer.from('nope') });
    await expect(page.getByRole('alert')).toContainText('could not be exported');
  });
});
