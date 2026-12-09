import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

const BASE = 'http://localhost:5173';
const SERIES_1 = /Female · Medium-risk heterosexual/;
const SERIES_2 = /Male · Medium-risk heterosexual/;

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

async function setNetwork(c: { context: BrowserContext; page: Page }, online: boolean) {
  await c.context.setOffline(!online);
  await c.page.evaluate((o) => window.dispatchEvent(new Event(o ? 'online' : 'offline')), online);
}

async function shareFromA(page: Page): Promise<string> {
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

async function scaleUp(page: Page, series: RegExp, target: string) {
  await page.getByTestId('prep-coverage-editor').getByRole('button', { name: series }).click();
  await page.getByLabel('Reach (%)').fill(target);
  await page.getByLabel('by year').fill('2030');
  await page.getByRole('button', { name: 'Apply scale-up' }).click();
  await expect(page.getByLabel('Coverage 2030')).toHaveValue(target);
}

/** Both Collaborators have the Project, have synced, then go offline. */
async function setUp(browser: Browser) {
  const a = await collaborator(browser, 'Thandi');
  const b = await collaborator(browser, 'Sipho');
  const link = await shareFromA(a.page);
  await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
    timeout: 20_000,
  });
  await b.page.goto(link);
  await expect(b.page.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario', {
    timeout: 60_000,
  });
  await expect(b.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'synced', {
    timeout: 20_000,
  });
  for (const c of [a, b]) {
    await expect(c.page.getByTestId('prep-coverage-editor')).toBeVisible();
  }
  await setNetwork(a, false);
  await setNetwork(b, false);
  await expect(a.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'offline');
  await expect(b.page.getByTestId('sync-status')).toHaveAttribute('data-status', 'offline');
  return { a, b };
}

test('the same series edited offline by two Collaborators shows a Conflict; adopting clears it for both', async ({
  browser,
}) => {
  const { a, b } = await setUp(browser);
  try {
    await scaleUp(a.page, SERIES_1, '30');
    await scaleUp(b.page, SERIES_1, '70');

    await setNetwork(a, true);
    await setNetwork(b, true);
    for (const c of [a, b]) {
      await expect(c.page.getByTestId('conflicts-badge')).toHaveText('Conflicts (1)', {
        timeout: 30_000,
      });
      await expect(
        c.page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES_1 }),
      ).toContainText('conflict');
    }

    // Both see the same kept version and the other one.
    const keptA = await a.page.getByTestId('conflict-kept').innerText();
    const keptB = await b.page.getByTestId('conflict-kept').innerText();
    expect(keptA.replace(/\(edited.*\)/, '')).toBe(keptB.replace(/\(edited.*\)/, ''));
    const keptName = keptA.includes('Thandi') ? 'Thandi' : 'Sipho';
    const otherName = keptName === 'Thandi' ? 'Sipho' : 'Thandi';
    for (const c of [a, b]) {
      await expect(c.page.getByTestId('conflict-other')).toContainText(
        `Also edited by ${otherName}`,
      );
    }

    // The collaborator whose version was not kept adopts it ("A adopts the other").
    const loser = keptName === 'Thandi' ? b : a;
    await loser.page.getByRole('button', { name: 'Use this version' }).click();
    for (const c of [a, b]) {
      await expect(c.page.getByTestId('conflicts-badge')).toHaveCount(0, { timeout: 30_000 });
      await expect(c.page.getByTestId('conflict-panel')).toHaveCount(0);
    }
    await expect(a.page.getByLabel('Coverage 2030')).toHaveValue(
      otherName === 'Thandi' ? '30' : '70',
    );
    await expect(b.page.getByLabel('Coverage 2030')).toHaveValue(
      otherName === 'Thandi' ? '30' : '70',
    );
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('Edits to different series offline merge silently: no Conflict', async ({ browser }) => {
  const { a, b } = await setUp(browser);
  try {
    await scaleUp(a.page, SERIES_1, '30');
    await scaleUp(b.page, SERIES_2, '70');
    await setNetwork(a, true);
    await setNetwork(b, true);
    for (const c of [a, b]) {
      const editor = c.page.getByTestId('prep-coverage-editor');
      await expect(editor.getByRole('button', { name: SERIES_1 })).toContainText('edited', {
        timeout: 30_000,
      });
      await expect(editor.getByRole('button', { name: SERIES_2 })).toContainText('edited', {
        timeout: 30_000,
      });
      await expect(c.page.getByTestId('conflicts-badge')).toHaveCount(0);
      await expect(c.page.getByTestId('series-conflict')).toHaveCount(0);
    }
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('choosing a Conflict in the Conflicts menu opens its tab and its series', async ({
  browser,
}) => {
  const { a, b } = await setUp(browser);
  const MALE = /^Male · Adults 15\+/;
  try {
    for (const [c, target] of [
      [a, '85'],
      [b, '95'],
    ] as const) {
      await c.page.getByRole('tab', { name: 'ART coverage' }).click();
      await c.page.getByTestId('art-coverage-editor').getByRole('button', { name: MALE }).click();
      await c.page.getByLabel('Reach (%)').fill(target);
      await c.page.getByLabel('by year').fill('2030');
      await c.page.getByRole('button', { name: 'Apply scale-up' }).click();
      await expect(c.page.getByTestId('art-detail')).toBeVisible();
    }
    await setNetwork(a, true);
    await setNetwork(b, true);
    await expect(a.page.getByTestId('conflicts-badge')).toHaveText('Conflicts (1)', {
      timeout: 30_000,
    });

    // Leave the ART tab (its editor unmounts, so nothing is selected any more), then use the menu.
    await a.page.getByRole('tab', { name: 'PrEP coverage' }).click();
    await expect(a.page.getByTestId('art-coverage-editor')).toHaveCount(0);
    await a.page.getByTestId('conflicts-badge').click();
    await a.page.getByRole('menuitem', { name: /ART coverage · Male/ }).click();

    await expect(a.page.getByRole('tab', { name: 'ART coverage' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const editor = a.page.getByTestId('art-coverage-editor');
    await expect(editor.getByRole('button', { name: MALE })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(a.page.getByTestId('art-detail').getByTestId('conflict-panel')).toBeVisible();
  } finally {
    await a.context.close();
    await b.context.close();
  }
});
