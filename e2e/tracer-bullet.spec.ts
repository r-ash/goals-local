import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { resultsTab } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

async function upload(page: Page, file: string) {
  await page.goto('/');
  await page.getByLabel('New Project from PJNZ').setInputFiles(file);
}

async function runAndCheckChart(page: Page) {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await resultsTab(page).click();
  await expect(page.getByTestId('incidence-chart')).toBeVisible({ timeout: 60_000 });
  // 2010..2050 inclusive = 41 points
  await expect(page.getByTestId('incidence-chart').locator('.recharts-line-dot')).toHaveCount(41);
}

test.describe('tracer bullet: PJNZ -> local Project -> Run -> chart', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('upload, open, run, and see the incidence chart for 2010-2050', async ({ page }) => {
    await upload(page, SA_PJNZ);
    // creating the Project navigates to it
    await expect(page.getByRole('heading', { level: 2 })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/Goals base year \d{4}/)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario');
    await runAndCheckChart(page);
  });

  test('the Project is still listed and openable after a reload', async ({ page }) => {
    await upload(page, SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await page.goto('/');
    await page.reload();
    const list = page.getByRole('list', { name: 'Projects' });
    await expect(list.getByRole('link')).toHaveCount(1);
    await list.getByRole('link').first().click();
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible();
  });

  test('works offline after the Project exists: reload, open, Run', async ({ page, context }) => {
    // Until the PWA app shell (issue 12) exists, "offline" is simulated by replaying the
    // responses the app shell received while online (route fulfil happens before the network).
    const cache = new Map<
      string,
      { status: number; headers: Record<string, string>; body: Buffer }
    >();
    context.on('response', async (res) => {
      if (
        res.status() !== 200 ||
        res.request().method() !== 'GET' ||
        !res.url().startsWith('http://localhost:5173')
      )
        return;
      try {
        cache.set(res.url(), {
          status: res.status(),
          headers: res.headers(),
          body: await res.body(),
        });
      } catch {
        /* redirects etc. */
      }
    });
    await upload(page, SA_PJNZ);
    await runAndCheckChart(page); // also warms the worker + WASM into the cache
    await page.goto('/');
    await page.reload();
    await expect(page.getByRole('list', { name: 'Projects' })).toBeVisible();

    await replayShell(context, cache);
    await context.setOffline(true);
    await page.reload(); // app shell served from the cache, Project data from IndexedDB
    const list = page.getByRole('list', { name: 'Projects' });
    await expect(list.getByRole('link')).toHaveCount(1);
    await list.getByRole('link').first().click();
    await runAndCheckChart(page);
  });

  test('a non-PJNZ upload shows a readable error', async ({ page }) => {
    await upload(page, resolve(root, 'package.json'));
    await expect(page.getByRole('alert')).toContainText(/could not be imported|importer/i, {
      timeout: 30_000,
    });
    await expect(page.getByRole('list', { name: 'Projects' })).toHaveCount(0);
  });
});

async function replayShell(
  context: BrowserContext,
  cache: Map<string, { status: number; headers: Record<string, string>; body: Buffer }>,
) {
  await context.route('http://localhost:5173/**', async (route) => {
    const hit = cache.get(route.request().url());
    if (hit) {
      const headers = { 'content-type': hit.headers['content-type'] ?? 'application/octet-stream' };
      await route.fulfill({ status: hit.status, headers, body: hit.body });
    } else {
      await route.abort('internetdisconnected');
    }
  });
}
