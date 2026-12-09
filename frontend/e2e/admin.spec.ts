import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * Accessibility scan of the operations console. Needs a staff account on the running stack:
 * E2E_ADMIN_USER (default superadmin) and E2E_ADMIN_PASSWORD (from backend/data/dev-admin-credentials.txt in dev).
 */
const USER = process.env['E2E_ADMIN_USER'] ?? 'superadmin';
const PASSWORD = process.env['E2E_ADMIN_PASSWORD'];
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.skip(!PASSWORD, 'Set E2E_ADMIN_PASSWORD to run the console scan');

test('operations console screens have no automated WCAG violations', async ({ page }) => {
  await page.goto('/admin/login');
  await page.getByLabel('Username').fill(USER);
  await page.getByLabel('Password').fill(PASSWORD!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Operations console' })).toBeVisible();

  const screens: [string, string][] = [
    ['/admin/board', 'Live Board'], ['/admin/applications', 'Applications'], ['/admin/analytics', 'Funnel & analytics'],
    ['/admin/alerts', 'SLA alerts'], ['/admin/reviews', 'Review queue'], ['/admin/jobs', 'Backoffice jobs'],
    ['/admin/support', 'Help & call-back requests'], ['/admin/reports', 'Reports'], ['/admin/config', 'Configuration'],
    ['/admin/users', 'Users & roles'], ['/admin/audit', 'Audit log'],
  ];
  const violations: string[] = [];
  for (const [path, heading] of screens) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    // Not 'networkidle': the live board keeps a server-sent-events stream open
    await page.waitForTimeout(1500);
    const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    r.violations.forEach(v => violations.push(`${path}: ${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`));
  }

  // Applicant 360 of the first application in the table
  await page.goto('/admin/applications');
  await page.locator('tbody a').first().click();
  await expect(page.getByRole('heading', { name: 'Step timeline' })).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  r.violations.forEach(v => violations.push(`360: ${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`));

  expect(violations).toEqual([]);
});
