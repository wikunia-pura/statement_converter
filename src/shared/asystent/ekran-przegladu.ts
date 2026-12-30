/**
 * The review of a statement's transactions as the assistant reads it (the
 * `biezacy_ekran` tool): one line per transaction, numbered as the cards are,
 * with what the bank wrote, what the app recognised, why the row was held, and
 * the decision taken so far.
 */
import type { ReviewDecision, TransactionForReview } from '../types';

export interface PrzegladDoOpisu {
  fileName: string;
  bankName: string;
  adresName: string | null;
  transactions: TransactionForReview[];
  decisions: ReadonlyMap<number, ReviewDecision>;
  /** The hold reason as the card words it. */
  powodWstrzymania: (trn: TransactionForReview) => string | null;
}

/** Well under what main accepts (60 000), so the header and the note always fit. */
const MAX_ZNAKOW = 50_000;

const DECYZJE: Record<string, string> = {
  accept: 'zaakceptowana',
  reject: 'odrzucona (nierozpoznana)',
  clarify: 'do wyjaśnienia',
  manual: 'ustawiona ręcznie (lokal, konto albo kontrahent wybrane na karcie)',
};

const kwota = (v: number) => `${Number.isFinite(v) ? v.toFixed(2) : String(v)} PLN`;

function liniaTransakcji(trn: TransactionForReview, nr: number, d: PrzegladDoOpisu): string {
  const czesci: string[] = [
    `#${nr}`,
    trn.transactionType === 'income' ? 'wpływ' : 'wydatek',
    trn.original.date,
    kwota(trn.original.amount),
    `Kontrahent z banku: ${trn.original.counterparty || '—'}`,
    `Opis: ${trn.original.description || '—'}`,
  ];
  if (trn.transactionType === 'income') {
    const e = trn.extracted;
    const rozpoznane = [
      e.apartmentNumber ? `lokal ${e.apartmentNumber}` : 'lokal nierozpoznany',
      e.fullAddress ? `adres ${e.fullAddress}` : null,
      e.tenantName ? `wpłacający ${e.tenantName}` : null,
      `pewność ${e.confidence}%`,
      e.matchedByManualMapping ? 'z reguły lokalu' : null,
      trn.ruleHitOnly ? 'trafienie reguły lokalu to jedyny powód przeglądu (można „Akceptuj wszystkie z reguł”)' : null,
      e.statedApartments?.length ? `w przelewie podany jest inny lokal niż ${e.matchedByManualMapping ? 'w regule' : 'rozpoznany'}: ${e.statedApartments.join(', ')}` : null,
      e.needsAccount ? 'lokal z literą bez konta' : null,
      e.truncatedField ? `pole ucięte przez bank: „${e.truncatedField}”` : null,
    ].filter(Boolean);
    czesci.push(`Rozpoznano: ${rozpoznane.join(', ')}`);
  } else {
    const m = trn.matchedContractor;
    czesci.push(
      m?.contractorName
        ? `Dopasowany kontrahent: ${m.contractorName}${m.contractorAccount ? ` (konto ${m.contractorAccount})` : ''}, pewność ${m.confidence}%`
        : 'Kontrahent niedopasowany',
    );
  }
  if (trn.doublePayment) {
    czesci.push(
      `Możliwa druga zapłata tej samej faktury: poprzednia ${trn.doublePayment.date}, tytuł „${trn.doublePayment.title}”` +
        (trn.doublePayment.sameInvoice ? ' (ten sam numer albo okres w tytule)' : ' (numerów faktur nie da się porównać)'),
    );
  }
  const powod = d.powodWstrzymania(trn);
  if (powod) czesci.push(`Wstrzymana, bo: ${powod}`);
  if (trn.extracted.reasoning) czesci.push(`Uzasadnienie rozpoznania: ${trn.extracted.reasoning}`);
  const decyzja = d.decisions.get(trn.index);
  czesci.push(`Decyzja: ${decyzja ? (DECYZJE[decyzja.action] ?? decyzja.action) : 'jeszcze brak'}`);
  return czesci.join(' | ');
}

export function opisPrzegladu(d: PrzegladDoOpisu): string {
  const wplywy = d.transactions.filter((x) => x.transactionType === 'income').length;
  const bezDecyzji = d.transactions.filter((x) => !d.decisions.has(x.index)).length;
  const naglowek =
    `Wyciąg: ${d.fileName}; bank: ${d.bankName || '—'}; wspólnota: ${d.adresName || 'nierozpoznana'}. ` +
    `Transakcji do przeglądu: ${d.transactions.length} (wpływy ${wplywy}, wydatki ${d.transactions.length - wplywy}); bez decyzji: ${bezDecyzji}. ` +
    'Numery (#) jak na kartach ekranu.';
  const linie: string[] = [naglowek];
  let dlugosc = naglowek.length;
  for (let i = 0; i < d.transactions.length; i++) {
    const linia = liniaTransakcji(d.transactions[i], i + 1, d);
    if (dlugosc + linia.length + 1 > MAX_ZNAKOW) {
      linie.push(`(…i ${d.transactions.length - i} kolejnych transakcji — za dużo, żeby pokazać wszystkie.)`);
      break;
    }
    linie.push(linia);
    dlugosc += linia.length + 1;
  }
  return linie.join('\n');
}
