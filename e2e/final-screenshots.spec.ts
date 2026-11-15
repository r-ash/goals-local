import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  inputsSubTab,
  inputsTab,
  openScenarioMenu,
  resultsTab,
  scenarioAction,
  selectScenario,
} from './helpers';

// Screenshot pass for the final polish review. Only runs with LF_SCREENSHOTS=1.
const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));
const SHOTS = resolve(root, '.scratch/history-ui-chart-editor/screenshots');
const SERIES = /Female · Medium-risk heterosexual/;
const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
];

test.skip(!process.env.LF_SCREENSHOTS || !wasmBuilt, 'set LF_SCREENSHOTS=1 and build the WASM');

test('final screenshots of every main screen', async ({ page }) => {
  mkdirSync(SHOTS, { recursive: true });
  const shot = async (name: string, fullPage = true) => {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(300);
      await page.screenshot({ path: resolve(SHOTS, `final-${name}-${vp.name}.png`), fullPage });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('lf-local:displayName', 'wandering_wombat'));
  await page.reload();
  await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await page.goto('/');
  await shot('project-list');
  await page.getByRole('list', { name: 'Projects' }).getByRole('link').click();

  await scenarioAction(page, 'Baseline scenario', 'Duplicate');
  await scenarioAction(page, 'Baseline scenario (copy)', 'Rename');
  await page.getByLabel('Scenario name').fill('Scale up');
  await page.getByRole('button', { name: 'Save name' }).click();
  await selectScenario(page, 'Scale up');
  const prep = page.getByTestId('prep-coverage-editor');
  await prep.getByRole('button', { name: SERIES }).click();
  await page.getByLabel('Reach (%)').fill('50');
  await page.getByLabel('by year').fill('2030');
  await page.getByRole('button', { name: 'Apply scale-up' }).click();
  await expect(page.getByLabel('Coverage 2030')).toHaveValue('50');
  // lock 2027 (right-click) so the chart shows all three point states
  await page.locator('[role="slider"][data-year="2027"]').click({ button: 'right' });
  await expect(page.getByRole('button', { name: 'Unlock 2027' })).toBeVisible();
  await shot('inputs-prep-coverage');

  await inputsSubTab(page, 'PrEP product mix').click();
  const mixEd = page.getByTestId('prep-mix-editor');
  await mixEd.getByRole('button', { name: /Male · Low-risk/ }).click();
  await mixEd.getByLabel('Target share Oral daily').fill('40');
  await mixEd.getByLabel('Target share Injectable 6-month (lenacapavir)').fill('60');
  await mixEd.getByLabel('From year').fill('2035');
  await mixEd.getByLabel(/Transition linearly/).check();
  await mixEd.getByRole('button', { name: 'Apply mix' }).click();
  await mixEd.getByRole('button', { name: 'Save mix' }).click();
  await expect(page.getByTestId('mix-chart').locator('.recharts-area-area')).toHaveCount(2);
  await shot('inputs-product-mix');

  await inputsSubTab(page, 'ART coverage').click();
  await page
    .getByTestId('art-coverage-editor')
    .getByRole('button', { name: /Female/ })
    .click();
  await expect(page.getByTestId('series-drag-chart')).toBeVisible();
  await shot('inputs-art-coverage');

  await inputsSubTab(page, 'PrEP coverage').click();
  await openScenarioMenu(page, 'Scale up');
  await shot('scenario-menu', false);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Run all out-of-date' }).click();
  await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });
  await resultsTab(page).click();
  await expect(page.getByTestId('incidence-chart')).toBeVisible();
  await shot('results');

  await inputsTab(page).click();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'History' })).toBeVisible();
  await shot('history-blade', false);
});
