import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AppUser, CzatOdczyt, CzatRozmowa, CzatWiadomosc } from '../../shared/types';
import { personColor, personLabel } from '../../shared/app-users';
import { ZADANIE_ATTACHMENT_MAX_BYTES } from '../../shared/zadania';
import { CZAT_EMOTY, CZAT_MAX_LENGTH, CZAT_STRONA, CZAT_ZALACZNIKI_MAX, buzkiNaEmoty, doOznaczenia, kluczOsoby, ktoPrzeczytal, odbiorcy, przerwaWCzacie, samaEmota, zastapOd, zlozCzat } from '../../shared/czat';
import { translations, Language } from '../translations';
import { pollWhileVisible } from '../hooks/pollWhileVisible';
import { ipcErrorMessage } from '../ipcError';
import Icon from '../components/Icon';
import { Spinner } from '../components/Loader';
import { MentionEditor, MentionEditorHandle, MentionText, MentionValue, mentionLabels } from '../components/MentionEditor';
import { useNotify } from '../components/Notifications';
import { useCzat } from './CzatContext';
import { CzatDoWyslania, CzatWybrane, CzatZalaczniki } from './CzatPliki';
import CzatPtaszek, { opisOdczytu } from './CzatPtaszek';

/** While the window is open: how often it asks for what is newer than the last message it read. */
const NOWE_MS = 4_000;
/** Every this many rounds everything on screen is read again — that is how a deleted message disappears. */
const CO_ILE_CALOSC = 15;
/** How often it asks who has read, while somebody still has not. */
const ODCZYTY_MS = 5_000;
/** … and once the last message is not fresh, only every so many rounds: in the office channel somebody never reads. */
const ODCZYTY_CO_ILE = 12;
const SWIEZA_MS = 10 * 60_000;
/** After this long without the mouse or the keyboard in the app, a message on screen is not taken as read. */
const BEZ_RUCHU_MS = 2 * 60_000;
/** Within this many pixels of the end the list follows new messages. */
const PRZY_KONCU_PX = 60;

export const PUSTY_SZKIC: MentionValue = { text: '', mentions: [] };

interface Props {
  language: Language;
  userEmail: string;
  rozmowa: CzatRozmowa;
  osoby: AppUser[];
  /** The unsent text and its tags, kept by the window, so they survive a look at another conversation. */
  szkic: MentionValue;
  setSzkic: (zmien: (teraz: MentionValue) => MentionValue) => void;
  /** Chosen files not sent yet, kept by the window like the text. */
  pliki: CzatDoWyslania[];
  setPliki: (zmien: (teraz: CzatDoWyslania[]) => CzatDoWyslania[]) => void;
  /** This conversation's field, whichever mounting of it is on screen; empty when none is. */
  pole: ReturnType<typeof React.createRef<MentionEditorHandle>>;
  /** A message on its way, kept by the window: a look at another conversation does not forget it. */
  wysylane: CzatWysylane | undefined;
  setWysylane: (stan: CzatWysylane | undefined) => void;
}

export type CzatWysylane = 'tekst' | 'pliki';

/** A dropped folder looks like a file until it is read. */
const czytelny = (plik: File) =>
  plik
    .slice(0, 1)
    .arrayBuffer()
    .then(() => true)
    .catch(() => false);

/** One conversation: its messages and the field to write in. Mounted anew (by key) for each. */
const CzatRozmowaOkno: React.FC<Props> = ({ language, userEmail, rozmowa, osoby, szkic, setSzkic, pliki, setPliki, pole, wysylane, setWysylane }) => {
  const t = translations[language];
  const notify = useNotify();
  const czat = useCzat();
  const otwarty = czat?.otwarty ?? false;
  const przeczytano = czat?.przeczytano;
  const ustawCzyta = czat?.ustawCzyta;
  const rozmowaId = rozmowa.id;

  const [wiadomosci, setWiadomosci] = useState<CzatWiadomosc[]>([]);
  const [zaladowane, setZaladowane] = useState(false);
  const [blad, setBlad] = useState(false);
  const [starsze, setStarsze] = useState<'sa' | 'laduje' | 'brak'>('brak');
  const wysyla = wysylane !== undefined;
  const [emoty, setEmoty] = useState(false);
  const [doUsuniecia, setDoUsuniecia] = useState<number | null>(null);
  const [przeciaganie, setPrzeciaganie] = useState(false);
  const wybieranie = useRef<HTMLInputElement>(null);

  const lista = useRef<HTMLDivElement>(null);
  /** Follow the end of the conversation — until the person scrolls up to read. */
  const przyKoncu = useRef(true);
  /** The list's height before older messages went on top, so the reading place can be kept. */
  const wysokoscPrzed = useRef<number | null>(null);
  /** Newest id a READ brought. Own messages do not move it: somebody's earlier one may still be on its way. */
  const kursor = useRef<number | null>(null);
  const wToku = useRef(false);
  /** Grows with every own write, so a read that started before it is thrown away. */
  const zapisy = useRef(0);
  const runda = useRef(0);
  const naEkranie = useRef(wiadomosci);
  naEkranie.current = wiadomosci;

  /** `strona` = the newest page, `ekran` = everything on screen again, `nowe` = what came since. */
  const odswiez = useCallback(async (tryb: 'strona' | 'ekran' | 'nowe') => {
    if (wToku.current) return;
    wToku.current = true;
    const zapisyPrzed = zapisy.current;
    const najstarsza = tryb === 'ekran' ? naEkranie.current[0]?.id : undefined;
    const po = najstarsza !== undefined ? najstarsza - 1 : tryb === 'nowe' ? kursor.current : null;
    try {
      const odczyt = await window.electronAPI.czatWiadomosci(po === null ? { rozmowaId } : { rozmowaId, poId: po });
      if (zapisy.current !== zapisyPrzed) return;
      if (po === null) {
        // Only the first read (or one that starts the list over) says whether there
        // is anything older; the others must not bring the button back after
        // everything has been loaded.
        if (kursor.current === null || przerwaWCzacie(naEkranie.current, odczyt)) setStarsze(odczyt.length === CZAT_STRONA ? 'sa' : 'brak');
        kursor.current = 0;
      }
      kursor.current = odczyt.reduce((max, w) => Math.max(max, w.id), kursor.current ?? 0);
      if (najstarsza !== undefined) setWiadomosci((prev) => zastapOd(prev, odczyt, najstarsza));
      // Nothing new: the state stays the same object and nothing is drawn again.
      else if (po === null || odczyt.length > 0) setWiadomosci((prev) => zlozCzat(prev, odczyt, po === null));
      setZaladowane(true);
      setBlad(false);
    } catch {
      setBlad(true);
    } finally {
      wToku.current = false;
    }
  }, [rozmowaId]);

  useEffect(() => {
    if (!otwarty) return undefined;
    runda.current = 0;
    przyKoncu.current = true;
    void odswiez('strona');
    pole.current?.focus();
    return pollWhileVisible(() => {
      runda.current += 1;
      void odswiez(runda.current % CO_ILE_CALOSC === 0 ? 'ekran' : 'nowe');
    }, NOWE_MS);
  }, [otwarty, odswiez, pole]);

  const [odczyty, setOdczyty] = useState<CzatOdczyt[] | null>(null);
  /** Last sign of the person in this window, and whether something on screen waits for the next one. */
  const ruch = useRef(0);
  const czekaNaRuch = useRef(false);

  // Read up to what a read has brought, not up to one's own message just sent:
  // somebody's earlier one may still be unseen below it. Scrolled up to older
  // messages, the new ones wait unread until the person is back at the end.
  const oznaczPrzeczytane = useCallback(() => {
    if (!otwarty) return;
    if (!przyKoncu.current || wiadomosci.length === 0) {
      ustawCzyta?.(przyKoncu.current);
      return;
    }
    // The author is told that it was read, so an open window is not enough: the
    // person must be in the app, not in another program or away.
    czekaNaRuch.current = !document.hasFocus() || Date.now() - ruch.current > BEZ_RUCHU_MS;
    ustawCzyta?.(!czekaNaRuch.current);
    if (czekaNaRuch.current) return;
    przeczytano?.(rozmowaId, Math.min(wiadomosci[wiadomosci.length - 1].id, kursor.current ?? 0));
  }, [otwarty, rozmowaId, wiadomosci, przeczytano, ustawCzyta]);
  useEffect(() => {
    if (otwarty) ruch.current = Date.now(); // it was opened by a click
  }, [otwarty]);
  useEffect(oznaczPrzeczytane, [oznaczPrzeczytane]);
  useEffect(() => {
    if (!otwarty) return undefined;
    const jest = () => {
      ruch.current = Date.now();
      if (czekaNaRuch.current) oznaczPrzeczytane();
    };
    const znaki = ['focus', 'pointermove', 'pointerdown', 'wheel', 'keydown'] as const;
    for (const znak of znaki) window.addEventListener(znak, jest, { capture: true, passive: true });
    return () => {
      for (const znak of znaki) window.removeEventListener(znak, jest, { capture: true });
    };
  }, [otwarty, oznaczPrzeczytane]);

  useLayoutEffect(() => {
    const el = lista.current;
    if (!el) return;
    if (wysokoscPrzed.current !== null) {
      el.scrollTop += el.scrollHeight - wysokoscPrzed.current;
      wysokoscPrzed.current = null;
    } else if (przyKoncu.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [wiadomosci, otwarty]);

  const pokazStarsze = async () => {
    if (starsze !== 'sa' || wiadomosci.length === 0) return;
    setStarsze('laduje');
    try {
      const odczyt = await window.electronAPI.czatWiadomosci({ rozmowaId, przedId: wiadomosci[0].id });
      if (odczyt.length > 0) wysokoscPrzed.current = lista.current?.scrollHeight ?? null;
      setWiadomosci((prev) => zlozCzat(prev, odczyt));
      setStarsze(odczyt.length === CZAT_STRONA ? 'sa' : 'brak');
    } catch (err) {
      setStarsze('sa');
      notify.error(ipcErrorMessage(err, t.czatBladWczytania));
    }
  };

  const tekst = szkic.text;
  const zaDlugi = tekst.trim().length > CZAT_MAX_LENGTH;

  const dodajPliki = async (wybrane: File[]) => {
    const dobre: CzatDoWyslania[] = [];
    for (const plik of wybrane) {
      if (plik.size > ZADANIE_ATTACHMENT_MAX_BYTES) notify.error(t.czatPlikZaDuzy.replace('{name}', plik.name));
      else if (!(await czytelny(plik))) notify.error(t.czatPlikNieczytelny.replace('{name}', plik.name));
      else dobre.push({ id: crypto.randomUUID(), plik });
    }
    if (dobre.length === 0) return;
    setPliki((teraz) => [...teraz, ...dobre].slice(0, CZAT_ZALACZNIKI_MAX));
    if (pliki.length + dobre.length > CZAT_ZALACZNIKI_MAX) notify.info(t.czatZaDuzoPlikow.replace('{max}', String(CZAT_ZALACZNIKI_MAX)));
    pole.current?.focus();
  };

  const wyslij = async () => {
    const wpisane = szkic;
    const zalaczane = pliki;
    const tresc = buzkiNaEmoty(wpisane.text.trim());
    if ((!tresc && zalaczane.length === 0) || wysyla || zaDlugi) return;
    setWysylane(zalaczane.length > 0 ? 'pliki' : 'tekst');
    setEmoty(false);
    // Cleared at once, so the next sentence can already be typed.
    pole.current?.set(PUSTY_SZKIC);
    setPliki(() => []);
    try {
      const dane = await Promise.all(
        zalaczane.map(async ({ plik }) => ({ nazwa: plik.name, bytes: new Uint8Array(await plik.arrayBuffer()) })),
      );
      const nowa = await window.electronAPI.czatWyslij(rozmowaId, tresc, wpisane.mentions, dane);
      zapisy.current += 1;
      przyKoncu.current = true;
      setWiadomosci((prev) => zlozCzat(prev, [nowa]));
    } catch (err) {
      // Not sent: the files and the text come back, in front of whatever was added meanwhile.
      setPliki((teraz) => [...zalaczane, ...teraz].slice(0, CZAT_ZALACZNIKI_MAX));
      const przywroc = (teraz: MentionValue): MentionValue =>
        teraz.text.trim()
          ? {
              text: `${wpisane.text}\n${teraz.text}`,
              mentions: [...new Set([...wpisane.mentions, ...teraz.mentions])],
            }
          : wpisane;
      // Another conversation may be on screen: then only the draft.
      if (pole.current) pole.current.set(przywroc(pole.current.value()));
      else setSzkic(przywroc);
      notify.error(ipcErrorMessage(err, t.czatBladWysylki));
    } finally {
      setWysylane(undefined);
    }
  };

  const usun = async (id: number) => {
    setDoUsuniecia(null);
    try {
      await window.electronAPI.czatUsun(id);
      zapisy.current += 1;
      setWiadomosci((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.czatBladUsuwania));
    }
  };

  const wRozmowie = useMemo(() => doOznaczenia(rozmowa, osoby), [rozmowa, osoby]);
  const inni = useMemo(() => odbiorcy(rozmowa, userEmail, osoby), [rozmowa, userEmail, osoby]);
  const moje = useMemo(
    () => wiadomosci.filter((w) => kluczOsoby(w.autorEmail) === kluczOsoby(userEmail)),
    [wiadomosci, userEmail],
  );
  /** Who has read each of the reader's own messages; empty until it is known. */
  const przeczytali = useMemo(
    () => new Map(odczyty ? moje.map((w) => [w.id, ktoPrzeczytal(w, inni, odczyty)]) : []),
    [moje, inni, odczyty],
  );
  const czekaNaOdczyt = moje.some((w) => (przeczytali.get(w.id)?.nie.length ?? 1) > 0);
  const ostatniaMoja = useRef('');
  ostatniaMoja.current = moje[moje.length - 1]?.createdAt ?? '';
  useEffect(() => {
    if (!otwarty || !czekaNaOdczyt) return undefined;
    let aktualne = true;
    let kolejka = 0;
    const wczytaj = async () => {
      try {
        const odczyt = await window.electronAPI.czatOdczyty(rozmowaId);
        // The same as before: nothing is drawn again.
        if (aktualne) setOdczyty((prev) => (JSON.stringify(prev) === JSON.stringify(odczyt) ? prev : odczyt));
      } catch {
        // the next round asks again; what is known stays true, reading is never undone
      }
    };
    void wczytaj();
    const stop = pollWhileVisible(() => {
      kolejka += 1;
      const swieza = Date.now() - Date.parse(ostatniaMoja.current) < SWIEZA_MS;
      if (swieza || kolejka % ODCZYTY_CO_ILE === 0) void wczytaj();
    }, ODCZYTY_MS);
    return () => {
      aktualne = false;
      stop();
    };
  }, [otwarty, czekaNaOdczyt, rozmowaId]);

  const osobaPoEmailu = useMemo(() => new Map(osoby.map((o) => [kluczOsoby(o.email), o])), [osoby]);
  const locale = language === 'en' ? 'en-GB' : 'pl-PL';
  const godzina = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const dzien = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div
      className="czat-rozmowa"
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        setPrzeciaganie(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPrzeciaganie(false);
      }}
      onDrop={(e) => {
        setPrzeciaganie(false);
        // Dragged text is the field's own to take.
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        void dodajPliki(Array.from(e.dataTransfer.files));
      }}
      onKeyDown={(e) => {
        // Escape closes the emoji first; the window takes the next one.
        if (e.key !== 'Escape' || !emoty) return;
        e.stopPropagation();
        setEmoty(false);
      }}
    >
      {przeciaganie && <div className="czat-upusc">{t.czatUpusc}</div>}
      <div
        className="czat-okno__lista"
        ref={lista}
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          przyKoncu.current = el.scrollHeight - el.scrollTop - el.clientHeight < PRZY_KONCU_PX;
          oznaczPrzeczytane();
        }}
      >
        {!zaladowane && !blad && (
          <div className="czat-pusto">
            <Spinner />
          </div>
        )}
        {!zaladowane && blad && <div className="czat-pusto">{t.czatBladWczytania}</div>}
        {zaladowane && wiadomosci.length === 0 && <div className="czat-pusto">{t.czatPusty}</div>}
        {starsze !== 'brak' && (
          <button
            type="button"
            className="czat-starsze"
            onClick={() => void pokazStarsze()}
            disabled={starsze === 'laduje'}
          >
            {t.czatStarsze}
          </button>
        )}
        {wiadomosci.map((w, i) => {
          const poprzednia = i > 0 ? wiadomosci[i - 1] : null;
          const nowyDzien =
            !poprzednia || new Date(poprzednia.createdAt).toDateString() !== new Date(w.createdAt).toDateString();
          const moja = kluczOsoby(w.autorEmail) === kluczOsoby(userEmail);
          const odczytana = przeczytali.get(w.id);
          const osoba = osobaPoEmailu.get(kluczOsoby(w.autorEmail)) ?? { email: w.autorEmail };
          return (
            <React.Fragment key={w.id}>
              {nowyDzien && (
                <div className="zad-comments__day" role="separator">
                  <span>{dzien(w.createdAt)}</span>
                </div>
              )}
              {/* The same bubble as a comment in Zadania (ZadanieKomentarze). */}
              <div className={`zad-comment${moja ? ' zad-comment--mine' : ''}`}>
                <span
                  className="zad-avatar zad-comment__avatar"
                  style={{ ['--avatar' as string]: personColor(osoba) }}
                  aria-hidden="true"
                />
                <div className="zad-comment__main">
                  <div className="zad-comment__meta">
                    <span className="zad-comment__author">{personLabel(osoba)}</span>
                    <time className="zad-comment__time" dateTime={w.createdAt}>
                      {godzina(w.createdAt)}
                    </time>
                    {odczytana && <CzatPtaszek odczytana={odczytana} para={rozmowa.rodzaj === 'osoba'} t={t} />}
                    {moja &&
                      (doUsuniecia === w.id ? (
                        <span className="zad-comment__confirm">
                          <button
                            type="button"
                            className="zad-comment__link zad-comment__link--danger"
                            onClick={() => void usun(w.id)}
                          >
                            {t.czatUsunTak}
                          </button>
                          <button type="button" className="zad-comment__link" onClick={() => setDoUsuniecia(null)}>
                            {t.cancel}
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="zad-icon-btn zad-icon-btn--danger zad-comment__delete"
                          onClick={() => setDoUsuniecia(w.id)}
                          data-tip={t.czatUsun}
                          aria-label={t.czatUsun}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      ))}
                  </div>
                  {w.tresc && (
                    <div
                      className={`zad-comment__text${samaEmota(w.tresc) && w.zalaczniki.length === 0 ? ' czat-emota' : ''}`}
                    >
                      <MentionText text={w.tresc} labels={mentionLabels(w.mentions, osoby, userEmail)} />
                    </div>
                  )}
                  {w.zalaczniki.length > 0 && <CzatZalaczniki zalaczniki={w.zalaczniki} t={t} />}
                  {odczytana && w.id === moje[moje.length - 1].id && (
                    <div className="czat-odczyt">{opisOdczytu(odczytana, rozmowa.rodzaj === 'osoba', t)}</div>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      <footer
        className="czat-okno__stopka"
        // A pasted screenshot or file joins the message. Text on the clipboard wins:
        // a copy from a spreadsheet carries a picture of the cells beside it.
        onPasteCapture={(e) => {
          const wklejone = Array.from(e.clipboardData.files);
          if (wklejone.length === 0 || e.clipboardData.getData('text/plain')) return;
          e.preventDefault();
          e.stopPropagation();
          void dodajPliki(wklejone);
        }}
      >
        {/* What is on screen stays; the next successful round clears the note. */}
        {zaladowane && blad && <div className="czat-uwaga">{t.czatBrakPolaczenia}</div>}
        {zaDlugi && (
          <div className="czat-uwaga">
            {t.czatZaDlugi
              .replace('{n}', String(tekst.trim().length))
              .replace('{max}', String(CZAT_MAX_LENGTH))}
          </div>
        )}
        {wysylane === 'pliki' && <div className="czat-uwaga">{t.czatWysylanie}</div>}
        {emoty && (
          <div className="czat-emoty">
            {CZAT_EMOTY.map((emota) => (
              <button
                key={emota}
                type="button"
                // The caret stays in the field, where the emoji goes.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pole.current?.insert(emota)}
                aria-label={emota}
              >
                {emota}
              </button>
            ))}
          </div>
        )}
        <div className="composer czat-pole">
          <CzatWybrane pliki={pliki} t={t} onUsun={(id) => setPliki((teraz) => teraz.filter((p) => p.id !== id))} />
          <input
            ref={wybieranie}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              void dodajPliki(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <MentionEditor
            ref={pole}
            users={wRozmowie}
            userEmail={userEmail}
            placeholder={t.czatPlaceholder}
            ariaLabel={t.czatPlaceholder}
            noMatchLabel={t.zadNoPersonFound}
            initial={szkic}
            onChange={(wartosc) => setSzkic(() => wartosc)}
            onSubmit={() => void wyslij()}
            enterSubmits
          />
          <div className="composer__pasek">
            <button
              type="button"
              className="czat-btn"
              onClick={() => wybieranie.current?.click()}
              data-tip={t.czatDolacz}
              aria-label={t.czatDolacz}
            >
              <Icon name="paperclip" size={18} />
            </button>
            <button
              type="button"
              className={`czat-btn czat-btn--emoty${emoty ? ' is-on' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setEmoty((e) => !e)}
              data-tip={t.czatEmoty}
              aria-label={t.czatEmoty}
              aria-expanded={emoty}
            >
              🙂
            </button>
            <button
              type="button"
              className="button button-primary czat-wyslij"
              onClick={() => void wyslij()}
              disabled={wysyla || zaDlugi || (!tekst.trim() && pliki.length === 0)}
              data-tip={t.czatWyslij}
              aria-label={t.czatWyslij}
            >
              <Icon name="send" size={17} />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default CzatRozmowaOkno;
