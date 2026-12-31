import { describe, expect, it } from 'vitest';
import { getCategoryDisplayName } from './presets';

describe('auto-translating starter categories', () => {
  it('resolves NL and EN names dynamically when presetKey is set', () => {
    const preset = { name: 'Boodschappen', presetKey: 'expense_food_groceries' };
    expect(getCategoryDisplayName(preset, 'nl')).toBe('Boodschappen');
    expect(getCategoryDisplayName(preset, 'en')).toBe('Groceries');
  });

  it('preserves stored name for custom or manually renamed categories', () => {
    expect(getCategoryDisplayName({ name: 'Coffee Beans', presetKey: null }, 'nl')).toBe(
      'Coffee Beans',
    );
    expect(getCategoryDisplayName({ name: 'Custom', presetKey: 'unknown_key' }, 'en')).toBe(
      'Custom',
    );
  });
});
