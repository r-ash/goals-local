import { existsSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));

test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

const BASE = 'http://localhost:5173';
const SERIES_1 = /Female · Medium-risk heterosexual/;
const SERIES_2 = /Male · Medium-risk heterosexual/;

async function scaleUp(page: Page, series: RegExp, target: string) {
  await page.getByTestId('prep-coverage-editor').getByRole('button', { name: series }).click();
  await page.getByLabel('Reach (%)').fill(target);
  await page.getByLabel('by year').fill('2030');
  await page.getByRole('button', { name: 'Apply scale-up' }).click();
  await expect(page.getByLabel('Coverage 2030')).toHaveValue(target);
}

async function download(page: Page, dir: string, name: string): Promise<string> {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Project file' }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/\.lfproj$/);
  const path = join(dir, name);
  await dl.saveAs(path);
  return path;
}

test('Project file: A exports, offline B imports and edits, A imports B’s file and has both Edits', async ({
  browser,
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'lfproj-'));
  const a = await browser.newContext({ baseURL: BASE, acceptDownloads: true });
  const b = await browser.newContext({ baseURL: BASE, acceptDownloads: true });
  const pa = await a.newPage();
  const pb = await b.newPage();
  try {
    await pa.goto('/');
    await pa.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(pa.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario', {
      timeout: 60_000,
    });
    await pa.getByRole('button', { name: 'Edit inputs of Baseline scenario' }).click();
    await scaleUp(pa, SERIES_1, '30');
    const fileA = await download(pa, dir, 'a.lfproj');

    // B has no server connection at all: load the app, then go offline, then open the file.
    await pb.goto('/');
    await expect(pb.getByRole('heading', { name: 'Projects' })).toBeVisible();
    await b.setOffline(true);
    await pb.getByLabel('Open Project file').setInputFiles(fileA);
    await expect(pb.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario', {
      timeout: 30_000,
    });
    await pb.getByRole('button', { name: 'Edit inputs of Baseline scenario' }).click();
    const editorB = pb.getByTestId('prep-coverage-editor');
    await expect(editorB.getByRole('button', { name: SERIES_1 })).toContainText('edited');
    await scaleUp(pb, SERIES_2, '70');
    const fileB = await download(pb, dir, 'b.lfproj');

    // A edits something else meanwhile, then imports B's file: merge keeps everything.
    await scaleUp(pa, SERIES_1, '35');
    await pa.goto('/');
    await pa.getByLabel('Open Project file').setInputFiles(fileB);
    await expect(pa.getByRole('list', { name: 'Scenarios' })).toContainText('Baseline scenario', {
      timeout: 30_000,
    });
    await pa.getByRole('button', { name: 'Edit inputs of Baseline scenario' }).click();
    const editorA = pa.getByTestId('prep-coverage-editor');
    await expect(editorA.getByRole('button', { name: SERIES_1 })).toContainText('edited');
    await expect(editorA.getByRole('button', { name: SERIES_2 })).toContainText('edited');
    await editorA.getByRole('button', { name: SERIES_1 }).click();
    await expect(pa.getByLabel('Coverage 2030')).toHaveValue('35');
    // Still only one Project in A's list: it merged rather than duplicated.
    await pa.goto('/');
    await expect(pa.getByRole('list', { name: 'Projects' }).getByRole('link')).toHaveCount(1);
  } finally {
    await a.close();
    await b.close();
  }
});
