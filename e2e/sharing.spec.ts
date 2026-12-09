import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

const BASE = 'http://localhost:5173';

async function collaborator(browser: Browser, name: string) {
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  await page.addInitScript((n) => {
    try {
      localStorage.setItem('lf-local:displayName', n);
    } catch {
      /* ignore */
    }
  }, name);
  return { context, page };
}

test('who is on a Project: only you, then who is here now, then who has opened it', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const a = await collaborator(browser, 'Thandi');
  const b = await collaborator(browser, 'Sipho');
  try {
    await a.page.goto('/');
    await a.page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(a.page.getByRole('list', { name: 'Scenarios' })).toContainText(
      'Baseline scenario',
      { timeout: 60_000 },
    );
    const indicator = a.page.getByTestId('people-indicator');
    await expect(indicator).toHaveAccessibleName('People on this Project: Thandi (you)');
    await indicator.hover();
    await expect(a.page.getByRole('tooltip')).toHaveText('Only you so far');

    // The indicator opens the share dialog: the link, and only you on the Project.
    await indicator.click();
    const dialog = a.page.getByRole('dialog', { name: /Share/ });
    await expect(dialog.getByTestId('project-people')).toHaveText(/Thandi \(you\)\s*Here now/);
    await expect(dialog).toContainText('Nobody else has opened this Project yet');
    const link = await dialog.getByLabel(/Anyone with this link/).inputValue();
    await a.page.keyboard.press('Escape');
    await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
      timeout: 20_000,
    });

    // Sipho opens the link: both see each other here now.
    await b.page.goto(link);
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).toContainText(
      'Baseline scenario',
      { timeout: 60_000 },
    );
    await expect(indicator).toHaveAccessibleName(/Sipho, here now/, { timeout: 20_000 });
    await expect(b.page.getByTestId('people-indicator')).toHaveAccessibleName(/Thandi, here now/, {
      timeout: 20_000,
    });
    await a.page.getByRole('button', { name: 'Share', exact: true }).click();
    const people = a.page.getByTestId('project-people').getByRole('listitem');
    await expect(people).toHaveCount(2);
    await expect(people.nth(1)).toContainText('Sipho');
    await expect(people.nth(1)).toContainText('Here now');
    await a.page.keyboard.press('Escape');

    // Sipho leaves: still on the Project, no longer here now.
    await b.page.goto('/');
    // (a goodbye on leaving; the 15 s presence timeout is the fallback)
    await expect(indicator).toHaveAccessibleName('People on this Project: Thandi (you); Sipho', {
      timeout: 10_000,
    });

    // The Projects list shows it is shared.
    await a.page.goto('/');
    await expect(a.page.getByTestId('project-sharing')).toHaveText(/Shared with 1 other/);
    await expect(b.page.getByTestId('project-sharing')).toHaveText(/Shared with 1 other/);
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('a Project nobody else has opened says "Only you so far" on the Projects list', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
  await expect(page.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario', {
    timeout: 60_000,
  });
  await page.goto('/');
  const sharing = page.getByTestId('project-sharing');
  await expect(sharing).toContainText('Only you so far');
  await expect(sharing.getByRole('button', { name: 'Copy share link' })).toBeVisible();
});

test('offline: every face is greyed, and the dialog says you are offline and why', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
  await expect(page.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario', {
    timeout: 60_000,
  });
  const indicator = page.getByTestId('people-indicator');
  await expect(indicator).not.toHaveAttribute('data-offline');

  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-status', 'offline');
  await expect(indicator).toHaveAttribute('data-offline', 'true');
  await expect(indicator).toHaveAccessibleName(/You are offline/);
  await indicator.hover();
  await expect(page.getByRole('tooltip')).toContainText('will sync with everyone');

  await indicator.click();
  const youOffline = page.getByTestId('you-offline');
  await expect(youOffline).toHaveText('You’re offline');
  await youOffline.hover();
  await expect(page.getByRole('tooltip')).toContainText('saved on this device');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(indicator).not.toHaveAttribute('data-offline', { timeout: 20_000 });
});
