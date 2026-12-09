import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));
const SHOTS = resolve(root, '.scratch/history-ui-chart-editor/screenshots');
const BASE = 'http://localhost:5173';
const SERIES = /Female · Medium-risk heterosexual/;

test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

async function collaborator(browser: Browser, name: string) {
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate((n) => localStorage.setItem('lf-local:displayName', n), name);
  await page.reload();
  return { context, page };
}

const blade = (page: Page) => page.getByRole('dialog', { name: 'History' });

test('two Collaborators see each other in History, live', async ({ browser }) => {
  const a = await collaborator(browser, 'wandering_wombat');
  const b = await collaborator(browser, 'curious_kudu');
  try {
    await a.page.setViewportSize({ width: 1440, height: 900 });
    await a.page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(a.page.getByRole('list', { name: 'Scenarios' })).toContainText(
      'Baseline scenario',
      { timeout: 60_000 },
    );
    await a.page.getByRole('button', { name: 'Share', exact: true }).click();
    const link = await a.page.getByLabel(/Anyone with this link/).inputValue();
    await a.page.keyboard.press('Escape');

    // A renames a Scenario and sets a PrEP coverage Edit.
    await scenarioAction(a.page, 'Baseline scenario', 'Rename');
    await a.page.getByLabel('Scenario name').fill('Scale up');
    await a.page.getByRole('button', { name: 'Save name' }).click();
    await selectScenario(a.page, 'Scale up');
    await a.page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }).click();
    await a.page.getByLabel('Reach (%)').fill('50');
    await a.page.getByLabel('by year').fill('2030');
    await a.page.getByRole('button', { name: 'Apply scale-up' }).click();
    await expect(a.page.getByLabel('Coverage 2030')).toHaveValue('50');
    await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
      timeout: 20_000,
    });

    // B opens History and sees both, attributed to A.
    await b.page.goto(link);
    await expect(b.page.getByRole('list', { name: 'Scenarios' })).toContainText('Scale up', {
      timeout: 60_000,
    });
    await b.page.getByRole('button', { name: 'History', exact: true }).click();
    const bBlade = blade(b.page);
    await expect(bBlade).toBeVisible();
    await expect(
      bBlade.getByTestId('history-entry').filter({ hasText: 'renamed Scenario' }),
    ).toContainText('wandering_wombat', { timeout: 20_000 });
    const editRow = bBlade.getByTestId('history-entry').filter({ hasText: 'set PrEP coverage' });
    await expect(editRow).toContainText('wandering_wombat', { timeout: 20_000 });
    await expect(editRow).toContainText('2030:');
    await editRow.getByRole('button', { name: /Show changed years/ }).click();
    await expect(editRow.getByRole('table')).toContainText('50%');
    if (process.env.LF_SCREENSHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await b.page.setViewportSize({ width: 1440, height: 900 });
      await b.page.waitForTimeout(400);
      await b.page.screenshot({ path: resolve(SHOTS, '04-history-blade-1440x900.png') });
      await b.page.setViewportSize({ width: 1024, height: 768 });
      await b.page.waitForTimeout(400);
      await b.page.screenshot({ path: resolve(SHOTS, '04-history-blade-1024x768.png') });
      await b.page.setViewportSize({ width: 1280, height: 720 });
    }

    // A opens History too, then B makes an Edit and A's open History updates live.
    await a.page.getByRole('button', { name: 'History', exact: true }).click();
    await expect(blade(a.page)).toBeVisible();
    const before = await blade(a.page).getByTestId('history-entry').count();
    await b.page.keyboard.press('Escape');
    await selectScenario(b.page, 'Scale up');
    await b.page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }).click();
    await b.page.getByLabel('Reach (%)').fill('40');
    await b.page.getByLabel('by year').fill('2032');
    await b.page.getByRole('button', { name: 'Apply scale-up' }).click();
    await expect(b.page.getByLabel('Coverage 2032')).toHaveValue('40');
    await expect(blade(a.page).getByTestId('history-entry')).toHaveCount(before + 1, {
      timeout: 20_000,
    });
    const top = blade(a.page).getByTestId('history-entry').first();
    await expect(top).toContainText('curious_kudu');
    await expect(top).toContainText('set PrEP coverage');
  } finally {
    await a.context.close();
    await b.context.close();
  }
});
