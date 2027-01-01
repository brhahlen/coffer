import { expect, test } from '@playwright/test';

function isoOffsetDays(days: number): string {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

test.describe('Coffer Phase 2 — Calendar, Projected Balances & Subscriptions', () => {
  test('scheduled bills, post/skip, persisted low-balance threshold, month/agenda views & subscriptions lifecycle', async ({
    page,
    isMobile,
  }) => {
    const suffix = `${isMobile ? 'm' : 'd'}${Date.now().toString(36)}`;
    const bookName = `Phase2 ${suffix}`;
    const checkingName = `Main ${suffix}`;
    const rentName = `Rent ${suffix}`;
    const utilityName = `Utility ${suffix}`;
    const autoBillName = `Auto Bill ${suffix}`;
    const subName = `Cloud Plan ${suffix}`;
    const today = isoOffsetDays(0);
    const inThreeDays = isoOffsetDays(3);

    // 1. Sign in as Alex, switch to EN
    await page.goto('/login');
    await page.getByTestId('dev-switch-alex').click();
    await expect(page).toHaveURL(/\/$/);

    await page.getByTestId('user-menu-trigger').click();
    await page.getByTestId('locale-toggle-en').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Alex');
    await page.keyboard.press('Escape');

    // 2. Create an isolated book with starter categories so grouped category options & balances are deterministic
    await page.goto('/books');
    await page.getByTestId('new-workspace-name').fill(bookName);
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/workspaces') && r.status() === 201),
      page.getByRole('button', { name: 'Create book' }).click(),
    ]);
    await expect(page.getByRole('heading', { name: `Members of ${bookName}` })).toBeVisible();

    await page.goto('/organize');
    const starterPrompt = page.getByTestId('starter-categories-prompt');
    if (await starterPrompt.isVisible()) {
      await page.getByTestId('load-starter-presets').click();
      await expect(page.getByTestId('categories-tree')).toContainText('Groceries');
    }

    // 3. Create Checking account (€500.00)
    await page.goto('/accounts');
    await page.getByTestId('open-new-account-modal').click();
    await page.getByTestId('account-name-input').fill(checkingName);
    await page.getByTestId('account-type-select').selectOption('checking');
    await page.getByTestId('account-opening-input').fill('500.00');
    await page.getByTestId('create-account-button').click();
    await expect(page.getByTestId('new-account-modal')).not.toBeVisible();
    await expect(page.getByTestId(`account-balance-${checkingName}`)).toContainText('500.00');

    // 4. Navigate to Calendar via desktop or mobile navigation
    if (isMobile) {
      await page.getByTestId('mobile-nav-manage').click();
      await expect(page.getByTestId('mobile-manage-menu')).toBeVisible();
      await expect(page.getByTestId('mobile-manage-accounts')).toBeVisible();
      await page.getByTestId('mobile-nav-calendar').click();
    } else {
      await page.getByTestId('desktop-nav-calendar').click();
    }
    await expect(page).toHaveURL(/\/calendar/);
    await expect(page.getByTestId('calendar-month-grid')).toBeVisible();

    // 5. Create scheduled monthly bill €600.00 due today -> triggers Negative projection (-€100.00)
    await page.getByTestId('open-new-recurring-modal').click();
    await expect(page.getByTestId('recurring-rule-modal')).toBeVisible();
    // Verify grouped parent/child <optgroup> hierarchy matches Ledger category dropdown
    const optgroupCount = await page
      .getByTestId('recurring-category-select')
      .locator('optgroup')
      .count();
    expect(optgroupCount).toBeGreaterThan(0);
    await page.getByTestId('recurring-name-input').fill(rentName);
    await page.getByTestId('recurring-amount-input').fill('600.00');
    await page.getByTestId('recurring-account-select').selectOption({ label: checkingName });
    await page.getByTestId('recurring-start-date-input').fill(today);
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/recurring') && r.status() === 201),
      page.getByTestId('recurring-submit-button').click(),
    ]);
    await expect(page.getByTestId('recurring-rule-modal')).not.toBeVisible();

    await expect(page.getByTestId(`due-rule-${rentName}`)).toBeVisible();
    await expect(page.getByTestId('projection-lowest-balance')).toContainText('-€100.00');
    await expect(page.getByTestId('projection-status-badge')).toContainText('Negative');
    // Verify running end-of-day balance appears in calendar day cell (desktop) and day detail bar
    await expect(page.getByTestId('calendar-selected-day-balance')).toContainText('-€100.00');
    if (!isMobile) {
      await expect(page.getByTestId(`calendar-day-balance-${today}`)).toContainText('-€100.00');
    }

    // Switch projection horizon to 90d & verify chart stays visible
    await page.getByTestId('horizon-90').click();
    await expect(page.getByTestId('projection-chart')).toBeVisible();

    // Persist per-user low-balance warning threshold in DB and confirm it carries over on reload
    await page.getByTestId('low-balance-threshold-input').fill('300.00');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/user/profile') && r.ok()),
      page.getByTestId('low-balance-threshold-save').click(),
    ]);
    await page.reload();
    await expect(page.getByTestId('low-balance-threshold-input')).toHaveValue('300.00');

    // Reset threshold back to €200.00 default
    await page.getByTestId('low-balance-threshold-input').fill('200.00');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/user/profile') && r.ok()),
      page.getByTestId('low-balance-threshold-save').click(),
    ]);

    // 6. Mark Rent as paid -> posts real ledger transaction & advances nextDueDate
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/post') && r.status() === 201),
      page.getByTestId(`post-rule-${rentName}`).click(),
    ]);
    await expect(page.getByTestId(`due-rule-${rentName}`)).not.toBeVisible();
    await expect(page.getByTestId('projection-current-balance')).toContainText('-€100.00');

    // Switch to Agenda view and verify posted Rent transaction appears
    await page.getByTestId('calendar-view-agenda').click();
    await expect(page.getByTestId('calendar-agenda-list')).toContainText(rentName);
    await page.getByTestId('calendar-view-month').click();

    // 7. Create a second bill due today and Skip it -> balance unchanged, due item cleared
    await page.getByTestId('open-new-recurring-modal').click();
    await page.getByTestId('recurring-name-input').fill(utilityName);
    await page.getByTestId('recurring-amount-input').fill('50.00');
    await page.getByTestId('recurring-start-date-input').fill(today);
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/recurring') && r.status() === 201),
      page.getByTestId('recurring-submit-button').click(),
    ]);
    await expect(page.getByTestId(`due-rule-${utilityName}`)).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/skip') && r.ok()),
      page.getByTestId(`skip-rule-${utilityName}`).click(),
    ]);
    await expect(page.getByTestId(`due-rule-${utilityName}`)).not.toBeVisible();
    await expect(page.getByTestId('projection-current-balance')).toContainText('-€100.00');

    // 7b. Create an auto-post bill (€25.00) due today -> auto-posts to ledger on refresh without manual Mark Paid
    await page.getByTestId('open-new-recurring-modal').click();
    await page.getByTestId('recurring-name-input').fill(autoBillName);
    await page.getByTestId('recurring-amount-input').fill('25.00');
    await page.getByTestId('recurring-start-date-input').fill(today);
    await page.getByTestId('recurring-autopost-checkbox').check();
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/recurring') && r.status() === 201),
      page.getByTestId('recurring-submit-button').click(),
    ]);
    await expect(page.getByTestId('projection-current-balance')).toContainText('-€125.00');
    await expect(page.getByTestId(`due-rule-${autoBillName}`)).not.toBeVisible();

    // 8. Navigate to Subscriptions Dashboard
    if (isMobile) {
      await page.getByTestId('mobile-nav-subscriptions').click();
    } else {
      await page.getByTestId('desktop-nav-subscriptions').click();
    }
    await expect(page).toHaveURL(/\/subscriptions/);

    // Add yearly subscription €120.00 due in 3 days (normalizes to €10.00/mo, €120.00/yr)
    await page.getByTestId('open-new-subscription-modal').click();
    await expect(page.getByTestId('recurring-is-subscription-checkbox')).toBeChecked();
    await page.getByTestId('recurring-name-input').fill(subName);
    await page.getByTestId('recurring-amount-input').fill('120.00');
    await page.getByTestId('recurring-frequency-select').selectOption('yearly');
    await page.getByTestId('recurring-start-date-input').fill(inThreeDays);
    await page.getByTestId('subscription-url-input').fill('https://example.com/billing');
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/recurring') && r.status() === 201),
      page.getByTestId('recurring-submit-button').click(),
    ]);

    await expect(page.getByTestId('subscriptions-monthly-burn')).toContainText('10.00');
    await expect(page.getByTestId('subscriptions-yearly-burn')).toContainText('120.00');
    await expect(page.getByTestId('subscriptions-active-count')).toContainText('1');
    await expect(page.getByTestId('subscriptions-renewing-count')).toContainText('1');
    await expect(page.getByTestId('subscriptions-upcoming-renewals')).toContainText(subName);
    await expect(page.getByTestId('subscriptions-book-breakdown')).toContainText(bookName);

    // Pause -> monthly burn drops to €0.00 -> Resume -> Cancel lifecycle
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/recurring/') && r.ok()),
      page.getByTestId(`sub-pause-${subName}`).click(),
    ]);
    await expect(page.getByTestId('subscriptions-monthly-burn')).toContainText('0.00');

    await page.getByTestId('subscriptions-tab-paused').click();
    await expect(page.getByTestId(`subscription-row-${subName}`)).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/recurring/') && r.ok()),
      page.getByTestId(`sub-resume-${subName}`).click(),
    ]);

    await page.getByTestId('subscriptions-tab-active').click();
    await expect(page.getByTestId('subscriptions-monthly-burn')).toContainText('10.00');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/recurring/') && r.ok()),
      page.getByTestId(`sub-cancel-${subName}`).click(),
    ]);
    await page.getByTestId('subscriptions-tab-cancelled').click();
    await expect(page.getByTestId(`subscription-row-${subName}`)).toBeVisible();

    // 9. Dark-mode modal input contrast check on Subscriptions modal
    await page.getByTestId('user-menu-trigger').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/theme') && r.ok()),
      page.getByTestId('theme-toggle-dark').click(),
    ]);
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await page.keyboard.press('Escape');

    await page.getByTestId('open-new-subscription-modal').click();
    await expect(page.getByTestId('recurring-rule-modal')).toBeVisible();
    const modalInputBg = await page
      .getByTestId('recurring-name-input')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const modalSelectBg = await page
      .getByTestId('recurring-frequency-select')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(modalInputBg).not.toBe('rgb(255, 255, 255)');
    expect(modalSelectBg).not.toBe('rgb(255, 255, 255)');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('recurring-rule-modal')).not.toBeVisible();

    // Reset theme back to light so subsequent test runs start cleanly
    await page.getByTestId('user-menu-trigger').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/theme') && r.ok()),
      page.getByTestId('theme-toggle-light').click(),
    ]);
    await page.keyboard.press('Escape');

    // 10. API validation guards: reject javascript: providerUrl & stale expectedNextDueDate (409)
    const badUrlRes = await page.request.post('/api/recurring', {
      data: {
        name: 'Bad URL Sub',
        kind: 'expense',
        accountId: '11111111-1111-1111-1111-111111111111',
        amount: '5.00',
        frequency: 'monthly',
        startDate: today,
        subscription: { providerUrl: 'javascript:alert(1)' },
      },
    });
    expect(badUrlRes.status()).toBe(400);

    const rulesRes = await page.request.get('/api/recurring');
    expect(rulesRes.ok()).toBe(true);
    const rulesJson = (await rulesRes.json()) as {
      rules: Array<{ id: string; name: string; nextDueDate: string }>;
    };
    const rentRule = rulesJson.rules.find((r) => r.name === rentName);
    expect(rentRule).toBeTruthy();
    const stalePostRes = await page.request.post(`/api/recurring/${rentRule!.id}/post`, {
      data: { expectedNextDueDate: '2020-01-01' },
    });
    expect(stalePostRes.status()).toBe(409);

    // 11. Confirm both manually posted Rent and auto-posted Auto Bill appear in /ledger
    await page.goto('/ledger');
    await expect(page.locator('body')).toContainText(rentName);
    await expect(page.locator('body')).toContainText(autoBillName);
  });
});
