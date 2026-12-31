import { expect, test } from '@playwright/test';

test.describe('Coffer Phase 1 core ledger flows', () => {
  test('accounts, opt-in categories, payee default category, splits, transfers, and workspace isolation', async ({
    page,
    isMobile,
  }) => {
    const suffix = Date.now().toString(36);
    const checkingName = `Checking ${suffix}`;
    const savingsName = `Savings ${suffix}`;
    const payeeName = `Local Market ${suffix}`;

    // Sign in as Alex in EN locale for deterministic assertions
    await page.goto('/login');
    await page.getByTestId('dev-switch-alex').click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByTestId('locale-toggle-en').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Alex');

    // Switch to Alex's Personal workspace explicitly
    const switcher = isMobile
      ? page.getByTestId('mobile-workspace-switcher')
      : page.getByTestId('workspace-switcher');
    const personalOption = await switcher
      .locator('option', { hasText: 'Alex — Personal' })
      .first()
      .getAttribute('value');
    expect(personalOption).toBeTruthy();
    if ((await switcher.inputValue()) !== personalOption) {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/workspaces/active') && r.ok()),
        switcher.selectOption(personalOption!),
      ]);
    }
    await expect(page.getByTestId('active-workspace-subtitle')).toContainText('Alex — Personal');

    // Create Checking (€1,000.00) and Savings (€500.00) accounts
    await page.goto('/accounts');
    await page.getByTestId('account-name-input').fill(checkingName);
    await page.getByTestId('account-type-select').selectOption('checking');
    await page.getByTestId('account-opening-input').fill('1000.00');
    await page.getByTestId('create-account-button').click();
    await expect(page.getByTestId(`account-balance-${checkingName}`)).toContainText('1,000.00');

    await page.getByTestId('account-name-input').fill(savingsName);
    await page.getByTestId('account-type-select').selectOption('savings');
    await page.getByTestId('account-opening-input').fill('500,00');
    await page.getByTestId('create-account-button').click();
    await expect(page.getByTestId(`account-balance-${savingsName}`)).toContainText('500.00');

    // Opt in to EN starter categories (or reuse if already loaded by prior project run)
    await page.goto('/categories');
    const prompt = page.getByTestId('starter-categories-prompt');
    if (await prompt.isVisible()) {
      await page.getByTestId('load-en-presets').click();
    }
    await expect(page.getByTestId('categories-tree')).toContainText('Groceries');
    await expect(page.getByTestId('categories-tree')).toContainText('Dining Out');

    // Navigate to Ledger
    await page.goto('/ledger');

    if (isMobile) {
      // Mobile PWA quick-entry flow with NL comma decimal
      await page.getByTestId('mobile-quick-add-fab').click();
      await page.getByTestId('mobile-quick-entry-account').selectOption({ label: checkingName });
      await page.getByTestId('mobile-quick-entry-payee').fill(payeeName);
      await page.getByTestId('mobile-quick-entry-category').selectOption({ label: 'Groceries' });
      await page.getByTestId('mobile-quick-entry-amount').fill('12,50');
      await page.getByTestId('mobile-quick-entry-submit').click();

      await expect(page.getByTestId('ledger-mobile-list')).toContainText(payeeName);
      await expect(page.getByTestId('ledger-mobile-list')).toContainText('12.50');
      return;
    }

    // 1. Desktop fast entry: expense with new payee -> remembers default category
    await page.getByTestId('desktop-quick-entry-account').selectOption({ label: checkingName });
    await page.getByTestId('desktop-quick-entry-payee').fill(payeeName);
    await page.getByTestId('desktop-quick-entry-category').selectOption({ label: 'Groceries' });
    await page.getByTestId('desktop-quick-entry-amount').fill('42,50');
    await page.getByTestId('desktop-quick-entry-submit').click();

    await expect(page.getByTestId('ledger-table')).toContainText(payeeName);
    await expect(page.getByTestId('ledger-table')).toContainText('42.50');

    // Typing the same payee again should auto-select Groceries
    await page.getByTestId('desktop-quick-entry-payee').fill(payeeName);
    const selectedCategoryLabel = await page
      .getByTestId('desktop-quick-entry-category')
      .locator('option:checked')
      .textContent();
    expect(selectedCategoryLabel).toBe('Groceries');

    // 2. Split transaction validating sum === total
    await page.getByTestId('desktop-quick-entry-payee').fill(`Split Store ${suffix}`);
    await page.getByTestId('desktop-quick-entry-amount').fill('60.00');
    await page.getByTestId('desktop-quick-entry-split-toggle').click();
    await page.getByTestId('desktop-quick-entry-split-category-0').selectOption({ label: 'Groceries' });
    await page.getByTestId('desktop-quick-entry-split-amount-0').fill('45.00');
    await page.getByTestId('desktop-quick-entry-split-category-1').selectOption({ label: 'Dining Out' });
    await page.getByTestId('desktop-quick-entry-split-amount-1').fill('10.00');

    // Unbalanced -> submit disabled
    await expect(page.getByTestId('desktop-quick-entry-submit')).toBeDisabled();

    // Fix split to exact €60.00 -> balanced -> submit enabled
    await page.getByTestId('desktop-quick-entry-split-amount-1').fill('15.00');
    await expect(page.getByTestId('desktop-quick-entry-split-status')).toContainText('Balanced');
    await page.getByTestId('desktop-quick-entry-submit').click();
    await expect(page.getByTestId('ledger-table')).toContainText('2 splits');

    // 3. Linked transfer Checking -> Savings (€100.00)
    await page.getByTestId('desktop-quick-entry-kind-transfer').click();
    await page.getByTestId('desktop-quick-entry-account').selectOption({ label: checkingName });
    await page.getByTestId('desktop-quick-entry-to-account').selectOption({ label: savingsName });
    await page.getByTestId('desktop-quick-entry-amount').fill('100.00');
    await page.getByTestId('desktop-quick-entry-submit').click();

    await expect(page.getByTestId('ledger-table')).toContainText(`Transfer to ${savingsName}`);
    await expect(page.getByTestId('ledger-table')).toContainText(`Transfer from ${checkingName}`);

    // Verify account balances: Checking = 1000 - 42.50 - 60 - 100 = 797.50, Savings = 500 + 100 = 600.00
    await page.goto('/accounts');
    await expect(page.getByTestId(`account-balance-${checkingName}`)).toContainText('797.50');
    await expect(page.getByTestId(`account-balance-${savingsName}`)).toContainText('600.00');

    // Verify single-account running balance on Ledger and delete linked transfer (removes both legs)
    await page.goto('/ledger');
    await page.getByTestId('ledger-account-filter').selectOption({ label: savingsName });
    await expect(page.getByTestId('ledger-running-balance').first()).toContainText('600.00');

    page.once('dialog', (dialog) => dialog.accept());
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/transactions/') &&
          r.request().method() === 'DELETE' &&
          r.ok(),
      ),
      page.getByTestId('delete-tx-button').first().click(),
    ]);

    // After deleting one transfer leg, Savings returns to 500.00 and Checking returns to 897.50
    await page.goto('/accounts');
    await expect(page.getByTestId(`account-balance-${savingsName}`)).toContainText('500.00');
    await expect(page.getByTestId(`account-balance-${checkingName}`)).toContainText('897.50');

    // 4. Workspace isolation: switch to Sam and verify Alex's personal accounts are not visible
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/dev-switch') && r.ok()),
      page.getByTestId('dev-switch-sam').click(),
    ]);
    await expect(page.getByTestId('active-user-banner')).toContainText('Sam');
    await page.goto('/accounts');
    await expect(page.locator('body')).not.toContainText(checkingName);

    // 5. Workspace RBAC: Alex creates a workspace, adds Sam as viewer -> Sam gets read-only UI & 403 on write API
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/dev-switch') && r.ok()),
      page.getByTestId('dev-switch-alex').click(),
    ]);
    await expect(page.getByTestId('active-user-banner')).toContainText('Alex');
    await page.goto('/workspaces');
    const sharedBookName = `Viewer Test ${suffix}`;
    await page.getByTestId('new-workspace-name').fill(sharedBookName);
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/workspaces') && r.status() === 201),
      page.getByRole('button', { name: 'Create workspace' }).click(),
    ]);
    await expect(
      page.getByRole('heading', { name: `Members of ${sharedBookName}` }),
    ).toBeVisible();
    await expect(page.getByTestId('workspace-members-list')).toContainText('alex@coffer.local');

    await page.getByPlaceholder('member@example.com').fill('sam@coffer.local');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/members') && r.status() === 201),
      page.getByRole('button', { name: 'Add member' }).click(),
    ]);
    await expect(page.getByTestId('workspace-members-list')).toContainText('sam@coffer.local');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/members/') && r.ok()),
      page.getByTestId('member-role-sam@coffer.local').selectOption('viewer'),
    ]);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/dev-switch') && r.ok()),
      page.getByTestId('dev-switch-sam').click(),
    ]);
    await expect(page.getByTestId('active-user-banner')).toContainText('Sam');
    const samSwitcher = page.getByTestId('workspace-switcher');
    const viewerBookId = await samSwitcher
      .locator('option', { hasText: sharedBookName })
      .first()
      .getAttribute('value');
    expect(viewerBookId).toBeTruthy();
    if ((await samSwitcher.inputValue()) !== viewerBookId) {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/workspaces/active') && r.ok()),
        samSwitcher.selectOption(viewerBookId!),
      ]);
    }
    await page.goto('/ledger');
    await expect(page.getByTestId('viewer-readonly-banner')).toBeVisible();

    const forbiddenRes = await page.request.post('/api/accounts', {
      data: { name: 'Should Fail', type: 'checking', openingBalance: '10.00' },
    });
    expect(forbiddenRes.status()).toBe(403);
  });
});
