/**
 * Signs of a fraud the CODE can see in a mail, beside what the model thinks of
 * it. They only raise a warning ("possible fraud, check it"): the mail stays
 * where it is and nobody is stopped, so a wrong alarm costs one phone call. A
 * sender the office knows is never warned about here — see `analizujWiadomosc`.
 */
import { bezOgonkow } from '../../shared/imiona';
import { adresZNaglowka, czyKrotkaTresc, type PocztaWiadomoscSzczegoly } from '../../shared/poczta';

/** Mailboxes of private people: a company or an authority writes from its own domain. */
export const SKRZYNKI_PRYWATNE: ReadonlySet<string> = new Set(
  'gmail.com googlemail.com wp.pl o2.pl onet.pl onet.eu op.pl poczta.onet.pl vp.pl autograf.pl interia.pl interia.eu poczta.fm tlen.pl go2.pl gazeta.pl outlook.com hotmail.com live.com yahoo.com yahoo.pl icloud.com me.com proton.me protonmail.com'.split(' '),
);

export const domena = (email: string): string => email.trim().toLowerCase().split('@')[1] ?? '';

/** Big names a fraud borrows; none of them writes from a free mailbox. */
const INSTYTUCJE =
  /\b(?:pko|bank|mbank|santander|pekao|millennium|zus|urzad (?:skarbowy|miasta|gminy)|krajowa administracja skarbowa|ministerstwo|komornik|orlen|myorlen|pgnig|tauron|pge|enea|energa|e\.on|veolia|poczta polska|inpost|dhl|dpd|allegro)\b/;

const ZADANIE_ZAPLATY =
  /\b(?:oplac|zaplac|doplac|ureguluj|wezwanie do zaplaty|zalegl(?:a|e|ej|y) (?:platnosc\w*|faktur\w*|rachun\w*)|(?:nieoplacon|niezaplacon)\w*|ostateczne wezwanie)\b/;

const taSamaDomena = (a: string, b: string): boolean => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);

/** What looks wrong, a Polish sentence for the person and an English one for the model. Null = nothing. */
export function sygnalOszustwa(w: PocztaWiadomoscSzczegoly): { powod: string; hint: string } | null {
  const od = domena(w.odEmail);
  const nazwa = w.odNazwa ?? '';

  const wNazwie = domena(adresZNaglowka(nazwa));
  if (wNazwie && od && !SKRZYNKI_PRYWATNE.has(wNazwie) && !taSamaDomena(wNazwie, od)) {
    return {
      powod: `Nadawca przedstawia się adresem z domeny ${wNazwie}, a mail przyszedł z ${od}.`,
      hint: `The sender's name shows an address at ${wNazwie}, but the mail came from ${od}.`,
    };
  }
  if (SKRZYNKI_PRYWATNE.has(od) && INSTYTUCJE.test(bezOgonkow(nazwa))) {
    return {
      powod: `Nadawca przedstawia się jako firma lub urząd, a pisze z darmowej skrzynki (${od}).`,
      hint: `The sender signs as a company or an authority, but writes from a free mailbox (${od}).`,
    };
  }
  if (
    !SKRZYNKI_PRYWATNE.has(od) &&
    w.zalaczniki.length === 0 &&
    czyKrotkaTresc(w.trescTekst ?? '') &&
    ZADANIE_ZAPLATY.test(bezOgonkow(`${w.temat}\n${w.trescTekst ?? ''}`))
  ) {
    return {
      powod: 'Nieznany nadawca żąda zapłaty, ale nie podaje, za co: mail nie ma treści ani załącznika.',
      hint: 'An unknown sender demands a payment without saying what for: no text and no attachment.',
    };
  }
  return null;
}
