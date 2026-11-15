import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { inputsTab, resultsTab, scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));
const SHOTS = resolve(root, '.scratch/history-ui-chart-editor/screenshots');
const SERIES = /Female · Medium-risk heterosexual/;

const num = async (page: Page, year: number) =>
  Number(await page.getByLabel(`Coverage ${year}`).inputValue());

/** Drag a chart point vertically with the real mouse. Negative dy is up. */
async function dragPoint(page: Page, year: number, dy: number) {
  const point = page.locator(`[role="slider"][data-year="${year}"]`);
  // wait until the chart has settled (the axis rescales after each saved Edit)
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

test.describe('Drag-to-edit PrEP coverage chart', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('lock 2027, drag 2030: interpolates between locks; Edit and lock persist; Results go out of date', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('lf-local:displayName', 'wandering_wombat'));
    await page.reload();
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await scenarioAction(page, 'Baseline scenario', 'Duplicate');
    await selectScenario(page, 'Baseline scenario (copy)');
    await page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }).click();
    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });

    const chart = page.getByTestId('series-drag-chart');
    await expect(chart).toBeVisible();
    await expect(chart.getByRole('img', { name: '2023: history, cannot be edited' })).toBeVisible();
    await expect(chart.locator('[data-year="2023"]')).toHaveAttribute('data-state', 'history');
    // history points cannot be dragged
    await expect(chart.locator('[data-year="2023"][role="slider"]')).toHaveCount(0);

    await page.getByTestId('values-details').locator('summary').click();

    // 1. drag 2027 up, then lock it with a right-click
    await dragPoint(page, 2027, -70);
    await expect.poll(() => num(page, 2027)).toBeGreaterThan(0);
    const v27 = await num(page, 2027);
    await chart.locator('[data-year="2027"]').click({ button: 'right' });
    await expect(page.getByRole('button', { name: 'Unlock 2027' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(chart.locator('[data-year="2027"]')).toHaveAttribute('data-state', 'locked');
    await expect(page.getByRole('button', { name: 'Lock 2028' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    const before = { 2026: await num(page, 2026), 2027: v27 };

    // locked point cannot be dragged
    await dragPoint(page, 2027, -50);
    expect(await num(page, 2027)).toBe(v27);

    // 2. drag 2030 up: 2028-2029 interpolate from the 2027 lock; later years hold the 2030 value
    await dragPoint(page, 2030, -70);
    await expect.poll(() => num(page, 2030)).toBeGreaterThan(v27);
    const v30 = await num(page, 2030);
    expect(await num(page, 2027)).toBe(v27);
    expect(await num(page, 2026)).toBe(before[2026]);
    const v28 = await num(page, 2028);
    const v29 = await num(page, 2029);
    expect(v28).toBeGreaterThan(v27);
    expect(v28).toBeLessThan(v29);
    expect(v29).toBeLessThan(v30);
    expect(await num(page, 2031)).toBe(v30);
    const lastRow = page.getByTestId('year-row').last();
    await expect(lastRow.locator('input')).toHaveValue(String(v30));

    // The Edit makes Results out of date; running changes the Impact
    await expect(page.locator('[data-status="out-of-date"]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });
    await resultsTab(page).click();
    const row = page.getByTestId('impact-table').locator('tbody tr').first();
    const averted = Number((await row.locator('td').nth(1).innerText()).replace(/[^\d.-]/g, ''));
    expect(averted).toBeGreaterThan(0);

    // Reload: the Edit and the lock persist
    await page.waitForTimeout(500);
    await page.reload();
    await inputsTab(page).click();
    await selectScenario(page, 'Baseline scenario (copy)');
    await page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }).click();
    await expect(page.getByRole('button', { name: 'Unlock 2027' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByLabel('Coverage 2030')).toHaveValue(String(v30));

    // Keyboard: ArrowUp on a free point saves an Edit
    await page.locator('[role="slider"][data-year="2033"]').focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByLabel('Coverage 2033')).toHaveValue(
      String(Math.round((v30 + 0.5) * 10) / 10),
    );

    // Revert clears the lock on this device
    await page.getByRole('button', { name: 'Revert to Baseline' }).click();
    await expect(page.getByRole('button', { name: 'Lock 2027' })).toBeVisible();

    // Screenshots for the visual self-check
    if (process.env.LF_SCREENSHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await dragPoint(page, 2027, -70);
      await chart.locator('[data-year="2027"]').click({ button: 'right' });
      await dragPoint(page, 2031, -90);
      await chart.locator('[data-year="2030"]').hover();
      for (const vp of [
        { name: '1440x900', width: 1440, height: 900 },
        { name: '1024x768', width: 1024, height: 768 },
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(250);
        await page.screenshot({
          path: resolve(SHOTS, `06-drag-chart-${vp.name}.png`),
          fullPage: true,
        });
      }
    }
  });
});
