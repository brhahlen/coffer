import { describe, expect, it } from 'vitest';
import { assertMinorUnits, formatCents, parseAmountToCents } from './money';

describe('money precision utilities', () => {
  it('parses integer, NL, and EN formatted amounts without floating-point drift', () => {
    expect(parseAmountToCents('0')).toBe(0);
    expect(parseAmountToCents('-0,00')).toBe(0);
    expect(parseAmountToCents('42')).toBe(4200);
    expect(parseAmountToCents('12,5')).toBe(1250);
    expect(parseAmountToCents('12.50')).toBe(1250);
    expect(parseAmountToCents('-19,99')).toBe(-1999);
    expect(parseAmountToCents('1.234,56')).toBe(123456);
    expect(parseAmountToCents('1,234.56')).toBe(123456);
    expect(parseAmountToCents('€ 1.234,56')).toBe(123456);
    // Classic float trap: 19.99 * 100 === 1998.9999999999998 in IEEE-754
    expect(parseAmountToCents('19.99')).toBe(1999);
    expect(parseAmountToCents('1.234.567')).toBe(123456700);
  });

  it('rejects malformed or ambiguous decimal inputs', () => {
    expect(() => parseAmountToCents('')).toThrow();
    expect(() => parseAmountToCents('abc')).toThrow();
    expect(() => parseAmountToCents('12.345')).toThrow();
    expect(() => parseAmountToCents('1.2.3')).toThrow();
    expect(() => parseAmountToCents('12,')).toThrow();
  });

  it('rejects non-integer or unsafe minor units', () => {
    expect(() => assertMinorUnits(12.5)).toThrow(RangeError);
    expect(() => assertMinorUnits(Number.NaN)).toThrow(RangeError);
    expect(() => assertMinorUnits(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(assertMinorUnits(-500)).toBe(-500);
  });

  it('formats cents cleanly for Dutch and English locales', () => {
    const nl = formatCents(123456, 'nl', 'EUR');
    const en = formatCents(123456, 'en', 'EUR');
    expect(nl).toContain('1.234,56');
    expect(nl).toContain('€');
    expect(en).toContain('1,234.56');
    expect(en).toContain('€');
  });
});
