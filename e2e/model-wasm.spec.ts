import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const built = existsSync(
  resolve(import.meta.dirname, '../packages/model-wasm/build/lf_goals.wasm'),
);

test.describe('WASM Goals model in a Web Worker', () => {
  test.skip(!built, 'run `pnpm build:wasm` first');

  test('runs the South Africa Baseline and displays a number', async ({ page }) => {
    await page.goto('/model-smoke.html');
    await expect(page.locator('#status')).toHaveText('Done', { timeout: 60_000 });
    const infections = Number((await page.locator('#result').textContent()) ?? NaN);
    expect(infections).toBeGreaterThan(1000);
    const timing = await page.locator('#timing').textContent();
    const roundtrip = await page.locator('#roundtrip').textContent();
    console.log(`[browser worker] model ${timing} ms, round trip ${roundtrip} ms`);
  });
});
