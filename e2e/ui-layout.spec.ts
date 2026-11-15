import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { inputsTab, openScenarioMenu, resultsTab, scenarioAction, selectScenario } from './helpers';

const root = resolve(import.meta.dirname, '..');
const SA_PJNZ = resolve(root, 'fixtures/pjnz/SouthAfrica.PJNZ');
const wasmBuilt = existsSync(resolve(root, 'packages/model-wasm/build/lf_goals.wasm'));
const SHOTS = resolve(root, '.scratch/history-ui-chart-editor/screenshots');
const SERIES = /Female · Medium-risk heterosexual/;

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
];

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  const culprits =
    overflow > 0
      ? await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          return [...document.querySelectorAll('body *')]
            .filter((e) => e.getBoundingClientRect().right > w + 1)
            .slice(0, 5)
            .map((e) => e.tagName + '.' + String(e.className).slice(0, 60));
        })
      : [];
  expect(overflow, culprits.join(' | ')).toBeLessThanOrEqual(0);
}

test.describe('Project layout: sidebar, tabs, header', () => {
  test.skip(!wasmBuilt, 'run `pnpm build:wasm` first');

  test('sidebar rows stay compact, tabs work, the layout stacks when narrow, screenshots', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('lf-local:displayName', 'wandering_wombat'));
    await page.reload();
    const shot = async (name: string, vp: (typeof VIEWPORTS)[number]) => {
      if (!process.env.LF_SCREENSHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(250);
      await page.screenshot({ path: resolve(SHOTS, `01-${name}-${vp.name}.png`), fullPage: true });
    };

    // Project list with one Project
    await page.getByLabel('New Project from PJNZ').setInputFiles(SA_PJNZ);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await page.goto('/');
    await expect(page.getByRole('list', { name: 'Projects' }).getByRole('link')).toHaveCount(1);
    for (const vp of VIEWPORTS) await shot('project-list', vp);
    await page.getByRole('list', { name: 'Projects' }).getByRole('link').click();
    await page.setViewportSize({ width: 1440, height: 900 });

    // Two Scenarios, one with an Edit
    await scenarioAction(page, 'Baseline scenario', 'Duplicate');
    await scenarioAction(page, 'Baseline scenario (copy)', 'Rename');
    await page.getByLabel('Scenario name').fill('Scale up');
    await page.getByRole('button', { name: 'Save name' }).click();
    await selectScenario(page, 'Scale up');
    await page.getByTestId('prep-coverage-editor').getByRole('button', { name: SERIES }).click();
    await page.getByLabel('Reach (%)').fill('50');
    await page.getByLabel('by year').fill('2030');
    await page.getByRole('button', { name: 'Apply scale-up' }).click();
    await expect(page.getByLabel('Coverage 2030')).toHaveValue('50');

    // No Scenario row shows more than two visible buttons
    for (const item of await page
      .getByRole('list', { name: 'Scenarios' })
      .getByRole('listitem')
      .all()) {
      // (the visually hidden file input also has the button role; it is not a visible control)
      const buttons = item.locator('button');
      const visible: string[] = [];
      for (const b of await buttons.all())
        if (await b.isVisible()) visible.push((await b.evaluate((e) => e.outerHTML)).slice(0, 120));
      expect(visible.length, visible.join('\n')).toBeLessThanOrEqual(2);
    }

    // Every icon-only button has an accessible name
    const unnamed = await page
      .getByRole('button')
      .evaluateAll(
        (els) => els.filter((e) => !e.textContent?.trim() && !e.getAttribute('aria-label')).length,
      );
    expect(unnamed).toBe(0);
    await expect(page.getByRole('button', { name: 'History (coming soon)' })).toBeDisabled();

    for (const vp of VIEWPORTS) await shot('project-inputs', vp);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openScenarioMenu(page, 'Scale up');
    await shot('scenario-menu', VIEWPORTS[0]!);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Run all out-of-date' }).click();
    await expect(page.getByText('Results up to date')).toHaveCount(2, { timeout: 60_000 });
    await resultsTab(page).click();
    await expect(page.getByTestId('incidence-chart')).toBeVisible();
    for (const vp of VIEWPORTS) await shot('project-results', vp);

    // The last tab is remembered on this device
    await page.reload();
    await expect(resultsTab(page)).toHaveAttribute('aria-selected', 'true');
    await inputsTab(page).click();

    // Narrow screens: the sidebar stacks above the tabs and the page does not scroll sideways
    await page.setViewportSize({ width: 820, height: 900 });
    const sidebar = page.getByRole('list', { name: 'Scenarios' });
    const tablist = page.getByRole('tablist', { name: 'Project sections' });
    const sb = (await sidebar.boundingBox())!;
    const tb = (await tablist.boundingBox())!;
    expect(sb.y + sb.height).toBeLessThanOrEqual(tb.y);
    await noHorizontalScroll(page);
    await page.setViewportSize({ width: 400, height: 800 });
    await noHorizontalScroll(page);
    await resultsTab(page).click();
    await noHorizontalScroll(page);
  });
});
