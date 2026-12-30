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

    // 2. Sign in as Ben via dev user switcher
    await page.getByTestId('dev-switch-ben').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('welcome-heading')).toContainText('Ben');
    await expect(page.getByTestId('workspace-list')).toContainText('Ben — Personal');
    await expect(page.getByTestId('workspace-list')).toContainText('Shared Household');

    // Verify responsive shell landmark matches viewport
    if (isMobile) {
      await expect(page.getByTestId('mobile-bottom-nav')).toBeVisible();
    } else {
      await expect(page.getByTestId('active-user-banner')).toContainText('Ben');
    }

    // 3. Switch to Partner via header dev switcher
    await page.getByTestId('dev-switch-partner').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Partner');
    await expect(page.getByTestId('workspace-list')).toContainText('Partner — Personal');

    // 4. Toggle EN -> NL and verify persistence across reload
    await page.getByTestId('locale-toggle-en').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Partner');
    await expect(page.getByTestId('money-sample')).toContainText('1,234.56');

    await page.getByTestId('locale-toggle-nl').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welkom, Partner');
    await expect(page.getByTestId('money-sample')).toContainText('1.234,56');

    await page.reload();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welkom, Partner');

    // 5. Sign out returns to /login
    await page.getByTestId('sign-out-button').click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
