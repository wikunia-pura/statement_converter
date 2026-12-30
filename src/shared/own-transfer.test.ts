/** Transfers between two accounts of one community. All data below is synthetic. */
import { describe, it, expect } from 'vitest';
import { isOwnTransfer, legacyTyp, OWN_TRANSFER_TYP, ownTransferEntry, ownTransferImportConflict, ownTransferTakenBy } from './own-transfer';
import type { Adres, Kontrahent, KontrahentTyp } from './types';

const RUNNING = '00123456780000000000000001';
const FUND = '00123456780000000000000002';
const FOREIGN = '00123456780000000000000003';

const address = (id: number, accountNumbers: string[], accountTypes: Record<string, number>): Adres =>
  ({ id, nazwa: `Testowa ${id}`, alternativeNames: [], accountNumbers, accountTypes }) as unknown as Adres;
const entry = (id: number, ...typy: KontrahentTyp[]): Kontrahent =>
  ({ id, nazwa: `Wpis ${id}`, kontoKontrahenta: `149-${id}`, typy, alternativeNames: [] }) as unknown as Kontrahent;

const community = address(1, [RUNNING, FUND], { [RUNNING]: 4, [FUND]: 5 });

describe('isOwnTransfer', () => {
  it('holds from either side', () => {
    expect(isOwnTransfer(RUNNING, [FUND], [community])).toBe(true);
    expect(isOwnTransfer(FUND, [RUNNING], [community])).toBe(true);
  });

  it('reads the numbers with a prefix and spaces', () => {
    expect(isOwnTransfer(`PL${RUNNING}`, ['PL00 1234 5678 0000 0000 0000 0002'], [community])).toBe(true);
  });

  it('ignores the statement\'s own account repeated in another field', () => {
    expect(isOwnTransfer(RUNNING, [RUNNING, FUND], [community])).toBe(true);
  });

  it('says no to an overnight deposit, which quotes only the statement\'s own account', () => {
    expect(isOwnTransfer(RUNNING, [RUNNING], [community])).toBe(false);
  });

  it('says no without a counterparty or a statement account', () => {
    expect(isOwnTransfer(RUNNING, [undefined, ''], [community])).toBe(false);
    expect(isOwnTransfer(undefined, [FUND], [community])).toBe(false);
  });

  it('says no to an account that is not on the address, or is on another one', () => {
    expect(isOwnTransfer(RUNNING, [FOREIGN], [community])).toBe(false);
    expect(isOwnTransfer(RUNNING, [FOREIGN], [community, address(2, [FOREIGN], { [FOREIGN]: 5 })])).toBe(false);
  });

  it('says no when one number is on two addresses', () => {
    expect(isOwnTransfer(RUNNING, [FUND], [community, address(2, [FUND], { [FUND]: 5 })])).toBe(false);
  });

  it('says no to two accounts of the same type, or with a type missing', () => {
    expect(isOwnTransfer(RUNNING, [FUND], [address(1, [RUNNING, FUND], { [RUNNING]: 4, [FUND]: 4 })])).toBe(false);
    expect(isOwnTransfer(RUNNING, [FUND], [address(1, [RUNNING, FUND], { [RUNNING]: 4 })])).toBe(false);
  });

  it('says no when two different other numbers are quoted', () => {
    expect(isOwnTransfer(RUNNING, [FUND, FOREIGN], [community])).toBe(false);
  });
});

describe('the entry that takes own transfers', () => {
  it('is the only marked one; none or two mean no entry', () => {
    const marked = entry(1, OWN_TRANSFER_TYP);
    expect(ownTransferEntry([entry(2, 'Kontrahent'), marked])).toBe(marked);
    expect(ownTransferEntry([entry(2, 'Kontrahent')])).toBeNull();
    expect(ownTransferEntry([marked, entry(2, OWN_TRANSFER_TYP)])).toBeNull();
    expect(ownTransferEntry(undefined)).toBeNull();
  });

  it('refuses a second entry, but not the same one saved again', () => {
    const entries = [entry(1, OWN_TRANSFER_TYP), entry(2, 'Kontrahent')];
    expect(ownTransferTakenBy(entries, [OWN_TRANSFER_TYP], 2)?.id).toBe(1);
    expect(ownTransferTakenBy(entries, [OWN_TRANSFER_TYP])?.id).toBe(1);
    expect(ownTransferTakenBy(entries, [OWN_TRANSFER_TYP], 1)).toBeNull();
    expect(ownTransferTakenBy(entries, ['Kontrahent'], 2)).toBeNull();
  });

  it('takes no account of an inactive entry, which also leaves the role free', () => {
    const off = { ...entry(1, OWN_TRANSFER_TYP), nieaktywny: true };
    const on = entry(2, OWN_TRANSFER_TYP);
    expect(ownTransferEntry([off])).toBeNull();
    expect(ownTransferEntry([off, on])).toBe(on);
    expect(ownTransferTakenBy([off], [OWN_TRANSFER_TYP], 3)).toBeNull();
  });

  it('refuses an imported file only when two active entries would hold the role after it', () => {
    const entries = [entry(1, OWN_TRANSFER_TYP), entry(2, 'Kontrahent')];
    const line = (id: number, typy: KontrahentTyp[] = [], inactive = false) =>
      ({ symbol: `149-${id}`, nazwa: `Wpis ${id}`, typy, inactive });
    const takes = line(2, [OWN_TRANSFER_TYP]);
    expect(ownTransferImportConflict(entries, [takes])).toEqual({ nazwa: 'Wpis 1', kontoKontrahenta: '149-1' });
    expect(ownTransferImportConflict(entries, [line(1), takes])?.kontoKontrahenta).toBe('149-1');
    expect(ownTransferImportConflict([], [line(1, [OWN_TRANSFER_TYP]), takes])).not.toBeNull();
    // Moved within the file, given up as inactive, or simply exported and read back.
    expect(ownTransferImportConflict(entries, [takes, line(1, ['Kontrahent'])])).toBeNull();
    expect(ownTransferImportConflict(entries, [takes, line(1, [OWN_TRANSFER_TYP], true)])).toBeNull();
    expect(ownTransferImportConflict(entries, [line(1, [OWN_TRANSFER_TYP]), line(2, ['Kontrahent'])])).toBeNull();
  });

  it('writes a value the legacy column accepts', () => {
    expect(legacyTyp([OWN_TRANSFER_TYP])).toBe('Kontrahent');
    expect(legacyTyp([OWN_TRANSFER_TYP, 'Pozostałe koszty'])).toBe('Pozostałe koszty');
    expect(legacyTyp(['Pozostałe przychody'])).toBe('Pozostałe przychody');
  });
});
