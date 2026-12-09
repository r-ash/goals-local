import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { resultsTab } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

// Runs against `vite build && vite preview` (port 4173): the real service worker, not the dev server.
test.use({ baseURL: 'http://localhost:4173' });
test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

test('after one online visit, a cold offline reload loads the shell and the Project, and Run works', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  // The service worker must be active and controlling before we cut the network.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-status', 'offline');
  // The reload lands on the Project page (the route is in the URL hash): the Project loads from IndexedDB.
  await page.getByRole('link', { name: 'Goals', exact: true }).click();
  const list = page.getByRole('list', { name: 'Projects' });
  await expect(list.getByRole('link')).toHaveCount(1);
  await list.getByRole('link').first().click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await resultsTab(page).click();
  await expect(page.getByTestId('incidence-chart')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('incidence-chart').locator('.recharts-line-dot')).toHaveCount(41);
});
