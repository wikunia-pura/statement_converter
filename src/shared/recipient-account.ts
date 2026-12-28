/**
 * The other side's bank account as rules and the booking history compare it: the
 * 26 digits of a Polish number, whatever the bank wrote around them ("PL61 1090…",
 * "/PL611090…", plain digits). Null for anything else — an empty field, a foreign
 * IBAN, a number the bank cut short: half an account number identifies nobody.
 */
export function normalizeRecipientAccount(raw: string | null | undefined): string | null {
  const compact = (raw ?? '').replace(/[\s/-]/g, '').toUpperCase().replace(/^PL/, '');
  // All zeros is how some exports write "no account".
  return /^\d{26}$/.test(compact) && !/^0+$/.test(compact) ? compact : null;
}

/** "61109010140000071219812874" → "61 1090 1014 0000 0712 1981 2874", as it stands on an invoice. */
export function formatRecipientAccount(account: string): string {
  return account.length === 26 ? `${account.slice(0, 2)} ${account.slice(2).replace(/(\d{4})(?=\d)/g, '$1 ')}` : account;
}

/** Whether the check digits of a normalized account fit the rest — a mistyped digit breaks them. */
export function hasValidCheckDigits(account: string): boolean {
  // IBAN: the country code (PL = 2521) and the check digits go to the end, the whole mod 97 is 1.
  return BigInt(`${account.slice(2)}2521${account.slice(0, 2)}`) % 97n === 1n;
}
