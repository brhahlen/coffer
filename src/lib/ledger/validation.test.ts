import { describe, expect, it } from 'vitest';
import { parseTransactionBody } from './parse-tx-body';
import {
  isAccountType,
  isIsoDate,
  isUuid,
  normalizeName,
  parseCurrency,
  parseMinorUnitsInput,
  parseRequiredName,
} from './validation';

const ACC_A = '11111111-1111-4111-8111-111111111111';
const ACC_B = '22222222-2222-4222-8222-222222222222';
const CAT_A = '33333333-3333-4333-8333-333333333333';
const CAT_B = '44444444-4444-4444-8444-444444444444';

describe('ledger validation helpers', () => {
  it('validates UUIDs and real calendar ISO dates', () => {
    expect(isUuid('442b839c-ec11-4cdd-bcf7-8f766263cd03')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);

    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
  });

  it('parses NL and EN decimal strings and integer minor units', () => {
    expect(parseMinorUnitsInput('1.234,56')).toBe(123456);
    expect(parseMinorUnitsInput('1,234.56')).toBe(123456);
    expect(parseMinorUnitsInput('-12,50')).toBe(-1250);
    expect(parseMinorUnitsInput(4200)).toBe(4200);
    expect(parseMinorUnitsInput(12.34)).toBeNull();
    expect(parseMinorUnitsInput('abc')).toBeNull();
  });

  it('normalizes names and checks enums & currencies', () => {
    expect(normalizeName('  Albert   Heijn ')).toBe('albert heijn');
    expect(parseRequiredName('  Checking  ')).toBe('Checking');
    expect(parseRequiredName('   ')).toBeNull();
    expect(parseCurrency('eur')).toBe('EUR');
    expect(parseCurrency('EURO')).toBeNull();
    expect(isAccountType('credit_card')).toBe(true);
    expect(isAccountType('crypto')).toBe(false);
  });

  it('parses expense, split, and transfer request payloads safely', () => {
    const splitRes = parseTransactionBody({
      kind: 'expense',
      accountId: ACC_A,
      date: '2026-03-10',
      amount: '60,00',
      payeeName: 'Supermarket',
      splits: [
        { categoryId: CAT_A, amount: '45,00' },
        { categoryId: CAT_B, amount: '15,00' },
      ],
    });
    expect(splitRes.ok).toBe(true);
    if (splitRes.ok && splitRes.data.kind === 'expense') {
      expect(splitRes.data.amountCents).toBe(6000);
      expect(splitRes.data.splits?.map((s) => s.amountCents)).toEqual([-4500, -1500]);
    }

    const missingPayee = parseTransactionBody({
      kind: 'expense',
      accountId: ACC_A,
      date: '2026-03-10',
      amount: '15,00',
    });
    expect(missingPayee.ok).toBe(false);

    const sameAccTransfer = parseTransactionBody({
      kind: 'transfer',
      accountId: ACC_A,
      toAccountId: ACC_A,
      date: '2026-03-10',
      amount: '100',
    });
    expect(sameAccTransfer.ok).toBe(false);

    const okTransfer = parseTransactionBody({
      kind: 'transfer',
      accountId: ACC_A,
      toAccountId: ACC_B,
      date: '2026-03-10',
      amount: '125,50',
      tagNames: ['#recurring', '  Vacation  ', 'RECURRING'],
    });
    expect(okTransfer.ok).toBe(true);
    if (okTransfer.ok) {
      expect(okTransfer.data.tagNames).toEqual(['recurring', 'Vacation']);
    }
  });
});
