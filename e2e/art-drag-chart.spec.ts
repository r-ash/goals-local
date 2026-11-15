import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { inputsSubTab, inputsTab, resultsTab, scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));
const SHOTS = resolve(root, '.scratch/history-ui-chart-editor/screenshots');

const num = async (page: Page, year: number) =>
  Number(await page.getByLabel(`ART coverage ${year}`).inputValue());

/** Drag a chart point vertically with the real mouse. Negative dy is up. */
async function dragPoint(page: Page, year: number, dy: number) {
  const point = page.locator(`[role="slider"][data-year="${year}"]`);
  let box = (await point.boundingBox())!;
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(100);
    const next = (await point.boundingBox())!;
    const still = Math.abs(next.y - box.y) < 0.5 && Math.abs(next.x - box.x) < 0.5;
    box = next;
    if (still) break;
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + dy / 2, { steps: 6 });
  await page.mouse.move(x, y + dy, { steps: 6 });
  await page.mouse.up();
}

test.describe('Drag-to-edit ART coverage chart and PrEP mix chart', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('drag ART 2030 up: Values show the ramp, Run changes people on ART; mix chart renders', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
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
    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });

    const chart = art.getByTestId('series-drag-chart');
    await expect(chart).toBeVisible();
    await art.getByTestId('values-details').locator('summary').click();
    const base2030 = await num(page, 2030);

    await dragPoint(page, 2030, -40);
    await expect.poll(() => num(page, 2030)).toBeGreaterThan(base2030);
    const v30 = await num(page, 2030);
    // the ramp: strictly increasing from the base-year anchor up to 2030, then held
    const ramp = [];
    for (let y = 2026; y <= 2029; y++) ramp.push(await num(page, y));
    for (let i = 1; i < ramp.length; i++) expect(ramp[i]).toBeGreaterThan(ramp[i - 1]!);
    expect(ramp[3]).toBeLessThan(v30);
    expect(await num(page, 2031)).toBe(v30);
    await expect(art.getByRole('button', { name: /Female/ })).toContainText('edited');

    await expect(page.locator('[data-status="out-of-date"]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });
    await resultsTab(page).click();
    const onArt = async (col: number) =>
      Number(
        await page
          .getByTestId('art-chart-data')
          .locator('tr[data-year="2030"] td')
          .nth(col)
          .innerText(),
      );
    expect(await onArt(1)).not.toBe(await onArt(0));

    // PrEP product mix: read-only stacked chart
    await inputsTab(page).click();
    await inputsSubTab(page, 'PrEP product mix').click();
    await page.getByTestId('prep-mix-editor').getByRole('button').first().click();
    await expect(page.getByTestId('mix-chart')).toBeVisible();

    if (process.env.LF_SCREENSHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      const mixEd = page.getByTestId('prep-mix-editor');
      await mixEd.getByRole('button', { name: /Male · Low-risk/ }).click();
      await mixEd.getByLabel('Target share Oral daily').fill('40');
      await mixEd.getByLabel('Target share Injectable 6-month (lenacapavir)').fill('60');
      await mixEd.getByLabel('From year').fill('2035');
      await mixEd.getByLabel(/Transition linearly/).check();
      await mixEd.getByRole('button', { name: 'Apply mix' }).click();
      await mixEd.getByRole('button', { name: 'Save mix' }).click();
      await expect(page.getByTestId('mix-chart').locator('.recharts-area-area')).toHaveCount(2);
      for (const vp of [
        { name: '1440x900', width: 1440, height: 900 },
        { name: '1024x768', width: 1024, height: 768 },
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(250);
        await page.screenshot({
          path: resolve(SHOTS, `07-mix-chart-${vp.name}.png`),
          fullPage: true,
        });
      }
      await inputsSubTab(page, 'ART coverage').click();
      await art.getByRole('button', { name: /Female/ }).click();
      for (const vp of [
        { name: '1440x900', width: 1440, height: 900 },
        { name: '1024x768', width: 1024, height: 768 },
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(250);
        await page.screenshot({
          path: resolve(SHOTS, `07-art-chart-${vp.name}.png`),
          fullPage: true,
        });
      }
    }
  });
});
