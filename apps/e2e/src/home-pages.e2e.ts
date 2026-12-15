import { expect, test, type Page } from '@playwright/test';
import { DEV_PASSWORD, type AppUnderTest } from './apps';
import { API_PORT } from './stack';

const API_BASE_URL = `http://localhost:${API_PORT}/v1`;

let app: AppUnderTest;

// Playwright requires the first argument to use object destructuring, even when empty.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  app = testInfo.project.metadata['app'] as AppUnderTest;
});

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dev-login/);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(DEV_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('client signs in and sees the greeting and empty state', async ({ page }) => {
  test.skip(app.name !== 'client-web', 'The client home exists only in the client app');

  await signIn(page, app.account.email);

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(app.homeHeading);
  await expect(page.getByText(app.account.email)).toBeVisible();
  await expect(page.getByText('No sessions yet. Trainer search is coming soon.')).toBeVisible();
});

test('a client cannot open the admin API path', async ({ request }) => {
  test.skip(app.name !== 'client-web', 'Only needs to run once with the client account');

  const login = await request.post(`${API_BASE_URL}/dev/login`, {
    data: { email: app.account.email, password: DEV_PASSWORD },
  });
  expect(login.status()).toBe(200);
  const { accessToken } = (await login.json()) as { accessToken: string };

  const response = await request.get(`${API_BASE_URL}/admin/users`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  expect(response.status()).toBe(403);
});

test('admin signs in, sees the seeded users, and can filter by role', async ({ page }) => {
  test.skip(app.name !== 'admin-web', 'The admin home exists only in the admin app');

  await signIn(page, app.account.email);

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Users');

  const table = page.getByRole('table', { name: 'Users' });
  await expect(table.getByText('Casey Client')).toBeVisible();
  await expect(table.getByText('Chris Client')).toBeVisible();
  await expect(table.getByText('Taylor Trainer')).toBeVisible();
  await expect(table.getByText('Jordan Trainer')).toBeVisible();
  await expect(table.getByText('Alex Admin')).toBeVisible();

  const roleFilter = page.getByLabel('Role');

  await roleFilter.selectOption('client');
  await expect(table.getByText('Casey Client')).toBeVisible();
  await expect(table.getByText('Chris Client')).toBeVisible();
  await expect(table.getByText('Taylor Trainer')).toHaveCount(0);
  await expect(table.getByText('Alex Admin')).toHaveCount(0);

  await roleFilter.selectOption('trainer');
  await expect(table.getByText('Taylor Trainer')).toBeVisible();
  await expect(table.getByText('Jordan Trainer')).toBeVisible();
  await expect(table.getByText('Casey Client')).toHaveCount(0);
  await expect(table.getByText('Alex Admin')).toHaveCount(0);

  await roleFilter.selectOption('admin');
  await expect(table.getByText('Alex Admin')).toBeVisible();
  await expect(table.getByText('Casey Client')).toHaveCount(0);
  await expect(table.getByText('Taylor Trainer')).toHaveCount(0);
});
