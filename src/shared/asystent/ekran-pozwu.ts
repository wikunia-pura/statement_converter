/**
 * An open court-claim entry (Pozwy sądowe) as the assistant reads it (the
 * `biezacy_ekran` tool): where the case stands, the figures the screen shows
 * and — above all — what still blocks the document ("why can't I download it?").
 * The debtor's PESEL and address never enter it; the `pozwy` tool reads the list.
 */

export interface PozewDoOpisu {
  wspolnota: string;
  lokal: string;
  dluznik: string;
  status: string;
  /** EPU / nakazowe / upominawcze, or '' while undecided. */
  tryb: string;
  wezwanieData: string;
  plikow: number;
  dzienPlatnosci: number;
  odsetkiNaDzien: string;
  /** Null while there is no result (no rate table, nothing calculated). */
  wynik: {
    /** Preformatted "1 234,56". */
    naleznoscGlowna: string;
    odsetki: string;
    razem: string;
    odKiedy: string | null;
    doKiedy: string | null;
    /** The month the user chose to count the debt from (month label), null = all unpaid months. */
    odMiesiaca?: string | null;
    /** Unpaid principal before `odMiesiaca`, left out of the claim; preformatted. */
    pominieto?: string | null;
    nadplata: string | null;
    gotowy: boolean;
    blokujace: string[];
    ostrzezenia: string[];
  } | null;
  /** Edits not saved yet. */
  niezapisane: boolean;
  /** The saved result differs from the current inputs (new NBP rates, typically). */
  nieaktualne: boolean;
  /** An unsaved new entry. */
  nowy: boolean;
}

export function opisPozwu(d: PozewDoOpisu): string {
  const linie: (string | null)[] = [
    `Otwarty ekran pozwu sądowego: ${d.nowy ? 'NOWY wpis (jeszcze niezapisany)' : 'zapisany wpis'}. Wspólnota: ${d.wspolnota || 'nie wybrana'}, lokal ${d.lokal || '?'}, dłużnik: ${d.dluznik || 'bez nazwiska'}.`,
    `Status sprawy: ${d.status}${d.tryb ? `, tryb: ${d.tryb}` : ', tryb jeszcze nie wybrany'}${d.wezwanieData ? `, wezwanie do zapłaty: ${d.wezwanieData}` : ', brak daty wezwania do zapłaty'}.`,
    `Wczytane pliki konta lokalu: ${d.plikow}. Termin płatności czynszu: do ${d.dzienPlatnosci}. dnia miesiąca. Odsetki liczone do: ${d.odsetkiNaDzien || 'brak daty'}.`,
    d.niezapisane ? 'UWAGA: są niezapisane zmiany — dokument można pobrać dopiero po zapisie.' : null,
    d.nieaktualne ? 'UWAGA: zapisane wyliczenie różni się od bieżących danych (np. nowe stawki NBP) — trzeba je zapisać ponownie przed pobraniem dokumentu.' : null,
  ];
  if (!d.wynik) {
    linie.push('Wyliczenie: brak (brak tabeli stawek NBP albo nie wczytano plików).');
  } else {
    const w = d.wynik;
    linie.push(
      `Wyliczenie: należność główna ${w.naleznoscGlowna} zł, odsetki ${w.odsetki} zł, razem ${w.razem} zł${w.odKiedy ? `; zaległość od ${w.odKiedy}` : ''}${w.doKiedy ? ` do ${w.doKiedy}` : ''}.`,
      w.odMiesiaca
        ? `Zadłużenie liczone od ${w.odMiesiaca} (ustawione ręcznie)${w.pominieto ? `; zaległość sprzed tego miesiąca (${w.pominieto} zł) jest poza tym pozwem — bez należności i bez odsetek` : ''}.`
        : null,
      w.nadplata ? `Nadpłata, której nie było na co zaliczyć: ${w.nadplata} zł.` : null,
      w.gotowy ? 'Dokument: GOTOWY do pobrania (nic nie blokuje).' : 'Dokument: DO UZUPEŁNIENIA — wersja robocza, pobranie zablokowane.',
      w.blokujace.length ? `Co blokuje pobranie:\n${w.blokujace.map((b) => `  - ${b}`).join('\n')}` : null,
      w.ostrzezenia.length ? `Ostrzeżenia (nie blokują):\n${w.ostrzezenia.map((b) => `  - ${b}`).join('\n')}` : null,
    );
  }
  return linie.filter(Boolean).join('\n');
}
