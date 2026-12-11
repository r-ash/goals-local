import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { scenarioAction } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

const BASE = 'http://localhost:5173';

/** A Collaborator: its own browser context, so its own IndexedDB and localStorage. */
async function collaborator(browser: Browser) {
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  return { context, page };
}

async function createProjectAndShare(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
  await expect(page.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const link = await page.getByLabel(/Anyone with this link/).inputValue();
  await page.keyboard.press('Escape');
  return link;
}

test('a shared link opens the same Project (and Scenarios) for another Collaborator', async ({
  browser,
}) => {
  const a = await collaborator(browser);
  const b = await collaborator(browser);
  try {
    // A names themselves, duplicates a Scenario, then shares.
    await a.page.goto('/');
    await expect(a.page.getByTestId('display-name')).toHaveText(/^[a-z]+_[a-z]+$/);
    await a.page.getByRole('button', { name: /Display name: .*Change/ }).click();
    await a.page.getByLabel('Name', { exact: true }).fill('Thandi');
    await a.page.getByRole('button', { name: 'Save display name' }).click();
    await expect(a.page.getByTestId('display-name')).toHaveText('Thandi');
    const link = await createProjectAndShare(a.page);
    await a.page.getByRole('button', { name: 'New Scenario' }).click();
    await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
      timeout: 20_000,
    });

    await b.page.goto(link);
    const scenarios = b.page.getByRole('list', { name: 'Scenarios' });
    await expect(scenarios).toContainText('Baseline scenario', { timeout: 60_000 });
    await expect(scenarios).toContainText('Scenario 2');
    // ... and it is now in B's local Project list (let B's copy settle before navigating away).
    await expect(b.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
      timeout: 20_000,
    });
    await b.page.goto('/');
    await expect(b.page.getByRole('list', { name: 'Projects' }).getByRole('link')).toHaveCount(1);
    // B got a generated display name of their own (separate storage), not A's.
    await expect(b.page.getByTestId('display-name')).toHaveText(/^[a-z]+_[a-z]+$/);
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('offline changes sync to a Collaborator when the connection returns', async ({ browser }) => {
  const a = await collaborator(browser);
  const b = await collaborator(browser);
  try {
    const link = await createProjectAndShare(a.page);
    await b.page.goto(link);
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).toContainText(
      'Baseline scenario',
      { timeout: 60_000 },
    );
    await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
      timeout: 20_000,
    });

    await a.context.setOffline(true);
    await a.page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'offline');
    await scenarioAction(a.page, 'Baseline scenario', 'Rename');
    await a.page.getByLabel('Scenario name').fill('Renamed offline');
    await a.page.getByRole('button', { name: 'Save name' }).click();
    await expect(a.page.getByRole('list', { name: 'Scenarios' })).toContainText('Renamed offline');

    await b.page.waitForTimeout(3000);
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).not.toContainText(
      'Renamed offline',
    );

    await a.context.setOffline(false);
    await a.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).toContainText('Renamed offline', {
      timeout: 20_000,
    });
    await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
      timeout: 20_000,
    });
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('the header switch takes this device offline by hand, and back online syncs what changed', async ({
  browser,
}) => {
  const a = await collaborator(browser);
  const b = await collaborator(browser);
  try {
    const link = await createProjectAndShare(a.page);
    await b.page.goto(link);
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).toContainText(
      'Baseline scenario',
      { timeout: 60_000 },
    );
    const status = a.page.getByTestId('sync-status');
    await expect(status).toHaveAttribute('data-status', 'synced', { timeout: 20_000 });

    await a.page.getByRole('button', { name: /Sync status/ }).click();
    await expect(a.page.getByTestId('sync-explanation')).toContainText('Online');
    await a.page.getByRole('menuitemcheckbox', { name: /Online/ }).click();
    await expect(a.page.getByTestId('sync-explanation')).toContainText('saved on this device only');
    await a.page.keyboard.press('Escape');
    await expect(status).toHaveAttribute('data-status', 'offline');

    // Still offline after a reload of the tab.
    await a.page.reload();
    await expect(status).toHaveAttribute('data-paused', 'true');
    await expect(status).toHaveAttribute('data-status', 'offline');

    await scenarioAction(a.page, 'Baseline scenario', 'Rename');
    await a.page.getByLabel('Scenario name').fill('Renamed while switched off');
    await a.page.getByRole('button', { name: 'Save name' }).click();
    await b.page.waitForTimeout(3000);
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).not.toContainText(
      'Renamed while switched off',
    );

    await a.page.getByRole('button', { name: /Sync status/ }).click();
    await a.page.getByRole('menuitemcheckbox', { name: /Online/ }).click();
    await a.page.keyboard.press('Escape');
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).toContainText(
      'Renamed while switched off',
      { timeout: 20_000 },
    );
    await expect(status).toHaveAttribute('data-status', 'synced', { timeout: 20_000 });
  } finally {
    await a.context.close();
    await b.context.close();
  }
});
