import { expect, test } from '@playwright/test';

test('web app loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Goals', exact: true })).toBeVisible();
});

test('sync-server is healthy', async ({ request }) => {
  const res = await request.get('http://localhost:3030/health');
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ status: 'ok' });
});

test('importer is healthy and reports pinned package versions', async ({ request }) => {
  const res = await request.get('http://localhost:8000/health');
  expect(res.ok()).toBe(true);
  const body = await res.json();
  expect(body.status).toBe('ok');
  expect(body.packages).toEqual({
    'avenir-spectrum-import-pjnz': '0.1.16',
    'avenir-spectrum-common': '0.1.26',
    'leapfrog-goals': '1.0.7',
  });
});
