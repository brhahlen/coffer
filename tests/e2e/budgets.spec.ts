import { expect, test } from '@playwright/test';

function isoOffsetDays(days: number): string {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function isoMonthsFromNow(months: number): string {
  const dt = new Date();
  dt.setUTCMonth(dt.getUTCMonth() + months);
  return dt.toISOString().slice(0, 10);
}

test.describe('Coffer Phase 3 — Budgets, Sinking-Fund Savings Goals & Safe-to-Spend', () => {
  test('category budgets with parent rollup & rollover, multi-goal savings pockets, partial release transfer, Safe-to-Spend & viewer RBAC', async ({
    page,
    isMobile,
  }) => {
    const suffix = `${isMobile ? 'm' : 'd'}${Date.now().toString(36)}`;
    const bookName = `Phase3 ${suffix}`;
    const checkingName = `Checking ${suffix}`;
    const savingsName = `Savings ${suffix}`;
    const emergencyName = `Emergency ${suffix}`;
    const annualSubGoal = `Annual Plan ${suffix}`;
    const clubGoal = `Club Fund ${suffix}`;
    const rentRuleName = `Monthly Rent ${suffix}`;
    const today = isoOffsetDays(0);
    const inFiveMonths = isoMonthsFromNow(5);

    // 1. Sign in as Alex, switch to EN
    await page.goto('/login');
    await page.getByTestId('dev-switch-alex').click();
    await expect(page).toHaveURL(/\/$/);

    await page.getByTestId('user-menu-trigger').click();
    await page.getByTestId('locale-toggle-en').click();
    await expect(page.getByTestId('welcome-heading')).toContainText('Welcome, Alex');
    await page.keyboard.press('Escape');

    // 2. Create an isolated book with starter categories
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

    // 3. Create Checking (€2,000.00) and Savings (€1,000.00)
    await page.goto('/accounts');
    await page.getByTestId('open-new-account-modal').click();
    await page.getByTestId('account-name-input').fill(checkingName);
    await page.getByTestId('account-type-select').selectOption('checking');
    await page.getByTestId('account-opening-input').fill('2000.00');
    await page.getByTestId('create-account-button').click();
    await expect(page.getByTestId(`account-balance-${checkingName}`)).toContainText('2,000.00');

    await page.getByTestId('open-new-account-modal').click();
    await page.getByTestId('account-name-input').fill(savingsName);
    await page.getByTestId('account-type-select').selectOption('savings');
    await page.getByTestId('account-opening-input').fill('1000.00');
    await page.getByTestId('create-account-button').click();
    await expect(page.getByTestId(`account-balance-${savingsName}`)).toContainText('1,000.00');

    // 4. Navigate to /budgets via desktop top nav or mobile Manage popover
    if (isMobile) {
      await page.getByTestId('mobile-nav-manage').click();
      await expect(page.getByTestId('mobile-manage-menu')).toBeVisible();
      await page.getByTestId('mobile-manage-budgets').click();
    } else {
      await page.getByTestId('desktop-nav-budgets').click();
    }
    await expect(page).toHaveURL(/\/budgets/);

    // Baseline Safe-to-Spend = Checking €2,000 (Savings excluded)
    await expect(page.getByTestId('safe-to-spend-liquid')).toContainText('2,000.00');
    await expect(page.getByTestId('safe-to-spend-amount')).toContainText('2,000.00');

    // 5. Create monthly budget on parent category Food & Dining (€300, rollover ON)
    await page.getByTestId('open-budget-modal').click();
    await expect(page.getByTestId('budget-modal')).toBeVisible();
    const optgroupCount = await page
      .getByTestId('budget-category-select')
      .locator('optgroup')
      .count();
    expect(optgroupCount).toBeGreaterThan(0);

    await page.getByTestId('budget-category-select').selectOption({ label: 'Food & Dining' });
    await page.getByTestId('budget-amount-input').fill('300.00');
    await page.getByTestId('budget-rollover-checkbox').check();
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/budgets') && r.status() === 201),
      page.getByTestId('budget-submit-button').click(),
    ]);
    await expect(page.getByTestId('budget-row-Food & Dining')).toBeVisible();
    await expect(page.getByTestId('budget-remaining-Food & Dining')).toContainText('300.00');
    // Safe-to-Spend drops by €300 unspent budget -> €1,700.00
    await expect(page.getByTestId('safe-to-spend-amount')).toContainText('1,700.00');

    // 6. Record €100 Groceries expense (child of Food & Dining) -> parent rollup updates, Safe-to-Spend stays €1,700!
    const catsRes = await page.request.get('/api/categories');
    const catsJson = (await catsRes.json()) as {
      categories: Array<{ id: string; presetKey: string | null }>;
    };
    const groceriesCat = catsJson.categories.find((c) => c.presetKey === 'expense_food_groceries')!;
    const rentCat = catsJson.categories.find((c) => c.presetKey === 'expense_housing_rent')!;

    const accsRes = await page.request.get('/api/accounts');
    const accsJson = (await accsRes.json()) as {
      accounts: Array<{ id: string; name: string }>;
    };
    const checkingAcc = accsJson.accounts.find((a) => a.name === checkingName)!;

    const txRes = await page.request.post('/api/transactions', {
      data: {
        kind: 'expense',
        accountId: checkingAcc.id,
        date: today,
        amount: '100.00',
        payeeName: 'Local Grocer',
        categoryId: groceriesCat.id,
      },
    });
    expect(txRes.status()).toBe(201);

    await page.reload();
    await expect(page.getByTestId('budget-row-Food & Dining')).toContainText('100.00');
    await expect(page.getByTestId('budget-remaining-Food & Dining')).toContainText('200.00');
    // Liquid = €1,900, Unspent budget = €200 -> Safe-to-Spend STILL €1,700.00!
    await expect(page.getByTestId('safe-to-spend-amount')).toContainText('1,700.00');

    // 7. Navigate to next month -> verify +€200 rollover carries forward (€500 available)
    await page.getByTestId('budget-next-month').click();
    await expect(page.getByTestId('budgets-total-available')).toContainText('500.00');
    await page.getByTestId('budget-this-month').click();
    await expect(page.getByTestId('budgets-total-available')).toContainText('300.00');

    // 8. Verify Safe-to-Spend non-double-counting: Rent scheduled €1,000 + Rent budget €1,000
    const ruleRes = await page.request.post('/api/recurring', {
      data: {
        name: rentRuleName,
        kind: 'expense',
        accountId: checkingAcc.id,
        amount: '1000.00',
        categoryId: rentCat.id,
        frequency: 'monthly',
        startDate: today,
      },
    });
    expect(ruleRes.status()).toBe(201);

    await page.getByTestId('open-budget-modal').click();
    await page.getByTestId('budget-category-select').selectOption({ label: 'Rent / Mortgage' });
    await page.getByTestId('budget-amount-input').fill('1000.00');
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/budgets') && r.status() === 201),
      page.getByTestId('budget-submit-button').click(),
    ]);

    // Liquid €1,900 - Upcoming Bills €1,000 - Additional Unspent Budgets €200 = €700.00 (NOT -€300!)
    await expect(page.getByTestId('safe-to-spend-bills')).toContainText('1,000.00');
    await expect(page.getByTestId('safe-to-spend-budgets')).toContainText('200.00');
    await expect(page.getByTestId('safe-to-spend-amount')).toContainText('700.00');

    // 9. Create a yearly subscription on Checking -> create linked sinking fund from /subscriptions shortcut
    const yearlySubName = `Annual Suite ${suffix}`;
    const subCreateRes = await page.request.post('/api/recurring', {
      data: {
        name: yearlySubName,
        kind: 'expense',
        accountId: checkingAcc.id,
        amount: '219.99',
        frequency: 'yearly',
        startDate: inFiveMonths,
        subscription: { reminderDaysBefore: 7, autoRenew: true },
      },
    });
    expect(subCreateRes.status()).toBe(201);

    await page.goto('/subscriptions');
    await expect(page.getByTestId(`sub-create-goal-${yearlySubName}`)).toBeVisible();
    await page.getByTestId(`sub-create-goal-${yearlySubName}`).click();
    await expect(page).toHaveURL(/\/budgets\?tab=goals&fromRule=/);
    await expect(page.getByTestId('goal-modal')).toBeVisible();
    await expect(page.getByTestId('goal-name-input')).toHaveValue(yearlySubName);
    await expect(page.getByTestId('goal-target-input')).toHaveValue('219.99');
    await expect(page.getByTestId('goal-monthly-input')).toHaveValue('18.33');
    await page.getByTestId('goal-account-select').selectOption({
      label: `${savingsName} (€1,000.00)`,
    });
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/goals') && r.status() === 201),
      page.getByTestId('goal-submit-button').click(),
    ]);
    await expect(page.getByTestId(`goal-card-${yearlySubName}`)).toBeVisible();
    await expect(page.getByTestId(`goal-linked-rule-${yearlySubName}`)).toContainText(yearlySubName);

    // 9a. Virtual sinking fund #2: Annual Plan (€219.99 target, €0 earmarked, €18.33/mo) in Savings
    await page.getByTestId('open-goal-modal').click();
    await expect(page.getByTestId('goal-modal')).toBeVisible();
    await page.getByTestId('goal-name-input').fill(annualSubGoal);
    await page.getByTestId('goal-account-select').selectOption({
      label: `${savingsName} (€1,000.00)`,
    });
    await page.getByTestId('goal-target-input').fill('219.99');
    await page.getByTestId('goal-earmarked-input').fill('0.00');
    await page.getByTestId('goal-monthly-input').fill('18.33');
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/goals') && r.status() === 201),
      page.getByTestId('goal-submit-button').click(),
    ]);
    await expect(page.getByTestId(`goal-card-${annualSubGoal}`)).toBeVisible();

    // 9b. Virtual sinking fund #3: Club Fund (€450.00 target, €450.00 earmarked, €75.00/mo) in Savings
    await page.getByTestId('open-goal-modal').click();
    await page.getByTestId('goal-name-input').fill(clubGoal);
    await page.getByTestId('goal-account-select').selectOption({
      label: `${savingsName} (€1,000.00)`,
    });
    await page.getByTestId('goal-target-input').fill('450.00');
    await page.getByTestId('goal-earmarked-input').fill('450.00');
    await page.getByTestId('goal-monthly-input').fill('75.00');
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/goals') && r.status() === 201),
      page.getByTestId('goal-submit-button').click(),
    ]);

    // Savings pocket summary shows €1,000 balance, €450 in goals, €550 free (and desktop sidebar shows Free)
    await expect(page.getByTestId(`goal-account-pocket-${savingsName}`)).toContainText('550.00');
    if (!isMobile) {
      await expect(page.getByTestId(`sidebar-account-free-${savingsName}`)).toContainText('550.00');
    }
    // Safe-to-Spend stays €700.00 because Savings goals do NOT double-deduct from Checking!
    await expect(page.getByTestId('safe-to-spend-amount')).toContainText('700.00');

    // 9c. 1-click Fund Monthly allocates +€18.33 to Annual Suite & Annual Plan and +€75.00 to Club Fund
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/goals/fund-monthly') && r.ok()),
      page.getByTestId('fund-monthly-goals-btn').click(),
    ]);
    await expect(page.getByTestId(`goal-current-${yearlySubName}`)).toContainText('18.33');
    await expect(page.getByTestId(`goal-current-${annualSubGoal}`)).toContainText('18.33');
    await expect(page.getByTestId(`goal-current-${clubGoal}`)).toContainText('525.00');

    // Verify /subscriptions now shows the live Saved €18.33 / €219.99 (8%) badge for Annual Suite
    await page.goto('/subscriptions');
    await expect(page.getByTestId(`sub-goal-badge-${yearlySubName}`)).toContainText('18.33');
    await expect(page.getByTestId(`sub-goal-badge-${yearlySubName}`)).toContainText('219.99');
    await page.getByTestId(`sub-goal-badge-${yearlySubName}`).click();
    await expect(page).toHaveURL(/\/budgets\?tab=goals/);

    // 9d. Partial Release + Atomic Transfer on Club Fund: release €382.50 -> transfer Savings -> Checking
    await page.getByTestId(`goal-release-${clubGoal}`).click();
    await expect(page.getByTestId('goal-adjust-modal')).toBeVisible();
    await page.getByTestId('goal-adjust-amount-input').fill('382.50');
    await page.getByTestId('goal-release-transfer-checkbox').check();
    await page.getByTestId('goal-release-to-account-select').selectOption({ label: checkingName });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/release') && r.ok()),
      page.getByTestId('goal-adjust-submit-button').click(),
    ]);

    // Club Fund drops €525.00 -> €142.50; Checking increases €1,900 -> €2,282.50 -> Safe-to-Spend rises to €1,082.50
    await expect(page.getByTestId(`goal-current-${clubGoal}`)).toContainText('142.50');
    await expect(page.getByTestId('safe-to-spend-amount')).toContainText('1,082.50');

    // 9e. Linked Goal on Savings (€2,000 target in 5 months)
    await page.getByTestId('open-goal-modal').click();
    await page.getByTestId('goal-mode-linked').click();
    await page.getByTestId('goal-name-input').fill(emergencyName);
    await page.getByTestId('goal-target-input').fill('2000.00');
    await page.getByTestId('goal-target-date-input').fill(inFiveMonths);
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/goals') && r.status() === 201),
      page.getByTestId('goal-submit-button').click(),
    ]);
    await expect(page.getByTestId(`goal-card-${emergencyName}`)).toBeVisible();
    await expect(page.getByTestId(`goal-current-${emergencyName}`)).toContainText('617.50');

    // 10. Overview page surfaces Safe-to-Spend and Budgets/Goals snapshots
    await page.goto('/');
    await expect(page.getByTestId('overview-safe-to-spend')).toContainText('1,082.50');
    await expect(page.getByTestId('overview-budgets-card')).toContainText('100.00');
    await expect(page.getByTestId('overview-goals-card')).toContainText(annualSubGoal);

    // 11. Dark-mode modal input contrast check
    await page.getByTestId('user-menu-trigger').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/theme') && r.ok()),
      page.getByTestId('theme-toggle-dark').click(),
    ]);
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await page.keyboard.press('Escape');

    await page.goto('/budgets');
    await page.getByTestId('open-budget-modal').click();
    await expect(page.getByTestId('budget-modal')).toBeVisible();
    const inputBg = await page
      .getByTestId('budget-amount-input')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(inputBg).not.toBe('rgb(255, 255, 255)');
    await page.keyboard.press('Escape');

    // Reset theme back to light
    await page.getByTestId('user-menu-trigger').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/theme') && r.ok()),
      page.getByTestId('theme-toggle-light').click(),
    ]);
    await page.keyboard.press('Escape');

    // 12. Viewer RBAC: ensure Sam exists in users table, invite Sam as viewer, switch to Sam -> read-only UI & 403 on write APIs
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/dev-switch') && r.ok()),
      page.getByTestId('dev-switch-sam').click(),
    ]);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/dev-switch') && r.ok()),
      page.getByTestId('dev-switch-alex').click(),
    ]);
    const alexSwitcher = page.getByTestId('workspace-switcher');
    const alexBookId = await alexSwitcher
      .locator('option', { hasText: bookName })
      .first()
      .getAttribute('value');
    expect(alexBookId).toBeTruthy();
    if ((await alexSwitcher.inputValue()) !== alexBookId) {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/workspaces/active') && r.ok()),
        alexSwitcher.selectOption(alexBookId!),
      ]);
    }

    await page.goto('/books');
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
    const samSwitcher = page.getByTestId('workspace-switcher');
    const viewerBookId = await samSwitcher
      .locator('option', { hasText: bookName })
      .first()
      .getAttribute('value');
    expect(viewerBookId).toBeTruthy();
    if ((await samSwitcher.inputValue()) !== viewerBookId) {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/workspaces/active') && r.ok()),
        samSwitcher.selectOption(viewerBookId!),
      ]);
    }

    await page.goto('/budgets');
    await expect(page.getByTestId('open-budget-modal')).not.toBeVisible();
    await expect(page.locator('body')).toContainText(/Viewer access|Kijkrechten/);

    const forbiddenBudget = await page.request.post('/api/budgets', {
      data: { categoryId: groceriesCat.id, effectiveMonth: today.slice(0, 7), amount: '50.00' },
    });
    expect(forbiddenBudget.status()).toBe(403);

    const forbiddenGoal = await page.request.post('/api/goals', {
      data: { name: 'Nope', mode: 'virtual', targetAmount: '100.00' },
    });
    expect(forbiddenGoal.status()).toBe(403);
  });
});
