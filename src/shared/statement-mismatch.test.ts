import { describe, expect, it } from 'vitest';
import { statementMismatches } from './statement-mismatch';
import type { Adres, Bank } from './types';

const ACC_A = '11102010260000000000000001';
const ACC_B = '22102010260000000000000002';
const adr = (id: number, nazwa: string, extra: Partial<Adres> = {}): Adres =>
  ({ id, nazwa, createdAt: '', ...extra }) as Adres;
const bank = (id: number, name: string): Bank => ({ id, name }) as Bank;

const adresy = [
  adr(1, 'Naruszewicza 2', { accountNumbers: [ACC_A], bankId: 10 }),
  adr(2, 'Bałuckiego 23', { accountNumbers: [ACC_B] }),
  adr(3, 'Bez rachunków'),
];
const banks = [bank(10, 'PKO BP'), bank(11, 'Santander')];

describe('statementMismatches', () => {
  it('says nothing when everything agrees', () => {
    expect(statementMismatches({ adresId: 1, bankId: 10, detectedAccounts: [ACC_A] }, adresy, banks)).toEqual([]);
  });

  it('flags an account that belongs to another community', () => {
    expect(statementMismatches({ adresId: 1, bankId: 10, detectedAccounts: [ACC_B] }, adresy, banks)).toEqual([
      { kind: 'account-other-community', name: 'Bałuckiego 23' },
    ]);
  });

  it('flags an account nobody owns when the community has its own', () => {
    expect(
      statementMismatches({ adresId: 1, bankId: 10, detectedAccounts: ['33102010260000000000000003'] }, adresy, banks),
    ).toEqual([{ kind: 'account-not-registered' }]);
  });

  it('cannot judge an account against a community with none registered', () => {
    expect(
      statementMismatches({ adresId: 3, bankId: null, detectedAccounts: ['33102010260000000000000003'] }, adresy, banks),
    ).toEqual([]);
  });

  it('flags a statement booked before only for another community', () => {
    expect(
      statementMismatches({ adresId: 1, bankId: 10 }, adresy, banks, [{ adresId: 2, adresNazwa: 'Bałuckiego 23' }]),
    ).toEqual([{ kind: 'prior-other-community', name: 'Bałuckiego 23' }]);
  });

  it('lets a correction through: also booked for this community before', () => {
    expect(
      statementMismatches({ adresId: 1, bankId: 10 }, adresy, banks, [
        { adresId: 2, adresNazwa: 'Bałuckiego 23' },
        { adresId: 1, adresNazwa: 'Naruszewicza 2' },
      ]),
    ).toEqual([]);
  });

  it('flags a bank that is not the community’s', () => {
    expect(statementMismatches({ adresId: 1, bankId: 11 }, adresy, banks)).toEqual([
      { kind: 'bank', adresBank: 'PKO BP', fileBank: 'Santander' },
    ]);
  });

  it('says nothing without a community', () => {
    expect(statementMismatches({ adresId: null, bankId: 10, detectedAccounts: [ACC_B] }, adresy, banks)).toEqual([]);
  });
});
