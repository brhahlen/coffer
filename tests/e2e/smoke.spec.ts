import { expect, test } from '@playwright/test';

test.describe('Coffer Phase 0 smoke tests', () => {
  test('health endpoint and PWA manifest respond cleanly', async ({ request }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    await expect(health.json()).resolves.toEqual({ status: 'ok', db: 'connected' });

    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.status()).toBe(200);
    const data = await manifest.json();
    expect(data.name).toBe('Coffer');
    expect(data.display).toBe('standalone');
    expect(data.start_url).toBe('/');
  });

  test('redirects unauthenticated users, signs in via dev switcher, switches user, and persists NL/EN toggle', async ({
    page,
    isMobile,
  }) => {
    // 1. Unauthenticated access redirects to /login
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);

    // 2. Sign in as Alex via dev user switcher
    await page.getByTestId('dev-switch-alex').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('welcome-heading')).toContainText('Alex');
    await expect(page.getByTestId('workspace-list')).toContainText('Alex — Personal');
    await expect(page.getByTestId('workspace-list')).toContainText('Shared Household');

    // Verify responsive shell landmark matches viewport
    if (isMobile) {
      await expect(page.getByTestId('mobile-bottom-nav')).toBeVisible();
    } else {
      await expect(page.getByTestId('active-user-banner')).toContainText('Alex');
    }

    // 3. Switch to Sam via header dev switcher
    await page.getByTestId('dev-switch-sam').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Sam');
    await expect(page.getByTestId('workspace-list')).toContainText('Sam — Personal');

    // 4. Toggle EN -> NL and verify persistence across reload
    await page.getByTestId('locale-toggle-en').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Sam');
    await expect(page.getByTestId('money-sample')).toContainText('1,234.56');

    await page.getByTestId('locale-toggle-nl').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welkom, Sam');
    await expect(page.getByTestId('money-sample')).toContainText('1.234,56');

    await page.reload();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welkom, Sam');

    // 5. Sign out returns to /login
    await page.getByTestId('sign-out-button').click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
