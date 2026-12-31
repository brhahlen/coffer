import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import nl from '../../messages/nl.json';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj)
    .flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return flattenKeys(value as Record<string, unknown>, path);
      }
      return [path];
    })
    .sort();
}

describe('i18n message catalogs', () => {
  it('keeps Dutch (nl) and English (en) translation keys in exact parity', () => {
    expect(flattenKeys(nl)).toEqual(flattenKeys(en));
  });
});
