/**
 * A statement in acceptance, driven from a conversation instead of the review
 * screen. The same rules as TransactionReviewScreen.tsx, and stricter where a
 * conversation is weaker than a screen:
 *
 *  - a row can be decided only after it was shown (`pokazane`), so nothing held
 *    for a person's eye is booked by its number alone;
 *  - a decision the app would question (another apartment than a proven rule says,
 *    an unusual account, a possible double payment, a held row) is refused once
 *    with the reason, and goes through only when it is repeated knowingly;
 *  - the file is written only against the code of a summary of exactly these
 *    decisions — one changed afterwards needs a new summary.
 *
 * The converter ignores a decision it cannot apply (an unknown id, a lettered
 * number without an account) and books the row the old way, so everything is
 * checked here, before it is handed over. No Electron, no database: pure.
 */
import crypto from 'crypto';
import {
  CLARIFICATION_ACCOUNT,
  DEFAULT_ACCOUNT_CONFIG,
  type ApartmentMapping,
  type ConversionReviewData,
  type Kontrahent,
  type KontrahentTyp,
  type ReviewDecision,
  type ReviewHoldReason,
  type TransactionForReview,
} from '../../shared/types';
import {
  composeApartmentAccount,
  isAccountSymbol,
  isLetteredApartment,
  resolveApartmentAccount,
} from '../../shared/apartment-account';
import {
  isRuleCertain,
  mappingPhrases,
  mappingTargets,
  ruleTrustStats,
  shouldAskBeforeDeviating,
} from '../../shared/apartment-mapping';
import { accountWidthDoubt, knownAccountWidths } from '../../shared/rule-quality';
import { answerAgreesWithRule } from '../../shared/rule-trust';
import { acceptDecision, isAcceptance, savedRuleDecision } from '../../shared/review-decision';
import { changedRuleIds, lostItsAccount, rowUnderFreshRules, rowWithFreshContractor } from '../../shared/review-return';
import { OWN_TRANSFER_TYP } from '../../shared/own-transfer';
import { apartmentKey } from '../../shared/payer-history';
import { checkCutInPdf, type PdfCutCheck } from '../../shared/pdf-cut-check';
import { searchTransactionInPdf } from '../../shared/pdf-search';

/** A refusal with a reason: the tool's answer, marked as an error. */
export class Odmowa extends Error {}

export interface Recenzja {
  /** The converter's id of the pending conversion. */
  id: string;
  dane: ConversionReviewData;
  wiersze: TransactionForReview[];
  /** What certain rules booked on their own; any of them can be taken back to acceptance. */
  automatyczne: TransactionForReview[];
  decyzje: Map<number, ReviewDecision>;
  /** Rows whose content was shown in the conversation. */
  pokazane: Set<number>;
  pokazanoNieodczytane: boolean;
  /** Warnings given once; the same one passes when the call says so. */
  ostrzezone: Set<string>;
  /** The community's rules as of the last look, to notice one edited meanwhile. */
  reguly: ApartmentMapping[];
  zaczeta: number;
}

export function nowaRecenzja(dane: ConversionReviewData, reguly: ApartmentMapping[], teraz = Date.now()): Recenzja {
  return {
    id: dane.tempConversionId,
    dane,
    wiersze: [...dane.transactions],
    automatyczne: [...(dane.autoRuleRows ?? [])],
    decyzje: new Map(),
    pokazane: new Set(),
    pokazanoNieodczytane: false,
    ostrzezone: new Set(),
    reguly,
    zaczeta: teraz,
  };
}

/** Rows are numbered from 1 for people; the converter's index is one less. */
export const nrWiersza = (trn: Pick<TransactionForReview, 'index'>) => trn.index + 1;

export const kwota = (n: number) =>
  `${n.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`;

const prefiks = (r: Recenzja) => r.dane.apartmentPrefix || DEFAULT_ACCOUNT_CONFIG.apartmentPrefix;

export const maTyp = (k: Kontrahent, typ: KontrahentTyp) => (k.typy?.length ? k.typy : ['Kontrahent']).includes(typ);

const POWODY: Record<ReviewHoldReason, string> = {
  reversal: 'storno — bank cofnął wcześniejsze księgowanie; sprawdź, czego dotyczy',
  'batch-booking': 'księgowanie zbiorcze — jedna kwota obejmuje płatności kilku kontrahentów',
  'invalid-account': 'konto dopasowanego wpisu „Pozostałe przychody” nie jest poprawnym symbolem — do poprawy w Kontrahentach',
  'ai-answer-missing': 'AI nie zwróciło odpowiedzi dla tej transakcji',
  'glued-name': 'nazwa kontrahenta sklejona z sąsiednim tekstem — potwierdź kontrahenta',
  'short-name': 'kontrahent rozpoznany tylko po dwuznakowej nazwie — potwierdź kontrahenta',
  'foreign-address': 'numer lokalu pochodzi z adresu przy innej ulicy (zwykle domowego adresu wpłacającego)',
  'other-apartment': 'w tytule jest inny lokal niż rozpoznany — sprawdź, za który to wpłata',
  'split-number': 'za numerem lokalu stoją jeszcze luźne cyfry — bank mógł rozciąć numer',
  'virtual-account-debit': 'obciążenie rachunku wirtualnego — np. zwrócona wpłata',
  'truncated-field': 'bank uciął pole zaraz za numerem lokalu — numer może być dłuższy',
  'title-account': 'w tytule jest konto innego kontrahenta niż dopasowany',
  'ai-guess': 'kontrahenta wskazało AI — to propozycja, do sprawdzenia',
};

export function uciecie(r: Recenzja, trn: TransactionForReview): PdfCutCheck | null {
  const { truncatedField, apartmentNumber } = trn.extracted;
  if (!truncatedField || !apartmentNumber || !r.dane.pdfLines?.length) return null;
  return checkCutInPdf(r.dane.pdfLines, {
    amount: trn.original.amount,
    cutField: truncatedField,
    apartment: apartmentNumber,
    counterparty: trn.original.counterparty,
  });
}

/** Everything about the row a person would want to know before booking it as proposed. */
export function watpliwosci(r: Recenzja, trn: TransactionForReview): string[] {
  const out: string[] = [];
  if (trn.extracted.holdReason) out.push(POWODY[trn.extracted.holdReason]);
  if (trn.extracted.statedApartments?.length) {
    out.push(`przelew podaje wprost lokal ${trn.extracted.statedApartments.join(', ')}`);
  }
  if (trn.doublePayment) {
    const d = trn.doublePayment;
    out.push(
      `możliwa podwójna płatność${d.sameInvoice ? ' (ten sam numer faktury)' : ''}: ${d.date}, ${d.payee}, „${d.title}”`,
    );
  }
  const c = uciecie(r, trn);
  if (c?.kind === 'longer') {
    out.push(`wyciąg ma lokal ${trn.extracted.apartmentNumber}, PDF ma ${c.apartment} („${c.pdfText}”) — trzeba wybrać lokal`);
  } else if (c?.kind === 'same') {
    out.push(`PDF pokazuje ten sam numer („${c.pdfText}”)`);
  } else if (trn.extracted.truncatedField && !c) {
    out.push('nie ma PDF, żeby sprawdzić ucięty numer');
  }
  return out;
}

function regulaWiersza(r: Recenzja, trn: TransactionForReview): ApartmentMapping | null {
  const ref = trn.extracted.matchedRule;
  if (!ref || ref.adresId !== r.dane.adresId) return null;
  return r.reguly.find((m) => m.id === ref.ruleId) ?? null;
}

const celTekst = (t: { apartmentNumber: string; kontoLokalu?: string }) =>
  `lokal ${t.apartmentNumber}${t.kontoLokalu ? ` (konto ${t.kontoLokalu})` : ''}`;

/** Where the row goes as proposed; null when there is nothing to accept. */
export function propozycja(r: Recenzja, trn: TransactionForReview): { konto: string; opis: string } | null {
  if (trn.transactionType === 'expense') {
    const k = trn.matchedContractor;
    return k?.contractorName && k.contractorAccount
      ? { konto: k.contractorAccount, opis: `${k.contractorName} → ${k.contractorAccount}` }
      : null;
  }
  const { apartmentNumber, accountOverride, needsAccount } = trn.extracted;
  if (!apartmentNumber || needsAccount) return null;
  const konto = resolveApartmentAccount(apartmentNumber, accountOverride, prefiks(r));
  if (!konto) return null;
  // An income matched to "Pozostałe przychody" carries the entry's account where an apartment stands.
  return { konto, opis: isAccountSymbol(apartmentNumber) ? `konto ${konto}` : `lokal ${apartmentNumber} → ${konto}` };
}

/** Where a decision sends the row, as the summary and the confirmation code see it. */
export function cel(r: Recenzja, trn: TransactionForReview, d: ReviewDecision, kontrahenci: Kontrahent[]): string {
  if (d.action === 'reject') return 'NIEROZPOZNANE (bez konta)';
  if (d.action === 'clarify') return `do wyjaśnienia → ${CLARIFICATION_ACCOUNT}`;
  if (d.action === 'accept') return propozycja(r, trn)?.opis ?? 'BRAK KONTA';
  const id = d.manualContractorId ?? d.manualRemainingCostId ?? d.manualRemainingIncomeId;
  if (id !== undefined) {
    const k = kontrahenci.find((x) => x.id === id);
    return k ? `${k.nazwa} → ${k.kontoKontrahenta}` : 'BRAK KONTA (kontrahenta już nie ma)';
  }
  const konto = resolveApartmentAccount(d.manualApartmentNumber, d.manualApartmentAccount, prefiks(r));
  return `${d.manualApartmentNumber ? `lokal ${d.manualApartmentNumber} → ` : 'konto lokalu '}${konto ?? 'BRAK KONTA'}`;
}

export type RodzajDecyzji = 'akceptuj' | 'lokal' | 'konto_lokalu' | 'kontrahent' | 'nierozpoznane' | 'do_wyjasnienia';

export interface WejscieDecyzji {
  nr: number;
  decyzja: RodzajDecyzji;
  lokal?: string;
  konto_lokalu?: string;
  kontrahent_id?: number;
}

export function wiersz(r: Recenzja, nr: number): TransactionForReview {
  const trn = r.wiersze.find((t) => nrWiersza(t) === nr);
  if (trn) return trn;
  if (r.automatyczne.some((t) => nrWiersza(t) === nr)) {
    throw new Odmowa(`Wiersz ${nr} zaksięgowała pewna reguła. Żeby go zmienić, najpierw cofnij go do akceptacji (przeglad_cofnij_automatyczny).`);
  }
  throw new Odmowa(`W tej akceptacji nie ma wiersza ${nr}.`);
}

/** Turns one answer into the converter's decision, or refuses with the reason. */
function naDecyzje(r: Recenzja, trn: TransactionForReview, w: WejscieDecyzji, kontrahenci: Kontrahent[]): ReviewDecision {
  const nr = nrWiersza(trn);
  const index = trn.index;
  const wplata = trn.transactionType === 'income';
  const zbedne = (
    [
      ['lokal', w.lokal],
      ['konto_lokalu', w.konto_lokalu],
      ['kontrahent', w.kontrahent_id],
    ] as const
  ).filter(([rodzaj, v]) => v !== undefined && rodzaj !== w.decyzja);
  if (zbedne.length) {
    throw new Odmowa(`Wiersz ${nr}: decyzja „${w.decyzja}” nie przyjmuje pola „${zbedne[0][0]}” — podaj tylko to, co ma decydować.`);
  }

  switch (w.decyzja) {
    case 'nierozpoznane':
      return { index, action: 'reject' };
    case 'do_wyjasnienia':
      return { index, action: 'clarify' };
    case 'akceptuj': {
      if (!propozycja(r, trn)) {
        throw new Odmowa(
          trn.extracted.needsAccount
            ? `Wiersz ${nr}: lokal ${trn.extracted.apartmentNumber} ma literę i wymaga pełnego konta — użyj decyzji „konto_lokalu”.`
            : `Wiersz ${nr}: nie ma czego akceptować, aplikacja niczego nie rozpoznała. Zapytaj użytkownika, gdzie to zaksięgować.`,
        );
      }
      const c = uciecie(r, trn);
      if (c?.kind === 'longer') {
        throw new Odmowa(
          `Wiersz ${nr}: wyciąg ma lokal ${trn.extracted.apartmentNumber}, a PDF ${c.apartment}. Zapytaj użytkownika, który jest właściwy, i podaj go decyzją „lokal”.`,
        );
      }
      return acceptDecision(trn);
    }
    case 'lokal': {
      const lokal = (w.lokal ?? '').trim();
      if (!wplata) throw new Odmowa(`Wiersz ${nr} to wydatek — księguje się go na kontrahenta, nie na lokal.`);
      const cele = regulaWiersza(r, trn);
      const zReguly = cele ? mappingTargets(cele).find((t) => apartmentKey(t.apartmentNumber) === apartmentKey(lokal)) : undefined;
      if (zReguly?.kontoLokalu) {
        return { index, action: 'manual', manualApartmentNumber: zReguly.apartmentNumber, manualApartmentAccount: zReguly.kontoLokalu };
      }
      if (isLetteredApartment(lokal)) {
        throw new Odmowa(`Wiersz ${nr}: lokal ${lokal} ma literę, więc aplikacja nie zna jego konta — podaj pełne konto decyzją „konto_lokalu”.`);
      }
      if (!/^\d{1,6}$/.test(lokal) || !resolveApartmentAccount(lokal, null, prefiks(r))) {
        throw new Odmowa(`Wiersz ${nr}: „${lokal}” nie jest numerem lokalu.`);
      }
      return { index, action: 'manual', manualApartmentNumber: lokal };
    }
    case 'konto_lokalu': {
      if (!wplata) throw new Odmowa(`Wiersz ${nr} to wydatek — księguje się go na kontrahenta, nie na konto lokalu.`);
      const podane = (w.konto_lokalu ?? '').trim();
      const p = prefiks(r);
      // "205-000017" on a 204 statement would otherwise be glued into "204-205-000017".
      if (podane.includes('-') && !podane.startsWith(`${p}-`)) {
        throw new Odmowa(`Wiersz ${nr}: konta lokali na tym wyciągu zaczynają się od „${p}-”, a podano „${podane}”.`);
      }
      const konto = composeApartmentAccount(p, podane);
      if (!konto) throw new Odmowa(`Wiersz ${nr}: „${podane}” nie jest poprawnym kontem lokalu.`);
      return { index, action: 'manual', manualApartmentAccount: konto };
    }
    case 'kontrahent': {
      const k = kontrahenci.find((x) => x.id === w.kontrahent_id);
      if (!k) throw new Odmowa(`Wiersz ${nr}: nie ma aktywnego kontrahenta o id ${String(w.kontrahent_id)}. Znajdź go narzędziem kontrahenci_lista.`);
      if (!isAccountSymbol(k.kontoKontrahenta)) {
        throw new Odmowa(`Wiersz ${nr}: konto kontrahenta „${k.nazwa}” („${k.kontoKontrahenta}”) nie jest poprawnym symbolem — najpierw trzeba je poprawić.`);
      }
      const wlasny = maTyp(k, OWN_TRANSFER_TYP);
      if (wplata) {
        if (!maTyp(k, 'Pozostałe przychody') && !wlasny) {
          throw new Odmowa(`Wiersz ${nr} to wpłata, a „${k.nazwa}” nie ma typu „Pozostałe przychody”. Typ decyduje o kierunku księgowania.`);
        }
        return { index, action: 'manual', manualRemainingIncomeId: k.id };
      }
      if (maTyp(k, 'Kontrahent')) return { index, action: 'manual', manualContractorId: k.id };
      if (maTyp(k, 'Pozostałe koszty') || wlasny) return { index, action: 'manual', manualRemainingCostId: k.id };
      throw new Odmowa(`Wiersz ${nr} to wydatek, a „${k.nazwa}” nie ma typu „Kontrahent” ani „Pozostałe koszty”. Typ decyduje o kierunku księgowania.`);
    }
  }
}

/** What the app itself would ask about before taking this decision. */
function ostrzezeniaDecyzji(r: Recenzja, trn: TransactionForReview, d: ReviewDecision): string[] {
  const out: string[] = [];
  if (d.action === 'reject' || d.action === 'clarify') {
    const regula = regulaWiersza(r, trn);
    return regula && odbiegaOdReguly(trn, d, regula) ? [opisOdstepstwa(regula)] : [];
  }
  if (isAcceptance(trn, d)) return watpliwosci(r, trn);
  if (trn.doublePayment) out.push(...watpliwosci({ ...r, dane: { ...r.dane, pdfLines: undefined } }, { ...trn, extracted: { ...trn.extracted, holdReason: null, statedApartments: undefined, truncatedField: null } }));
  // Storno and the like are about the row, not about its reading: they stand whatever is picked.
  const powod = trn.extracted.holdReason;
  if (powod === 'reversal' || powod === 'batch-booking' || powod === 'virtual-account-debit') out.push(POWODY[powod]);
  if (d.manualApartmentAccount && !d.manualApartmentNumber) {
    const szer = accountWidthDoubt(d.manualApartmentAccount, knownAccountWidths(r.reguly));
    if (szer) {
      out.push(`konto ${d.manualApartmentAccount} ma po myślniku ${szer.width} znaków, a w tej wspólnocie bywa ${szer.expected.join(' lub ')}`);
    }
  }
  const regula = regulaWiersza(r, trn);
  if (regula && odbiegaOdReguly(trn, d, regula)) out.push(opisOdstepstwa(regula));
  else if (regula && pozaRegula(trn, d, regula)) {
    out.push(`reguła „${mappingPhrases(regula)[0] ?? ''}” zna ${mappingTargets(regula).map(celTekst).join(' albo ')}, a wskazany jest inny lokal`);
  }
  return out;
}

/**
 * An apartment none of the rule's targets has. The screen offers those as buttons,
 * so a slip is unlikely there; a number said in a conversation is asked about once,
 * however new the rule is — unless the transfer itself names it.
 */
function pozaRegula(trn: TransactionForReview, d: ReviewDecision, regula: ApartmentMapping): boolean {
  const wpisany = d.action === 'manual' ? d.manualApartmentNumber?.trim() : '';
  if (!wpisany) return false;
  const klucz = apartmentKey(wpisany);
  return ![...mappingTargets(regula).map((t) => t.apartmentNumber), ...(trn.extracted.statedApartments ?? [])].some((n) => apartmentKey(n) === klucz);
}

function odbiegaOdReguly(trn: TransactionForReview, d: ReviewDecision, regula: ApartmentMapping): boolean {
  const podane = trn.extracted.statedApartments ?? [];
  if (trn.ruleHitOnly !== true && !podane.length) return false;
  const wpisany = d.action === 'manual' ? d.manualApartmentNumber?.trim() : '';
  if (wpisany && podane.some((n) => apartmentKey(n) === apartmentKey(wpisany))) return false;
  return shouldAskBeforeDeviating(regula) && !answerAgreesWithRule(d, regula);
}

function opisOdstepstwa(regula: ApartmentMapping): string {
  const historia = isRuleCertain(regula) ? 'reguła oznaczona jako pewna' : `potwierdzona w ${ruleTrustStats(regula).confirmed} miesiącach`;
  return `reguła „${mappingPhrases(regula)[0] ?? ''}” prowadzi na ${mappingTargets(regula).map(celTekst).join(' albo ')} (${historia}), a ta decyzja mówi co innego`;
}

/**
 * Takes a batch of answers: all of them or none, so a refusal in the middle never
 * leaves half of an order carried out.
 */
export function zdecyduj(
  r: Recenzja,
  wejscia: WejscieDecyzji[],
  kontrahenci: Kontrahent[],
  mimoOstrzezen: boolean,
): { nr: number; cel: string }[] {
  const powtorzone = wejscia.map((w) => w.nr).filter((nr, i, a) => a.indexOf(nr) !== i);
  if (powtorzone.length) throw new Odmowa(`Wiersz ${powtorzone[0]} jest na liście dwa razy.`);

  const nowe = wejscia.map((w) => {
    const trn = wiersz(r, w.nr);
    if (!r.pokazane.has(trn.index)) {
      throw new Odmowa(`Wiersz ${w.nr} nie był jeszcze pokazany. Najpierw odczytaj go (przeglad_wiersze) i przedstaw użytkownikowi.`);
    }
    const d = naDecyzje(r, trn, w, kontrahenci);
    return { trn, d, uwagi: ostrzezeniaDecyzji(r, trn, d) };
  });

  const doPotwierdzenia = nowe
    .filter((n) => n.uwagi.length)
    .map((n) => ({ ...n, klucz: `${JSON.stringify(n.d)}|${n.uwagi.join('|')}` }));
  if (!mimoOstrzezen || doPotwierdzenia.some((n) => !r.ostrzezone.has(n.klucz))) {
    if (doPotwierdzenia.length) {
      for (const n of doPotwierdzenia) r.ostrzezone.add(n.klucz);
      throw new Odmowa(
        [
          'WSTRZYMANE — nic nie zapisano. Przedstaw to użytkownikowi:',
          ...doPotwierdzenia.map((n) => `- wiersz ${nrWiersza(n.trn)} (${cel(r, n.trn, n.d, kontrahenci)}): ${n.uwagi.join('; ')}`),
          'Jeśli użytkownik mimo to chce tak zaksięgować, powtórz to samo wywołanie z mimo_ostrzezen: true.',
        ].join('\n'),
      );
    }
  }
  for (const n of nowe) r.decyzje.set(n.trn.index, n.d);
  return nowe.map((n) => ({ nr: nrWiersza(n.trn), cel: cel(r, n.trn, n.d, kontrahenci) }));
}

/** "Akceptuj wszystkie z reguł": only undecided rows with nothing but their rule to confirm. */
export function akceptujZRegul(r: Recenzja): number[] {
  const wybrane = r.wiersze.filter((t) => t.ruleHitOnly === true && !r.decyzje.has(t.index) && propozycja(r, t));
  const niepokazane = wybrane.filter((t) => !r.pokazane.has(t.index));
  if (niepokazane.length) {
    throw new Odmowa(
      `Najpierw pokaż użytkownikowi te wiersze (przeglad_wiersze, filtr „z_regul”): ${niepokazane.map(nrWiersza).join(', ')}.`,
    );
  }
  for (const t of wybrane) r.decyzje.set(t.index, acceptDecision(t));
  return wybrane.map(nrWiersza);
}

export function cofnijAutomatyczny(r: Recenzja, nr: number): void {
  const trn = r.automatyczne.find((t) => nrWiersza(t) === nr);
  if (!trn) throw new Odmowa(`Wśród zaksięgowanych automatycznie nie ma wiersza ${nr}.`);
  r.automatyczne = r.automatyczne.filter((t) => t !== trn);
  r.wiersze = [...r.wiersze, trn].sort((a, b) => a.index - b.index);
}

// ---------------------------------------------------------------------------
// The dictionaries changed meanwhile
// ---------------------------------------------------------------------------

/** Rows whose contractor changed or is gone, as REFRESH_REVIEW_CONTRACTORS returned them. */
export function przyjmijKontrahentow(r: Recenzja, zmienione: TransactionForReview[], kontrahenci: Kontrahent[]): number[] {
  const poIndeksie = new Map(zmienione.map((t) => [t.index, t] as const));
  const wrocily = zmienione.filter((t) => lostItsAccount(t) && !r.wiersze.some((x) => x.index === t.index));
  r.wiersze = [
    ...r.wiersze.map((t) => {
      const teraz = poIndeksie.get(t.index);
      return teraz ? rowWithFreshContractor(t, teraz) : t;
    }),
    ...wrocily,
  ].sort((a, b) => a.index - b.index);
  const odNowa = new Set(wrocily.map((t) => t.index));
  // An accepted row stands for what was shown: another account or name is another answer.
  for (const t of zmienione) if (r.decyzje.get(t.index)?.action === 'accept') odNowa.add(t.index);
  const aktywni = new Set(kontrahenci.map((k) => k.id));
  for (const [index, d] of r.decyzje) {
    const id = d.manualContractorId ?? d.manualRemainingCostId ?? d.manualRemainingIncomeId;
    if (id !== undefined && !aktywni.has(id)) odNowa.add(index);
  }
  return zdejmij(r, odNowa);
}

/** The community's rules as they are now; what a changed one had answered is asked again. */
export function przyjmijReguly(r: Recenzja, swieze: ApartmentMapping[]): number[] {
  const adresId = r.dane.adresId;
  const zmienione = changedRuleIds(r.reguly, swieze);
  r.reguly = swieze;
  if (adresId == null || zmienione.size === 0) return [];
  const zeZmienionej = (t: TransactionForReview) => {
    const ref = t.extracted.matchedRule;
    return !!ref && ref.adresId === adresId && zmienione.has(ref.ruleId);
  };
  const wrocily = r.automatyczne.filter(zeZmienionej);
  const odNowa = new Set([
    ...r.wiersze.filter((t) => zeZmienionej(t) && (!r.decyzje.has(t.index) || isAcceptance(t, r.decyzje.get(t.index)))),
    ...wrocily,
  ].map((t) => t.index));
  r.automatyczne = r.automatyczne.filter((t) => !zeZmienionej(t));
  r.wiersze = [...r.wiersze, ...wrocily]
    .map((t) => (zeZmienionej(t) ? rowUnderFreshRules(t, adresId, swieze) : t))
    .sort((a, b) => a.index - b.index);
  return zdejmij(r, odNowa);
}

/** Rows returned by "Dopasuj wydatki ponownie (AI)". */
export function przyjmijDopasowania(r: Recenzja, zmienione: TransactionForReview[]): number[] {
  const poIndeksie = new Map(zmienione.map((t) => [t.index, t] as const));
  r.wiersze = r.wiersze.map((t) => {
    const teraz = poIndeksie.get(t.index);
    return teraz ? { ...t, extracted: teraz.extracted, matchedContractor: teraz.matchedContractor, titleContractorId: teraz.titleContractorId } : t;
  });
  return zdejmij(r, new Set(poIndeksie.keys()));
}

/** Doubts about the reading of the number, which a rule saved on the row replaces. */
const WATPLIWOSCI_ODCZYTU: ReadonlySet<string> = new Set<ReviewHoldReason>(['truncated-field', 'other-apartment', 'split-number']);

/**
 * A rule saved on a row: the row counts as matched by it, the way the next
 * conversion will see it. One apartment is an answer; several leave the choice open.
 */
export function przyjmijZapisanaRegule(r: Recenzja, trn: TransactionForReview, regula: ApartmentMapping, reguly: ApartmentMapping[]): void {
  const cele = mappingTargets(regula);
  const jeden = cele.length === 1 ? cele[0] : null;
  const nowy: TransactionForReview = {
    ...trn,
    extracted: {
      ...trn.extracted,
      matchedByManualMapping: true,
      matchedRule: { adresId: r.dane.adresId as number, ruleId: regula.id },
      confidence: 95,
      apartmentNumber: jeden?.apartmentNumber ?? null,
      accountOverride: jeden?.kontoLokalu ?? null,
      needsAccount: false,
      recognizedApartment: regula.recognizedApartment ?? null,
      truncatedField: null,
      statedApartments: undefined,
      holdReason: WATPLIWOSCI_ODCZYTU.has(trn.extracted.holdReason ?? '') ? null : trn.extracted.holdReason,
    },
    ruleHitOnly: false,
    ruleSavedInReview: true,
  };
  r.wiersze = r.wiersze.map((t) => (t.index === trn.index ? nowy : t));
  r.reguly = reguly;
  // The converter still holds the row as it was read, so the answer is spelled out.
  if (jeden) r.decyzje.set(trn.index, savedRuleDecision(trn.index, jeden));
  else r.decyzje.delete(trn.index);
}

/** Takes the answers back and asks for the rows to be shown again. */
function zdejmij(r: Recenzja, indeksy: ReadonlySet<number>): number[] {
  for (const i of indeksy) {
    r.decyzje.delete(i);
    r.pokazane.delete(i);
  }
  return [...indeksy].map((i) => i + 1).sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// What the conversation sees
// ---------------------------------------------------------------------------

export type FiltrWierszy = 'niezdecydowane' | 'watpliwe' | 'z_regul' | 'wplaty' | 'wydatki' | 'nierozpoznane' | 'automatyczne' | 'wszystkie';

export function przefiltruj(r: Recenzja, filtr: FiltrWierszy): TransactionForReview[] {
  switch (filtr) {
    case 'niezdecydowane':
      return r.wiersze.filter((t) => !r.decyzje.has(t.index));
    case 'watpliwe':
      return r.wiersze.filter((t) => watpliwosci(r, t).length > 0);
    case 'z_regul':
      return r.wiersze.filter((t) => t.ruleHitOnly === true);
    case 'wplaty':
      return r.wiersze.filter((t) => t.transactionType === 'income');
    case 'wydatki':
      return r.wiersze.filter((t) => t.transactionType === 'expense');
    case 'nierozpoznane':
      return r.wiersze.filter((t) => !propozycja(r, t));
    case 'automatyczne':
      return r.automatyczne;
    case 'wszystkie':
      return r.wiersze;
  }
}

/** Banks write the day as 261030 or 20261030; a conversation needs it readable. */
function dzien(data: string): string {
  const m = /^(\d{2}|\d{4})(\d{2})(\d{2})$/.exec(data.trim());
  return m ? `${m[1].length === 2 ? `20${m[1]}` : m[1]}-${m[2]}-${m[3]}` : data;
}

export function opisWiersza(r: Recenzja, trn: TransactionForReview, kontrahenci: Kontrahent[], zPdf: boolean): string {
  const { original: o, extracted: e } = trn;
  const prop = propozycja(r, trn);
  const linie = [
    `#${nrWiersza(trn)} ${trn.transactionType === 'income' ? 'WPŁATA' : 'WYDATEK'} | ${dzien(o.date)} | ${kwota(o.amount)} | ${o.counterparty || '(bez nazwy)'}`,
    `  tytuł: ${o.description || '(pusty)'}`,
    prop
      ? `  propozycja: ${prop.opis} (pewność ${Math.round(trn.transactionType === 'expense' ? trn.matchedContractor?.confidence ?? 0 : e.confidence)}%)`
      : e.needsAccount
        ? `  propozycja: lokal ${e.apartmentNumber}, ale z literą — potrzebne pełne konto lokalu`
        : '  propozycja: brak',
  ];
  const regula = regulaWiersza(r, trn);
  if (regula) {
    linie.push(
      `  reguła: „${mappingPhrases(regula).join('” / „')}” → ${mappingTargets(regula).map(celTekst).join(' albo ')}${isRuleCertain(regula) ? ' (pewna)' : ''}`,
    );
  }
  if (e.reasoning) linie.push(`  uzasadnienie: ${e.reasoning}`);
  if (trn.titleContractorId) {
    const k = kontrahenci.find((x) => x.id === trn.titleContractorId);
    if (k) linie.push(`  konto w tytule należy do: ${k.nazwa} (id ${k.id}, ${k.kontoKontrahenta})`);
  }
  for (const w of watpliwosci(r, trn)) linie.push(`  UWAGA: ${w}`);
  const d = r.decyzje.get(trn.index);
  if (d) linie.push(`  decyzja: ${cel(r, trn, d, kontrahenci)}`);
  if (zPdf && r.dane.pdfLines?.length) {
    const m = searchTransactionInPdf(r.dane.pdfLines, o, 3);
    linie.push(m ? `  PDF: ${m.matchedText.split('\n').map((l) => l.trim()).filter(Boolean).join(' ⏎ ')}` : '  PDF: nie znaleziono tej transakcji');
  }
  return linie.join('\n');
}

export function opisNieodczytanych(r: Recenzja): string {
  const linie = r.dane.droppedLines ?? [];
  if (!linie.length) return '';
  const powod = { amount: 'kwota', structure: 'układ linii', direction: 'kierunek', date: 'data', error: 'błąd odczytu' } as const;
  return [
    `NIEODCZYTANE LINIE WYCIĄGU (${linie.length}) — nie wejdą do pliku księgowego, trzeba je zaksięgować ręcznie:`,
    ...linie.map((l) => `- ${l.line ? `linia ${l.line}, ` : ''}${powod[l.reason]}: ${l.excerpt}`),
  ].join('\n');
}

/** The code of exactly these decisions, going exactly where the summary says. */
export function kodDecyzji(r: Recenzja, kontrahenci: Kontrahent[]): string {
  const stan = [
    r.id,
    ...r.wiersze.map((t) => {
      const d = r.decyzje.get(t.index);
      return `${t.index}:${d ? `${JSON.stringify(d)}>${cel(r, t, d, kontrahenci)}` : '-'}`;
    }),
    `auto:${r.automatyczne.map((t) => t.index).join(',')}`,
  ];
  return crypto.createHash('sha256').update(stan.join('\n')).digest('hex').slice(0, 8);
}

export const niezdecydowane = (r: Recenzja) => r.wiersze.filter((t) => !r.decyzje.has(t.index));

export function podsumowanie(r: Recenzja, kontrahenci: Kontrahent[]): string {
  const brak = niezdecydowane(r);
  const lista = (typ: TransactionForReview['transactionType']) =>
    r.wiersze.filter((t) => t.transactionType === typ && r.decyzje.has(t.index)).map((t) => {
      const decyzja = r.decyzje.get(t.index)!;
      const uwagi = ostrzezeniaDecyzji(r, t, decyzja);
      return `- #${nrWiersza(t)} ${dzien(t.original.date)} ${kwota(t.original.amount)} ${t.original.counterparty}: ${cel(r, t, decyzja, kontrahenci)}${uwagi.length ? ` [UWAGA: ${uwagi.join('; ')}]` : ''}`;
    });
  const wplaty = lista('income');
  const wydatki = lista('expense');
  return [
    `${r.dane.adresName ?? 'Bez wspólnoty'} — ${r.dane.fileName} (${r.dane.bankName})`,
    `Zdecydowane: ${r.decyzje.size} z ${r.wiersze.length}; zaksięgowane automatycznie przez pewne reguły: ${r.automatyczne.length}.`,
    'Transakcje, których aplikacja była pewna, nie są tu wymienione — są w podglądzie pliku.',
    wplaty.length ? `WPŁATY:\n${wplaty.join('\n')}` : null,
    wydatki.length ? `WYDATKI:\n${wydatki.join('\n')}` : null,
    opisNieodczytanych(r) || null,
    brak.length
      ? `BEZ DECYZJI (${brak.length}): ${brak.map(nrWiersza).join(', ')} — bez nich plik nie powstanie.`
      : `KOD POTWIERDZENIA: ${kodDecyzji(r, kontrahenci)}\nPokaż podsumowanie użytkownikowi. Dopiero gdy każe utworzyć plik, wywołaj przeglad_zakoncz z tym kodem.`,
  ].filter(Boolean).join('\n\n');
}
