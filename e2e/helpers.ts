import type { Locator, Page } from '@playwright/test';

/** Open a Scenario's `⋯` menu in the sidebar and choose an item (by accessible name). */
export async function scenarioAction(
  page: Page,
  scenarioName: string,
  item: string | RegExp,
): Promise<void> {
  await openScenarioMenu(page, scenarioName);
  await page.getByRole('menuitem', { name: item }).click();
}

export async function openScenarioMenu(page: Page, scenarioName: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${scenarioName}`, exact: true }).click();
}

/** Select a Scenario in the sidebar so the Inputs tab shows it. */
export async function selectScenario(page: Page, scenarioName: string): Promise<void> {
  await page.getByRole('radio', { name: scenarioName, exact: true }).check({ force: true });
}

export function resultsTab(page: Page): Locator {
  return page.getByRole('tab', { name: 'Results' });
}

export function inputsSubTab(page: Page, name: string): Locator {
  return page.getByRole('tab', { name, exact: true });
}

export function inputsTab(page: Page): Locator {
  return page.getByRole('tab', { name: 'Inputs', exact: true });
}
