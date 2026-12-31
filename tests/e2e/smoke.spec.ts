import { expect, test } from '@playwright/test';

test.describe('Coffer shell, user menu, theme & locale smoke tests', () => {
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

  test('redirects unauthenticated users, signs in, switches user, updates preferred name, toggles dark mode & NL/EN', async ({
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
      await expect(page.getByTestId('accounts-sidebar')).toBeVisible();
      await expect(page.getByTestId('active-user-banner')).toContainText('Alex');
    }

    // 3. Switch to Sam via header dev switcher
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/dev-switch') && r.ok()),
      page.getByTestId('dev-switch-sam').click(),
    ]);
    await expect(page.getByTestId('welcome-heading')).toContainText('Sam');
    await expect(page.getByTestId('workspace-list')).toContainText('Sam — Personal');

    // 4. Open User menu: update preferred display name, toggle EN -> NL & dark mode
    await page.getByTestId('user-menu-trigger').click();
    await expect(page.getByTestId('user-menu-panel')).toBeVisible();

    await page.getByTestId('locale-toggle-en').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Sam');
    await expect(page.getByTestId('total-balance')).toContainText('.00');

    await page.getByTestId('preferred-name-input').fill('Sammy');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/user/profile') && r.ok()),
      page.getByTestId('preferred-name-save').click(),
    ]);
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Sammy');

    // Reset preferred name back to default so subsequent runs see "Sam"
    await page.getByTestId('preferred-name-input').fill('');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/user/profile') && r.ok()),
      page.getByTestId('preferred-name-save').click(),
    ]);
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Sam');

    // Toggle dark mode and NL locale, then verify persistence across reload
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/theme') && r.ok()),
      page.getByTestId('theme-toggle-dark').click(),
    ]);
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);

    await page.getByTestId('locale-toggle-nl').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welkom, Sam');
    await expect(page.getByTestId('total-balance')).toContainText(',00');

    await page.reload();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welkom, Sam');
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);

    // Verify dark-mode inputs/selects inside New Account modal do not render white-on-white
    await page.goto('/accounts');
    await page.getByTestId('open-new-account-modal').click();
    await expect(page.getByTestId('new-account-modal')).toBeVisible();
    const inputBg = await page
      .getByTestId('account-name-input')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const selectBg = await page
      .getByTestId('account-type-select')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(inputBg).not.toBe('rgb(255, 255, 255)');
    expect(selectBg).not.toBe('rgb(255, 255, 255)');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('new-account-modal')).not.toBeVisible();

    // On mobile, verify top-left drawer toggle opens the Accounts sidebar drawer across full viewport
    if (isMobile) {
      await page.getByTestId('mobile-accounts-drawer-trigger').click();
      const drawer = page.getByTestId('mobile-accounts-drawer');
      await expect(drawer).toBeVisible();
      const box = await drawer.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThan(400);
      await page.keyboard.press('Escape');
    }

    // 5. Sign out from User menu returns to /login
    await page.getByTestId('user-menu-trigger').click();
    await page.getByTestId('sign-out-button').click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
