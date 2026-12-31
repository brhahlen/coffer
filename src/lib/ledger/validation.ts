import {
  ACCOUNT_TYPES,
  CATEGORY_KINDS,
  WORKSPACE_ROLES,
  WORKSPACE_TYPES,
  type AccountType,
  type CategoryKind,
  type WorkspaceRole,
  type WorkspaceType,
} from '@/db/schema';
import { assertMinorUnits, parseAmountToCents } from '@/lib/money';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function parseRequiredName(value: unknown, maxLength = 120): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0 || trimmed.length > maxLength) return null;
  return trimmed;
}

export function parseOptionalMemo(value: unknown, maxLength = 500): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLength) return undefined;
  return trimmed;
}

export function parseCurrency(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  return CURRENCY_RE.test(upper) ? upper : null;
}

export function isWorkspaceType(value: unknown): value is WorkspaceType {
  return typeof value === 'string' && (WORKSPACE_TYPES as readonly string[]).includes(value);
}

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === 'string' && (WORKSPACE_ROLES as readonly string[]).includes(value);
}

export function isAccountType(value: unknown): value is AccountType {
  return typeof value === 'string' && (ACCOUNT_TYPES as readonly string[]).includes(value);
}

export function isCategoryKind(value: unknown): value is CategoryKind {
  return typeof value === 'string' && (CATEGORY_KINDS as readonly string[]).includes(value);
}

/**
 * Accepts either a safe integer cents value or a NL/EN formatted decimal string.
 */
export function parseMinorUnitsInput(value: unknown): number | null {
  if (typeof value === 'number') {
    try {
      return assertMinorUnits(value);
    } catch {
      return null;
    }
  }
  if (typeof value === 'string') {
    try {
      return parseAmountToCents(value);
    } catch {
      return null;
    }
  }
  return null;
}
