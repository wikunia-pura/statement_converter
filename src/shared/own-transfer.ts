/**
 * A transfer between two bank accounts of the same community — the running-costs
 * account topping up the renovation fund, or the other way round.
 *
 * Its title may be a single word ("ZASILENIE") and its counterparty is the
 * community itself, so neither says where to book it. The bank account numbers
 * do: both ends of the transfer are accounts entered on one address in Adresy.
 *
 * The rule states no account symbol. The destination is the contractor entry
 * holding the role `OWN_TRANSFER_TYP`; with no such entry the rule is off.
 *
 * Every condition below must hold, and a doubt means "not an own transfer":
 * - the whole 26-digit numbers are compared, never a part of them;
 * - both accounts are on the same single address;
 * - both have an account type set, and the types differ — the two sides of the
 *   books this transfer moves money between.
 * An overnight deposit quotes the statement's own account as the counterparty,
 * so it never qualifies and goes on being booked by its title.
 */
import { normalizeAccount } from './account-extractor';
import type { Adres, Kontrahent, KontrahentTyp } from './types';

export const OWN_TRANSFER_TYP: KontrahentTyp = 'Przelewy między własnymi kontami';

/**
 * The entry own transfers are booked to, or null when none is marked. Saving a
 * second one is refused (database.ts); should the data hold two anyway, neither
 * is picked — there is no telling which account is right.
 */
export function ownTransferEntry(contractors: readonly Kontrahent[] | undefined): Kontrahent | null {
  const marked = (contractors ?? []).filter((k) => !k.nieaktywny && k.typy?.includes(OWN_TRANSFER_TYP));
  return marked.length === 1 ? marked[0] : null;
}

/**
 * Whether the transfer runs between two accounts of one community.
 *
 * `counterpartyAccounts` is every counterparty-account field the format has;
 * some banks repeat the statement's own account in one of them, which is
 * ignored. Two different foreign numbers are a doubt, so the answer is no.
 */
export function isOwnTransfer(
  statementAccount: string | null | undefined,
  counterpartyAccounts: ReadonlyArray<string | null | undefined>,
  addresses: readonly Adres[] | undefined,
): boolean {
  const own = normalizeAccount(statementAccount);
  if (!own) return false;

  const others = new Set<string>();
  for (const raw of counterpartyAccounts) {
    const account = normalizeAccount(raw);
    if (account && account !== own) others.add(account);
  }
  if (others.size !== 1) return false;
  const [other] = others;

  const holding = (account: string): Adres[] =>
    (addresses ?? []).filter((a) => (a.accountNumbers ?? []).some((n) => normalizeAccount(n) === account));
  const owners = holding(own);
  const otherOwners = holding(other);
  if (owners.length !== 1 || otherOwners.length !== 1 || owners[0].id !== otherOwners[0].id) return false;

  const typeOf = (account: string): number | undefined =>
    Object.entries(owners[0].accountTypes ?? {}).find(([n]) => normalizeAccount(n) === account)?.[1];
  const ownType = typeOf(own);
  const otherType = typeOf(other);
  return ownType != null && otherType != null && ownType !== otherType;
}

/** Another entry that already holds the role `typy` asks for, so saving must be refused; null = free. */
export function ownTransferTakenBy(
  entries: readonly Kontrahent[],
  typy: readonly KontrahentTyp[],
  excludeId?: number,
): Kontrahent | null {
  if (!typy.includes(OWN_TRANSFER_TYP)) return null;
  return entries.find((k) => k.id !== excludeId && !k.nieaktywny && k.typy?.includes(OWN_TRANSFER_TYP)) ?? null;
}

/** What an imported chart of accounts says about one entry, as far as the role goes; `typy` empty = not stated. */
export interface ImportedRole {
  symbol: string;
  nazwa: string;
  typy: readonly KontrahentTyp[];
  inactive: boolean;
}

/**
 * The entry that would keep the role next to another one once the whole file is
 * imported, or null when the import may go ahead. Asked before anything is
 * written: refused at the second holder, an import would stop half-way.
 */
export function ownTransferImportConflict(
  entries: readonly Kontrahent[],
  imported: readonly ImportedRole[],
): { nazwa: string; kontoKontrahenta: string } | null {
  if (!imported.some((i) => i.typy.includes(OWN_TRANSFER_TYP) && !i.inactive)) return null;
  const after = new Map(
    entries.map((k) => [k.kontoKontrahenta, { nazwa: k.nazwa, holds: !!k.typy?.includes(OWN_TRANSFER_TYP), off: !!k.nieaktywny }]),
  );
  for (const { symbol, nazwa, typy, inactive } of imported) {
    const was = after.get(symbol);
    after.set(symbol, {
      nazwa,
      holds: typy.length > 0 ? typy.includes(OWN_TRANSFER_TYP) : !!was?.holds,
      off: inactive || !!was?.off,
    });
  }
  const holders = [...after].filter(([, e]) => e.holds && !e.off);
  if (holders.length < 2) return null;
  // Better the one the file does not mention: that is where the user has to untick it.
  const [symbol, { nazwa }] = holders.find(([s]) => !imported.some((i) => i.symbol === s && i.typy.length > 0)) ?? holders[0];
  return { nazwa, kontoKontrahenta: symbol };
}

/**
 * The value for the legacy scalar column `kontrahenci.typ`: the first role it
 * can hold. Its CHECK constraint knows the three original roles only, while
 * `typy`, the column that is read, takes any.
 */
export function legacyTyp(typy: readonly KontrahentTyp[]): KontrahentTyp {
  return typy.find((t) => t !== OWN_TRANSFER_TYP) ?? 'Kontrahent';
}
