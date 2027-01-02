import {
  bigint,
  boolean,
  char,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

// Shared helper for ledger columns: integer minor units (cents) in BIGINT.
export const minorUnits = (name: string) => bigint(name, { mode: 'number' });

export const WORKSPACE_TYPES = ['personal', 'shared', 'kids'] as const;
export type WorkspaceType = (typeof WORKSPACE_TYPES)[number];

export const WORKSPACE_ROLES = ['owner', 'editor', 'viewer'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const ACCOUNT_TYPES = [
  'checking',
  'savings',
  'cash',
  'credit_card',
  'loan',
  'investment',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CATEGORY_KINDS = ['income', 'expense'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const RECURRING_KINDS = ['expense', 'income', 'transfer'] as const;
export type RecurringKind = (typeof RECURRING_KINDS)[number];

export const RECURRENCE_FREQUENCIES = [
  'weekly',
  'biweekly',
  'monthly',
  'quarterly',
  'yearly',
] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const RECURRING_STATUSES = ['active', 'paused', 'cancelled'] as const;
export type RecurringStatus = (typeof RECURRING_STATUSES)[number];

export const SAVINGS_GOAL_MODES = ['linked', 'virtual'] as const;
export type SavingsGoalMode = (typeof SAVINGS_GOAL_MODES)[number];

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  oidcSubject: text('oidc_subject').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  preferredName: text('preferred_name'),
  locale: text('locale').$type<'nl' | 'en'>().notNull().default('nl'),
  lowBalanceThresholdCents: minorUnits('low_balance_threshold_cents').notNull().default(20000),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  type: text('type').$type<WorkspaceType>().notNull().default('personal'),
  currency: char('currency', { length: 3 }).notNull().default('EUR'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').$type<WorkspaceRole>().notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.userId] })],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').$type<AccountType>().notNull().default('checking'),
    currency: char('currency', { length: 3 }).notNull().default('EUR'),
    openingBalanceCents: minorUnits('opening_balance_cents').notNull().default(0),
    openingBalanceDate: date('opening_balance_date', { mode: 'string' }).notNull(),
    isArchived: boolean('is_archived').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('accounts_workspace_idx').on(table.workspaceId, table.isArchived, table.sortOrder)],
);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    presetKey: text('preset_key'),
    kind: text('kind').$type<CategoryKind>().notNull().default('expense'),
    sortOrder: integer('sort_order').notNull().default(0),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('categories_workspace_idx').on(
      table.workspaceId,
      table.kind,
      table.parentId,
      table.sortOrder,
    ),
  ],
);

export const payees = pgTable(
  'payees',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    defaultCategoryId: uuid('default_category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('payees_workspace_normalized_uidx').on(table.workspaceId, table.normalizedName),
  ],
);

export const recurringRules = pgTable(
  'recurring_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    kind: text('kind').$type<RecurringKind>().notNull().default('expense'),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    transferAccountId: uuid('transfer_account_id').references(() => accounts.id, {
      onDelete: 'restrict',
    }),
    amountCents: minorUnits('amount_cents').notNull(),
    payeeId: uuid('payee_id').references(() => payees.id, { onDelete: 'set null' }),
    memo: text('memo'),
    frequency: text('frequency').$type<RecurrenceFrequency>().notNull().default('monthly'),
    interval: integer('interval').notNull().default(1),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    nextDueDate: date('next_due_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }),
    autoPost: boolean('auto_post').notNull().default(false),
    status: text('status').$type<RecurringStatus>().notNull().default('active'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('recurring_rules_workspace_status_due_idx').on(
      table.workspaceId,
      table.status,
      table.nextDueDate,
    ),
    index('recurring_rules_account_idx').on(table.accountId),
  ],
);

export const recurringRuleSplits = pgTable(
  'recurring_rule_splits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recurringRuleId: uuid('recurring_rule_id')
      .notNull()
      .references(() => recurringRules.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    amountCents: minorUnits('amount_cents').notNull(),
    memo: text('memo'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('recurring_rule_splits_rule_idx').on(table.recurringRuleId),
    index('recurring_rule_splits_category_idx').on(table.categoryId),
  ],
);

export const subscriptionMetadata = pgTable('subscription_metadata', {
  recurringRuleId: uuid('recurring_rule_id')
    .primaryKey()
    .references(() => recurringRules.id, { onDelete: 'cascade' }),
  providerUrl: text('provider_url'),
  reminderDaysBefore: integer('reminder_days_before').notNull().default(7),
  autoRenew: boolean('auto_renew').notNull().default(true),
  cancelledAt: date('cancelled_at', { mode: 'string' }),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    date: date('date', { mode: 'string' }).notNull(),
    amountCents: minorUnits('amount_cents').notNull(),
    payeeId: uuid('payee_id').references(() => payees.id, { onDelete: 'set null' }),
    memo: text('memo'),
    transferGroupId: uuid('transfer_group_id'),
    transferAccountId: uuid('transfer_account_id').references(() => accounts.id, {
      onDelete: 'restrict',
    }),
    recurringRuleId: uuid('recurring_rule_id').references(() => recurringRules.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('transactions_workspace_date_idx').on(table.workspaceId, table.date, table.createdAt),
    index('transactions_account_date_idx').on(table.accountId, table.date, table.createdAt),
    index('transactions_transfer_group_idx').on(table.transferGroupId),
    index('transactions_recurring_rule_idx').on(table.recurringRuleId),
  ],
);

export const transactionSplits = pgTable(
  'transaction_splits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    amountCents: minorUnits('amount_cents').notNull(),
    memo: text('memo'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    index('transaction_splits_tx_idx').on(table.transactionId),
    index('transaction_splits_category_idx').on(table.categoryId),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tags_workspace_normalized_uidx').on(table.workspaceId, table.normalizedName),
  ],
);

export const transactionTags = pgTable(
  'transaction_tags',
  {
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.transactionId, table.tagId] }),
    index('transaction_tags_tag_idx').on(table.tagId),
  ],
);

export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    effectiveMonth: char('effective_month', { length: 7 }).notNull(),
    amountCents: minorUnits('amount_cents').notNull(),
    rollover: boolean('rollover').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('budgets_workspace_category_month_uidx').on(
      table.workspaceId,
      table.categoryId,
      table.effectiveMonth,
    ),
    index('budgets_workspace_month_idx').on(table.workspaceId, table.effectiveMonth),
  ],
);

export const savingsGoals = pgTable(
  'savings_goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    mode: text('mode').$type<SavingsGoalMode>().notNull().default('virtual'),
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
    recurringRuleId: uuid('recurring_rule_id').references(() => recurringRules.id, {
      onDelete: 'set null',
    }),
    targetAmountCents: minorUnits('target_amount_cents').notNull(),
    earmarkedCents: minorUnits('earmarked_cents').notNull().default(0),
    monthlyContributionCents: minorUnits('monthly_contribution_cents'),
    targetDate: date('target_date', { mode: 'string' }),
    notes: text('notes'),
    isArchived: boolean('is_archived').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('savings_goals_workspace_idx').on(table.workspaceId, table.isArchived, table.sortOrder),
    index('savings_goals_recurring_rule_idx').on(table.recurringRuleId),
  ],
);

export type User = typeof users.$inferSelect;
export type Workspace = typeof workspaces.$inferSelect;
export type WorkspaceMember = typeof workspaceMembers.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Payee = typeof payees.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type TransactionSplit = typeof transactionSplits.$inferSelect;
export type Tag = typeof tags.$inferSelect;
export type TransactionTag = typeof transactionTags.$inferSelect;
export type RecurringRule = typeof recurringRules.$inferSelect;
export type RecurringRuleSplit = typeof recurringRuleSplits.$inferSelect;
export type SubscriptionMetadata = typeof subscriptionMetadata.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type SavingsGoal = typeof savingsGoals.$inferSelect;
