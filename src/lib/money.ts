export type SupportedLocale = 'nl' | 'en';

export function assertMinorUnits(cents: number): number {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`Monetary amount must be a safe integer in minor units, got: ${cents}`);
  }
  return cents;
}

const THOUSANDS_RE = /^\d{1,3}(?:[.,]\d{3})+$/;
const PLAIN_INT_RE = /^\d+$/;

/**
 * Parses a NL ("1.234,56") or EN ("1,234.56") decimal amount string into integer minor units (cents)
 * using exact integer arithmetic (never floating-point multiplication).
 */
export function parseAmountToCents(raw: string): number {
  const cleaned = raw.trim().replace(/[€\s]/g, '');
  if (!cleaned) {
    throw new Error('Amount cannot be empty');
  }

  const negative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');
  if (!unsigned) {
    throw new Error(`Invalid amount: "${raw}"`);
  }

  const lastComma = unsigned.lastIndexOf(',');
  const lastDot = unsigned.lastIndexOf('.');
  let intPart = unsigned;
  let fracPart = '';

  if (lastComma !== -1 && lastDot !== -1) {
    // Both separators present: whichever appears last is the decimal separator.
    const decIndex = Math.max(lastComma, lastDot);
    const thousandsSep = decIndex === lastComma ? '.' : ',';
    const rawInt = unsigned.slice(0, decIndex);
    fracPart = unsigned.slice(decIndex + 1);

    if (
      rawInt.includes(decIndex === lastComma ? ',' : '.') ||
      !(PLAIN_INT_RE.test(rawInt) || (rawInt.includes(thousandsSep) && THOUSANDS_RE.test(rawInt)))
    ) {
      throw new Error(`Invalid thousands grouping in amount: "${raw}"`);
    }
    intPart = rawInt.replaceAll(thousandsSep, '');
  } else if (lastComma !== -1 || lastDot !== -1) {
    const sep = lastComma !== -1 ? ',' : '.';
    const parts = unsigned.split(sep);

    if (parts.length > 2) {
      // Multiple identical separators: must be valid thousands grouping with no decimals.
      if (!THOUSANDS_RE.test(unsigned)) {
        throw new Error(`Invalid amount: "${raw}"`);
      }
      intPart = parts.join('');
    } else {
      const [left, right] = parts;
      if (right.length === 0 || right.length > 2) {
        throw new Error(`Expected 1 or 2 decimal digits in amount: "${raw}"`);
      }
      intPart = left === '' ? '0' : left;
      fracPart = right;
    }
  }

  if (!PLAIN_INT_RE.test(intPart) || (fracPart && !PLAIN_INT_RE.test(fracPart))) {
    throw new Error(`Invalid numeric characters in amount: "${raw}"`);
  }

  const paddedFrac = fracPart.padEnd(2, '0');
  const major = BigInt(intPart);
  const minor = BigInt(paddedFrac);
  const total = (major * 100n + minor) * (negative ? -1n : 1n);

  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Amount exceeds safe integer minor units: "${raw}"`);
  }

  // Normalize -0 to 0.
  return total === 0n ? 0 : Number(total);
}

export function formatCents(
  cents: number,
  locale: SupportedLocale,
  currency = 'EUR',
): string {
  assertMinorUnits(cents);

  const negative = cents < 0;
  const abs = Math.abs(cents);
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, '0');
  const decimalString = `${negative ? '-' : ''}${major}.${minor}` as `${number}`;

  return new Intl.NumberFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(decimalString);
}
