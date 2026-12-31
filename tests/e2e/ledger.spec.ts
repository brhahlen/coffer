import { expect, test } from '@playwright/test';

test.describe('Coffer Phase 1 & 1.1 core ledger, tags, presets & accounts sidebar flows', () => {
  test('accounts sidebar, auto-translating presets, payee defaults, tags, splits, transfers, and workspace RBAC', async ({
    page,
    isMobile,
  }) => {
    const suffix = Date.now().toString(36);
    const checkingName = `Checking ${suffix}`;
    const savingsName = `Savings ${suffix}`;
    const payeeName = `Local Market ${suffix}`;
    const tagName = `recurring-${suffix}`;
    const secondTagName = `monthly-${suffix}`;

    // Sign in as Alex and switch to EN via User menu
    await page.goto('/login');
    await page.getByTestId('dev-switch-alex').click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByTestId('user-menu-trigger').click();
    await page.getByTestId('locale-toggle-en').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Alex');
    await page.keyboard.press('Escape');

    // Switch to Alex's Personal workspace explicitly
    const switcher = page.getByTestId('workspace-switcher');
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

    // Create Checking (€1,000.00) and Savings (€500.00) accounts via modal
    await page.goto('/accounts');
    await page.getByTestId('open-new-account-modal').click();
    await page.getByTestId('account-name-input').fill(checkingName);
    await page.getByTestId('account-type-select').selectOption('checking');
    await page.getByTestId('account-opening-input').fill('1000.00');
    await page.getByTestId('create-account-button').click();
    await expect(page.getByTestId('new-account-modal')).not.toBeVisible();
    await expect(page.getByTestId(`account-balance-${checkingName}`)).toContainText('1,000.00');

    await page.getByTestId('open-new-account-modal').click();
    await page.getByTestId('account-name-input').fill(savingsName);
    await page.getByTestId('account-type-select').selectOption('savings');
    await page.getByTestId('account-opening-input').fill('500,00');
    await page.getByTestId('create-account-button').click();
    await expect(page.getByTestId('new-account-modal')).not.toBeVisible();
    await expect(page.getByTestId(`account-balance-${savingsName}`)).toContainText('500.00');

    // Opt in to starter categories and verify live NL <-> EN auto-translation
    await page.goto('/categories');
    const prompt = page.getByTestId('starter-categories-prompt');
    if (await prompt.isVisible()) {
      await page.getByTestId('load-starter-presets').click();
    }
    await expect(page.getByTestId('categories-tree')).toContainText('Groceries');
    await expect(page.getByTestId('categories-tree')).toContainText('Dining Out');

    if (!isMobile) {
      await page.getByTestId('user-menu-trigger').click();
      await page.getByTestId('locale-toggle-nl').click();
      await expect(page.getByTestId('categories-tree')).toContainText('Boodschappen');
      await page.getByTestId('locale-toggle-en').click();
      await expect(page.getByTestId('categories-tree')).toContainText('Groceries');
      await page.keyboard.press('Escape');

      // Verify Organize modal opens on Tags tab
      await page.getByTestId('tags-tab').click();
      await page.getByTestId('open-add-item-modal').click();
      await expect(page.getByTestId('add-item-modal')).toBeVisible();
      await page.getByTestId('tag-name-input').fill(secondTagName);
      await page.getByTestId('add-tag-button').click();
      await expect(page.getByTestId('add-item-modal')).not.toBeVisible();
      await expect(page.getByTestId('tags-list')).toContainText(`#${secondTagName}`);
    }

    // Navigate to Ledger
    await page.goto('/ledger');

    if (isMobile) {
      // Mobile PWA quick-entry flow with NL comma decimal & multiple tags via + button
      await page.getByTestId('mobile-quick-add-fab').click();
      await page.getByTestId('mobile-quick-entry-account').selectOption({ label: checkingName });
      await page.getByTestId('mobile-quick-entry-payee').fill(payeeName);
      await expect(page.getByTestId('mobile-quick-entry-uncategorized-warning')).toBeVisible();
      await page.getByTestId('mobile-quick-entry-category').selectOption({ label: 'Groceries' });
      await expect(page.getByTestId('mobile-quick-entry-uncategorized-warning')).not.toBeVisible();
      await page.getByTestId('mobile-quick-entry-amount').fill('12,50');
      await page.getByTestId('mobile-quick-entry-tags').fill(tagName);
      await page.getByTestId('mobile-quick-entry-tag-add').click();
      await page.getByTestId('mobile-quick-entry-tags').fill(secondTagName);
      await page.getByTestId('mobile-quick-entry-tag-add').click();
      await expect(page.getByTestId('mobile-quick-entry-selected-tags')).toContainText(
        `#${tagName}`,
      );
      await expect(page.getByTestId('mobile-quick-entry-selected-tags')).toContainText(
        `#${secondTagName}`,
      );
      await page.getByTestId('mobile-quick-entry-submit').click();

      await expect(page.getByTestId('ledger-mobile-list')).toContainText(payeeName);
      await expect(page.getByTestId('ledger-mobile-list')).toContainText('12.50');
      await expect(page.getByTestId('ledger-mobile-list')).toContainText(`#${tagName}`);
      await expect(page.getByTestId('ledger-mobile-list')).toContainText(`#${secondTagName}`);
      return;
    }

    // 1. Desktop fast entry: uncategorized warning shown until category picked, multiple tags supported, payee remembered
    await page.getByTestId('desktop-quick-entry-account').selectOption({ label: checkingName });
    await page.getByTestId('desktop-quick-entry-payee').fill(payeeName);
    await expect(page.getByTestId('desktop-quick-entry-uncategorized-warning')).toBeVisible();
    await page.getByTestId('desktop-quick-entry-category').selectOption({ label: 'Groceries' });
    await expect(page.getByTestId('desktop-quick-entry-uncategorized-warning')).not.toBeVisible();
    await page.getByTestId('desktop-quick-entry-amount').fill('42,50');
    await page.getByTestId('desktop-quick-entry-tags').fill(tagName);
    await page.getByTestId('desktop-quick-entry-tag-add').click();
    await page.getByTestId('desktop-quick-entry-tags').fill(secondTagName);
    await page.getByTestId('desktop-quick-entry-submit').click();

    await expect(page.getByTestId('ledger-table')).toContainText(payeeName);
    await expect(page.getByTestId('ledger-table')).toContainText('42.50');
    await expect(page.getByTestId('ledger-table')).toContainText(`#${tagName}`);
    await expect(page.getByTestId('ledger-table')).toContainText(`#${secondTagName}`);

    // Payee is required on non-transfer transactions via API
    const missingPayeeRes = await page.request.post('/api/transactions', {
      data: {
        kind: 'expense',
        accountId: await page.getByTestId('desktop-quick-entry-account').inputValue(),
        date: '2026-01-15',
        amount: '5.00',
        payeeName: '   ',
      },
    });
    expect(missingPayeeRes.status()).toBe(400);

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

    await expect(page.getByTestId('desktop-quick-entry-submit')).toBeDisabled();

    await page.getByTestId('desktop-quick-entry-split-amount-1').fill('15.00');
    await expect(page.getByTestId('desktop-quick-entry-split-status')).toContainText('Balanced');
    await page.getByTestId('desktop-quick-entry-submit').click();
    await expect(page.getByTestId('ledger-table')).toContainText('2 splits');

    // 3. Filter ledger by clicking the #tag chip
    await page.getByTestId('tx-tag-chip').filter({ hasText: `#${tagName}` }).first().click();
    await expect(page).toHaveURL(/tag=/);
    await expect(page.getByTestId('ledger-table')).toContainText(payeeName);
    await expect(page.getByTestId('ledger-table')).not.toContainText(`Split Store ${suffix}`);

    // Clear tag filter back to All accounts via desktop Accounts sidebar
    await page.getByTestId('sidebar-all-accounts').click();
    await expect(page).toHaveURL(/\/ledger$/);

    // 4. Linked transfer Checking -> Savings (€100.00)
    await page.getByTestId('desktop-quick-entry-kind-transfer').click();
    await page.getByTestId('desktop-quick-entry-account').selectOption({ label: checkingName });
    await page.getByTestId('desktop-quick-entry-to-account').selectOption({ label: savingsName });
    await page.getByTestId('desktop-quick-entry-amount').fill('100.00');
    await page.getByTestId('desktop-quick-entry-submit').click();

    await expect(page.getByTestId('ledger-table')).toContainText(`Transfer to ${savingsName}`);
    await expect(page.getByTestId('ledger-table')).toContainText(`Transfer from ${checkingName}`);

    // Verify desktop Accounts sidebar live balances & click Savings to open account-only register
    await expect(page.getByTestId(`sidebar-account-${checkingName}`)).toContainText('797.50');
    await expect(page.getByTestId(`sidebar-account-${savingsName}`)).toContainText('600.00');

    await page.getByTestId(`sidebar-account-${savingsName}`).click();
    await expect(page).toHaveURL(/account=/);
    await expect(page.getByTestId('ledger-running-balance').first()).toContainText('600.00');

    // Delete linked transfer -> both legs removed and sidebar balances update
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
    await expect(page.getByTestId(`sidebar-account-${savingsName}`)).toContainText('500.00');
    await expect(page.getByTestId(`sidebar-account-${checkingName}`)).toContainText('897.50');

    // 5. Workspace isolation & RBAC
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/dev-switch') && r.ok()),
      page.getByTestId('dev-switch-sam').click(),
    ]);
    await expect(page.getByTestId('active-user-banner')).toContainText('Sam');
    await page.goto('/accounts');
    await expect(page.locator('body')).not.toContainText(checkingName);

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
      page.getByRole('button', { name: 'Create book' }).click(),
    ]);
    await expect(
      page.getByRole('heading', { name: `Members of ${sharedBookName}` }),
    ).toBeVisible();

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
