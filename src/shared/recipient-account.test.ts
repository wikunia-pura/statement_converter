import { describe, it, expect } from 'vitest';
import { hasValidCheckDigits, normalizeRecipientAccount } from './recipient-account';

describe('recipient account', () => {
  it('reads the 26 digits whatever stands around them', () => {
    expect(normalizeRecipientAccount('PL61 1090 1014 0000 0712 1981 2874')).toBe('61109010140000071219812874');
    expect(normalizeRecipientAccount('6110901014000007121981287')).toBeNull();
  });

  it('tells a mistyped number by its check digits', () => {
    expect(hasValidCheckDigits('61109010140000071219812874')).toBe(true);
    expect(hasValidCheckDigits('61109010140000071219812875')).toBe(false);
  });
});
