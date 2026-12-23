import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  MiesiacKey,
  PozewMiesiac,
  PozewPrzelew,
  PozewWplata,
  PozewWynik,
  dataLabel,
  celLabel,
  formatGr,
  gr as doGroszy,
  miesiacLabel,
  miesiaceDoWyboru,
} from '../../../shared/pozwy';
import Icon from '../Icon';
import Select from '../Select';
import { T, kwota } from './pozwyShared';
import TableScroll from '../TableScroll';
import { parseKwota } from '../KwotaInput';

/** A target as the select holds it: 'auto' is no decision of the user's (the title's month, else the oldest). */
export type CelWyboru = 'auto' | 'najstarsze' | MiesiacKey;

type Filtr = 'wszystkie' | 'wplaty' | 'sprawdzic';

/** Something about a month the user should know: a short chip, its explanation on hover. */
interface Flaga {
  tekst: string;
  tip: string;
  /** Something the user decided, not a warning: a quiet chip. */
  neutralna?: boolean;
}

/** One month as the table draws it. */
interface Wiersz {
  m: PozewMiesiac;
  wplaty: PozewWplata[];
  flagi: Flaga[];
  /** Księgowania's transfers listed under the month: they do not add up to the file's payments. */
  przelewyInfo: boolean;
  /**
   * Księgowania's transfers of a month the file has no payments for: shown in the month's own row,
   * waiting for the user to count them as the month's payment (or not).
   */
  przelewyDoZaliczenia: PozewPrzelew[];
  /** Payments whose automatic target the user should look at — and may confirm as it is. */
  doPotwierdzenia: PozewWplata[];
  /** The one test behind the filter, the row's mark and the count: the month still asks the user to act. */
  doSprawdzenia: boolean;
  zWplatami: boolean;
}

/** A line under a month: a transfer paid one by one (with its target), or one shown for information. */
interface Podwiersz {
  klucz: string;
  przelew: PozewPrzelew;
  kwota: number;
  wplata: PozewWplata | null;
}

const Kwota: React.FC<{ gr: number }> = ({ gr }) =>
  gr === 0 ? <span className="cell-empty">—</span> : <>{kwota(gr)}</>;

/** A transfer in one line: its day and title (cut short, whole on hover). */
const Przelew: React.FC<{ t: T; p: PozewPrzelew; kwota?: number }> = ({ t, p, kwota: gr }) => {
  const tytul = `„${p.tytul || t.pozNoTitle}”`;
  return (
    <span className="poz-mies__transfer" data-tip={p.tytul ? `${dataLabel(p.data)} ${tytul}` : undefined}>
      <span className="poz-mies__transfer-day">{dataLabel(p.data)}</span>
      {p.zHistorii && (
        <span className="status-badge status-neutral poz-mies__transfer-src" data-tip={t.pozZPdfTip.replace('{file}', p.plik)}>
          {t.pozZPdf}
        </span>
      )}
      <span className="poz-mies__transfer-title">{tytul}</span>
      {gr !== undefined && <span className="poz-mies__transfer-day">{kwota(gr)}</span>}
    </span>
  );
};

/**
 * The month's payments column: the file's `ma`, and the payment the user added on top of it — shown as
 * "+ 1 000,00", typed in place (Enter or ✓ keeps it, Escape or ✕ drops the edit, an empty or zero amount
 * removes the payment).
 */
const MaKomorka: React.FC<{
  t: T;
  ma: number;
  dopisane: number;
  onZapisz: (grosze: number) => void;
  disabled: boolean;
}> = ({ t, ma, dopisane, onZapisz, disabled }) => {
  const [tekst, setTekst] = useState<string | null>(null);
  const zacznij = () => setTekst(dopisane > 0 ? formatGr(dopisane) : '');
  if (tekst !== null) {
    const liczba = parseKwota(tekst);
    const zle = liczba === null || liczba < 0;
    const zapisz = () => {
      if (zle) return;
      onZapisz(doGroszy(liczba));
      setTekst(null);
    };
    return (
      <span className="poz-dop poz-dop--edit">
        <input
          type="text"
          inputMode="decimal"
          className={`kwota-input poz-dop__input${zle ? ' is-invalid' : ''}`}
          value={tekst}
          autoFocus
          aria-label={t.pozDopiszLabel}
          aria-invalid={zle || undefined}
          placeholder="0,00"
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setTekst(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') zapisz();
            if (e.key === 'Escape') setTekst(null);
          }}
        />
        <button
          type="button"
          className="button button-small button-success button-icon poz-dop__btn"
          onClick={zapisz}
          disabled={zle}
          aria-label={t.pozDopiszZapisz}
          data-tip={t.pozDopiszZapisz}
        >
          <Icon name="check" size={13} />
        </button>
        <button
          type="button"
          className="button button-small button-ghost button-icon poz-dop__btn"
          onClick={() => setTekst(null)}
          aria-label={t.cancel}
          data-tip={t.cancel}
        >
          <Icon name="x" size={13} />
        </button>
      </span>
    );
  }
  return (
    <span className="poz-dop">
      {dopisane > 0 ? (
        <>
          {ma !== 0 && <span className="poz-dop__ma">{kwota(ma)}</span>}
          <button
            type="button"
            className="poz-dop__set"
            onClick={zacznij}
            disabled={disabled}
            data-tip={t.pozDopisanaTip}
            aria-label={`${t.pozDopisanaLabel}: ${kwota(dopisane)}`}
          >
            + {kwota(dopisane)}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="button button-small button-ghost button-icon poz-dop__add"
            onClick={zacznij}
            disabled={disabled}
            aria-label={t.pozDopiszTip}
            data-tip={t.pozDopiszTip}
          >
            <Icon name="plus" size={12} />
          </button>
          <Kwota gr={ma} />
        </>
      )}
    </span>
  );
};

/**
 * Where one payment goes (the select), a confirmation when its automatic target
 * is to be checked, and where it went — all on one line.
 */
const Zaliczenie: React.FC<{
  t: T;
  w: PozewWplata;
  miesiace: MiesiacKey[];
  wybor: CelWyboru;
  nazwaPozycji: (id: string) => string;
  onWybor: (wybor: CelWyboru) => void;
  /** Set when the automatic target is to be checked: keeps it, as the user's own choice. */
  onPotwierdz?: () => void;
  /** Show the payment's amount beside its transfer (when the month has several payments, the month's column adds them up). */
  pokazKwote?: boolean;
  disabled: boolean;
}> = ({ t, w, miesiace, wybor, nazwaPozycji, onWybor, onPotwierdz, pokazKwote, disabled }) => {
  const auto =
    w.wykryte.length > 0
      ? t.pozCelAutoTytul.replace('{miesiac}', celLabel(w.wykryte.join(',')))
      : t.pozCelAutoNajstarsze;
  // A month the user picked once stays on the list even when the files no longer have rent for it.
  const lista = wybor !== 'auto' && wybor !== 'najstarsze' && !miesiace.includes(wybor) ? [...miesiace, wybor].sort() : miesiace;
  const zaliczone = w.zaliczono.reduce((s, z) => s + z.kwota, 0);
  const nadplata = w.kwota - zaliczone;
  // Amounts only where the payment was split: a single target took it all, and the payment's column says how much.
  const czesci = [
    ...w.zaliczono.map((z) => ({ nazwa: nazwaPozycji(z.pozycjaId), kwota: z.kwota })),
    ...(nadplata > 0 ? [{ nazwa: t.pozNadplataPozycja, kwota: nadplata }] : []),
  ];
  const poszlo = czesci.map((c) => (czesci.length > 1 ? `${c.nazwa} ${kwota(c.kwota)}` : c.nazwa)).join(' · ');
  // A title naming several months needs no warning: the payment goes to them in turn, as the automatic label says.
  const ostrzezenia = w.celNiedostepny && w.cel !== 'najstarsze' ? [t.pozProbCelNiedostepny.replace('{cel}', celLabel(w.cel))] : [];
  return (
    <>
      <td className="poz-mies__target">
      <div className="poz-zal">
      <Select
        size="sm"
        overlay
        className={`poz-zal__select${w.celZ === 'uzytkownik' ? ' is-manual' : ''}`}
        value={wybor}
        disabled={disabled}
        ariaLabel={t.pozCelLabel}
        onChange={(v) => onWybor(v as CelWyboru)}
        options={[
          { value: 'auto', label: auto },
          { value: 'najstarsze', label: t.pozCelNajstarsze },
          ...lista.map((m) => ({ value: m, label: t.pozCelMiesiac.replace('{miesiac}', celLabel(m)) })),
        ]}
      />
      <span className="poz-zal__slot">
        {onPotwierdz && (
          <button
            type="button"
            className="button button-small button-success button-icon poz-zal__ok"
            onClick={onPotwierdz}
            disabled={disabled}
            aria-label={t.pozPotwierdz}
            data-tip={`${t.pozPotwierdz} — ${t.pozPotwierdzTip}`}
          >
            <Icon name="check" size={14} />
          </button>
        )}
        {ostrzezenia.length > 0 && (
          <span className="poz-zal__warn" data-tip={ostrzezenia.join(' ')} aria-label={ostrzezenia.join(' ')}>
            <Icon name="alert-triangle" size={14} />
          </span>
        )}
      </span>
      </div>
      </td>
      <td className="poz-mies__went">
        <div className="poz-zal__line">
          {poszlo && (
            <span className={`poz-zal__went${zaliczone === 0 ? ' is-credit' : ''}`} data-tip={poszlo}>
              <span>{poszlo}</span>
            </span>
          )}
          {poszlo && w.przelew && <span className="poz-zal__dot" aria-hidden="true">·</span>}
          {w.przelew && <Przelew t={t} p={w.przelew} kwota={pokazKwote ? w.kwota : undefined} />}
        </div>
      </td>
    </>
  );
};

/**
 * Month by month: what the file charged and booked, and for every payment where
 * it goes — the oldest debt, or the month its title names, or the month the
 * user picks. Every row is one line; a month paid by several transfers lists
 * them under it. A filter keeps to the months that still ask the user to act,
 * and an automatic target that is right can be confirmed as it is.
 */
export const WplatyMiesiac: React.FC<{
  t: T;
  wynik: PozewWynik;
  przypisania: Record<string, 'najstarsze' | MiesiacKey>;
  nazwaPozycji: (id: string) => string;
  onPrzypisz: (id: string, wybor: CelWyboru) => void;
  /** Sets the payment the user added to a month, grosze (0 removes it). */
  onDopisz: (miesiac: MiesiacKey, grosze: number) => void;
  disabled: boolean;
  /** Księgowania was checked — a booked month without the flat's transfer then says so. */
  sprawdzono: boolean;
}> = ({ t, wynik, przypisania, nazwaPozycji, onPrzypisz, onDopisz, disabled, sprawdzono }) => {
  // The view's own state, never the entry's: filtering does not make the entry unsaved.
  const [filtr, setFiltr] = useState<Filtr>('wszystkie');
  // The toolbar floats with the header under it: the header sticks right below the toolbar, whatever its height
  // (it wraps in a narrow window), so the toolbar's height is handed to the CSS.
  const wrapRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const bar = toolbarRef.current;
    if (!wrap || !bar || typeof ResizeObserver === 'undefined') return;
    const set = () => wrap.style.setProperty('--poz-toolbar-h', `${bar.offsetHeight}px`);
    set();
    const observer = new ResizeObserver(set);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  const miesiace = miesiaceDoWyboru(wynik);
  const wplatyMiesiaca = new Map<MiesiacKey, PozewWplata[]>();
  for (const w of wynik.wplaty) {
    const lista = wplatyMiesiaca.get(w.miesiac) ?? [];
    lista.push(w);
    wplatyMiesiaca.set(w.miesiac, lista);
  }
  const roznicaOtwarta = new Set(wynik.problemy.flatMap((p) => (p.kod === 'roznicaBezDecyzji' ? [p.miesiac] : [])));
  const lata = [...new Set(wynik.miesiace.map((m) => m.rok))];
  // A month without a booked statement whose transfers the bank's history gave, adding up to its payments:
  // its titles are known after all.
  const zHistorii = (m: PozewMiesiac) => !m.przelewyNiezgodne && m.przelewy.some((p) => p.zHistorii);
  const tytulNieznany = (m: PozewMiesiac) => m.bezKsiegowania && !zHistorii(m);
  // A year none of whose statements is booked says so once, above the table, instead of on every month.
  const lataBezKsiegowan = lata.filter((rok) => {
    const mies = wynik.miesiace.filter((m) => m.rok === rok && m.mies > 0);
    return mies.length > 0 && mies.every(tytulNieznany);
  });

  const wiersze: Wiersz[] = wynik.miesiace.map((m) => {
    const wplaty = wplatyMiesiaca.get(m.klucz) ?? [];
    const dopisane = m.dopisane ?? 0;
    // Silent cases made loud: the file has payments but the booked statement no transfer of the flat,
    // or Księgowania has transfers the file shows no payment for (until the user counts them, or adds a payment).
    const brakPrzelewu = m.mies > 0 && sprawdzono && !m.bezKsiegowania && m.ma > 0 && m.przelewy.length === 0;
    const przelewyBezWplat = m.mies > 0 && m.ma <= 0 && dopisane === 0 && m.przelewy.length > 0;
    const bezKsiegowania = tytulNieznany(m) && m.ma > 0;
    const flagi: Flaga[] = [];
    if (m.roznica !== 0) flagi.push({ tekst: t.pozRoznicaBadge.replace('{kwota}', kwota(m.roznica)), tip: t.pozRoznicaTip });
    if (m.przelewyNiezgodne) flagi.push({ tekst: t.pozPrzelewyNiezgodne, tip: t.pozPrzelewyNiezgodneTip });
    if (brakPrzelewu) flagi.push({ tekst: t.pozBrakPrzelewu, tip: t.pozBrakPrzelewuTip });
    if (przelewyBezWplat) flagi.push({ tekst: t.pozPrzelewyBezWplat, tip: t.pozPrzelewyBezWplatTip });
    if (dopisane > 0) flagi.push({ tekst: t.pozDopisanaLabel, tip: t.pozDopisanaTip, neutralna: true });
    if (bezKsiegowania && !lataBezKsiegowan.includes(m.rok)) {
      flagi.push({ tekst: t.pozBezKsiegowania, tip: t.pozBezKsiegowaniaTip });
    }
    // A payment whose title is unknown waits for the user: a target picked, or the
    // automatic one confirmed. A gap is settled in "Różnice w saldzie"; a transfer without a payment only by the files;
    // a target the files no longer have rent for only by a pick — confirming it would keep what cannot be.
    const tytulNiepewny = m.przelewyNiezgodne || brakPrzelewu || bezKsiegowania;
    const niedostepny = (w: PozewWplata) => w.celNiedostepny && w.cel !== 'najstarsze';
    const doPotwierdzenia = wplaty.filter(
      (w) => w.celZ !== 'uzytkownik' && !niedostepny(w) && tytulNiepewny,
    );
    const doSprawdzenia =
      roznicaOtwarta.has(m.klucz) ||
      przelewyBezWplat ||
      doPotwierdzenia.length > 0 ||
      wplaty.some(niedostepny);
    return {
      m,
      wplaty,
      flagi,
      przelewyInfo: m.przelewyNiezgodne,
      przelewyDoZaliczenia: przelewyBezWplat ? m.przelewy : [],
      doPotwierdzenia,
      doSprawdzenia,
      zWplatami: m.ma > 0 || dopisane > 0 || wplaty.length > 0 || m.przelewy.length > 0,
    };
  });

  const miesieczne = wiersze.filter((w) => w.m.mies > 0);
  const liczba: Record<Filtr, number> = {
    wszystkie: miesieczne.length,
    wplaty: miesieczne.filter((w) => w.zWplatami).length,
    sprawdzic: wiersze.filter((w) => w.doSprawdzenia).length,
  };
  const widoczne = wiersze.filter((w) =>
    filtr === 'wszystkie' ? true : filtr === 'wplaty' ? w.m.mies > 0 && w.zWplatami : w.doSprawdzenia,
  );
  const doPotwierdzenia = wiersze.flatMap((w) => w.doPotwierdzenia);
  // Confirming keeps where the payment goes now: the title's month, or the oldest debt.
  const potwierdz = (lista: PozewWplata[]) => lista.forEach((w) => onPrzypisz(w.id, w.cel));

  const zaliczenie = (w: PozewWplata, wymaga: boolean, pokazKwote = false) => (
    <Zaliczenie
      t={t}
      w={w}
      miesiace={miesiace}
      wybor={przypisania[w.id] ?? 'auto'}
      nazwaPozycji={nazwaPozycji}
      onWybor={(v) => onPrzypisz(w.id, v)}
      onPotwierdz={wymaga ? () => potwierdz([w]) : undefined}
      pokazKwote={pokazKwote}
      disabled={disabled}
    />
  );

  const wierszMiesiaca = (w: Wiersz) => {
    const { m } = w;
    const wymaga = new Set(w.doPotwierdzenia.map((x) => x.id));
    // Every payment of the month — a transfer matched one by one included — sits in the month's own row, its
    // transfer written beside its target; only transfers shown for information hang under the month.
    const pod: Podwiersz[] = [
      ...(w.przelewyInfo
        ? m.przelewy.map((p, i) => ({ klucz: `${m.klucz}~${i}`, przelew: p, kwota: Math.round(p.kwota * 100), wplata: null }))
        : []),
    ];
    // One table row a payment, the month's own cells spanning them: the target, its description and the transfer are
    // columns of the table, so they line up row to row by themselves. A month whose only money is Księgowania's
    // transfers the file does not show gets a row a transfer, waiting to be counted.
    type Rzad = { wplata: PozewWplata } | { przelew: PozewPrzelew } | null;
    const rzedy: Rzad[] =
      w.wplaty.length > 0
        ? w.wplaty.map((x) => ({ wplata: x }))
        : w.przelewyDoZaliczenia.length > 0
          ? w.przelewyDoZaliczenia.map((p) => ({ przelew: p }))
          : [null];
    const sumaDoZaliczenia = w.przelewyDoZaliczenia.reduce((s, p) => s + doGroszy(p.kwota), 0);
    // The transfers the month's payments stand on — where they came from is said once, beside the month.
    const pokazane = [
      ...w.wplaty.flatMap((x) => (x.przelew ? [x.przelew] : [])),
      ...(w.przelewyInfo ? [] : m.przelewy),
    ];
    const zPdf = [...new Set(pokazane.filter((p) => p.zHistorii).map((p) => p.plik))];
    const miesiacCells = (
      <>
        <td className="poz-mies__month" rowSpan={rzedy.length}>
          <span className="poz-mies__label">
            {m.mies === 0
              ? lata.length > 1
                ? `${t.pozMiesiacOtwarcie} ${m.rok}`
                : t.pozMiesiacOtwarcie
              : miesiacLabel(m.klucz)}
          </span>
          {w.flagi.map((f) => (
            <span
              key={f.tekst}
              className={`status-badge ${f.neutralna ? 'status-neutral' : 'status-pending'} poz-mies__flag`}
              data-tip={f.tip}
            >
              {f.tekst}
            </span>
          ))}
          {pokazane.some((p) => !p.zHistorii) && (
            <span className="status-badge status-success poz-mies__flag" data-tip={t.pozZnalezionoWKsiegowaniachTip}>
              {t.pozZnalezionoWKsiegowaniach}
            </span>
          )}
          {zPdf.length > 0 && (
            <span
              className="status-badge status-success poz-mies__flag"
              data-tip={t.pozZHistoriiTip.replace('{file}', zPdf.join(', '))}
            >
              {t.pozZHistorii}
            </span>
          )}
        </td>
        <td className="zfin-num" rowSpan={rzedy.length}>
          <Kwota gr={m.wn} />
        </td>
        <td className="zfin-num" rowSpan={rzedy.length}>
          <Kwota gr={m.wnR} />
        </td>
        <td className="zfin-num" rowSpan={rzedy.length}>
          {m.mies === 0 ? (
            <Kwota gr={m.ma} />
          ) : (
            <MaKomorka t={t} ma={m.ma} dopisane={m.dopisane ?? 0} onZapisz={(g) => onDopisz(m.klucz, g)} disabled={disabled} />
          )}
        </td>
        <td className="zfin-num" rowSpan={rzedy.length}>
          {kwota(m.saldoNar)}
        </td>
      </>
    );
    return (
      <React.Fragment key={m.klucz}>
        {rzedy.map((x, i) => (
          <tr
            key={x && 'wplata' in x ? x.wplata.id : `${m.klucz}~p${i}`}
            className={`${m.mies === 0 ? 'poz-mies__opening' : ''}${i > 0 ? ' poz-mies__more' : ''}`.trim() || undefined}
          >
            {i === 0 && miesiacCells}
            {!x ? (
              <td colSpan={2} />
            ) : 'wplata' in x ? (
              zaliczenie(x.wplata, wymaga.has(x.wplata.id), w.wplaty.length > 1)
            ) : (
              <>
                <td className="poz-mies__target">
                  {i === 0 && (
                    <div className="poz-zal">
                      <button
                        type="button"
                        className="button button-small button-success poz-zal__count"
                        onClick={() => onDopisz(m.klucz, sumaDoZaliczenia)}
                        disabled={disabled}
                        data-tip={t.pozZaliczPrzelewTip}
                      >
                        <Icon name="check" size={13} /> {t.pozZaliczPrzelew.replace('{kwota}', kwota(sumaDoZaliczenia))}
                      </button>
                    </div>
                  )}
                </td>
                <td className="poz-mies__went">
                  <div className="poz-zal__line">
                    <span className="poz-zal__went is-credit">{t.pozPrzelewNiezaliczony}</span>
                    <span className="poz-zal__dot" aria-hidden="true">·</span>
                    <Przelew t={t} p={x.przelew} kwota={doGroszy(x.przelew.kwota)} />
                  </div>
                </td>
              </>
            )}
          </tr>
        ))}
        {pod.map((p, i) => (
          <tr
            key={p.klucz}
            className={`is-subitem poz-mies__sub is-info${i === pod.length - 1 ? ' is-last' : ''}`}
          >
            <td colSpan={3}>
              <Przelew t={t} p={p.przelew} />
            </td>
            <td className="zfin-num">{kwota(p.kwota)}</td>
            <td />
            <td className="poz-mies__note" colSpan={2}>
              {t.pozPrzelewInfo}
            </td>
          </tr>
        ))}
      </React.Fragment>
    );
  };

  const filtry: { klucz: Filtr; label: string }[] = [
    { klucz: 'wszystkie', label: t.pozFiltrWszystkie },
    { klucz: 'wplaty', label: t.pozFiltrZWplatami },
    { klucz: 'sprawdzic', label: t.pozFiltrDoSprawdzenia },
  ];

  return (
    <div className="poz-mies-wrap" ref={wrapRef}>
      <div className="poz-mies-toolbar" ref={toolbarRef}>
        <div className="zad-seg" role="group" aria-label={t.pozSecPayments}>
          {filtry.map((f) => (
            <button
              key={f.klucz}
              type="button"
              className={`zad-seg__btn${filtr === f.klucz ? ' is-active' : ''}${liczba[f.klucz] === 0 ? ' is-empty' : ''}`}
              aria-pressed={filtr === f.klucz}
              onClick={() => setFiltr(f.klucz)}
            >
              {f.label}
              <span className="zad-seg__count">{liczba[f.klucz]}</span>
            </button>
          ))}
        </div>
        {lataBezKsiegowan.length > 0 && (
          <span className="status-badge status-neutral" data-tip={t.pozRokBezKsiegowanTip}>
            {t.pozRokBezKsiegowan.replace('{lata}', lataBezKsiegowan.join(', '))}
          </span>
        )}
        {doPotwierdzenia.length > 0 && (
          <button
            type="button"
            className="button button-small button-success poz-mies-toolbar__end"
            onClick={() => potwierdz(doPotwierdzenia)}
            disabled={disabled}
            data-tip={t.pozPotwierdzWszystkieTip}
          >
            <Icon name="check-circle" size={13} /> {t.pozPotwierdzWszystkie.replace('{n}', String(doPotwierdzenia.length))}
          </button>
        )}
      </div>
      <TableScroll className="poz-mies-frame">
        <table className="zfin-table poz-mies">
          <thead>
            <tr>
              <th>{t.pozColMiesiac}</th>
              <th className="zfin-num">{t.pozColWn}</th>
              <th className="zfin-num">{t.pozColWnR}</th>
              <th className="zfin-num">{t.pozColMa}</th>
              <th className="zfin-num">{t.pozColSaldoNar}</th>
              <th colSpan={2}>{t.pozColWplaty}</th>
            </tr>
          </thead>
          <tbody>
            {widoczne.map(wierszMiesiaca)}
            {widoczne.length === 0 && (
              <tr>
                <td colSpan={7} className="poz-mies__empty">
                  {t.pozFiltrPusto}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>
    </div>
  );
};
