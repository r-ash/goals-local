import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { resultsTab } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));
const pyodideAssets = existsSync(resolve(root, 'apps/web/public/pyodide/manifest.json'));

// Real service worker (the production build served by `vite preview`).
test.use({ baseURL: 'http://localhost:4173' });
test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');
test.skip(
  !pyodideAssets,
  'Pyodide assets missing: run `pnpm --filter @lf-local/web prepare:pyodide`',
);

test('with the offline import tools downloaded, a Project can be created from a PJNZ with no connection at all', async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await page.getByText('Offline tools', { exact: true }).click();
  await page.getByRole('button', { name: /Download offline import tools/ }).click();
  await expect(page.getByTestId('offline-import-ready')).toBeVisible({ timeout: 240_000 });

  await context.setOffline(true);
  await page.reload();
  await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
  await expect(page.getByRole('alert')).toContainText('Could not reach the importer');
  await page.getByRole('button', { name: 'Create Project offline' }).click();

  await expect(page.getByText(/Goals base year 2025/)).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario');
  // and the model runs on the offline-created Baseline
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await resultsTab(page).click();
  await expect(page.getByTestId('incidence-chart')).toBeVisible({ timeout: 60_000 });
});
