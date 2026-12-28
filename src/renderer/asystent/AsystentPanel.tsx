import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon';
import { ImageLightbox } from '../components/ZadanieImages';
import { useNotify } from '../components/Notifications';
import { ipcErrorMessage, shownText } from '../ipcError';
import { translations, Language } from '../translations';
import { modulPomocy, szukajWPomocy, type WynikPomocy } from '../../shared/asystent/pomoc';
import { parsujMarkdown, type Blok, type CelLinku, type Wstawka } from '../../shared/asystent/markdown';
import {
  MAX_PYTANIE,
  MAX_ZDJEC,
  type AsystentLimitStan,
  type AsystentRozmowa,
  type AsystentSprawdzenie,
  type AsystentWiadomosc,
  type AsystentZdarzenie,
  type AsystentZdjecie,
} from '../../shared/asystent/typy';
import { useAsystentStan } from './AsystentContext';
import { podpowiedziWidoku } from './podpowiedzi';

interface Props {
  language: Language;
  /** Where the person is: the view and its tab, sent with every question. */
  widok: string;
  zakladka?: string;
  /** A "Przejdź do …" link in an answer. */
  onNawiguj: (cel: CelLinku) => void;
}

/** The answer being written. */
/** A photo waiting to be sent, or just sent: the base64 for the model, a data URL for the thumbnail. */
interface Zdjecie extends AsystentZdjecie {
  id: string;
  url: string;
  /** The file's name, for the preview's caption. */
  nazwa: string;
  /** Bytes as sent (the JPEG, not the original file). */
  rozmiar: number;
}

/** The enlarged panel, remembered on this computer. */
const KLUCZ_POWIEKSZENIA = 'asystent.powiekszony';

function wczytajPowiekszenie(): boolean {
  try {
    return window.localStorage.getItem(KLUCZ_POWIEKSZENIA) === '1';
  } catch {
    return false;
  }
}

/** Longest side of a photo as sent — a screenshot stays readable, the upload stays small. */
const MAX_BOK_ZDJECIA = 1600;

/** Reads an image file into a photo no bigger than `MAX_BOK_ZDJECIA`, as JPEG (PNG when it has transparency is not worth the bytes). */
async function wczytajZdjecie(plik: File): Promise<Zdjecie> {
  const bitmapa = await createImageBitmap(plik);
  const skala = Math.min(1, MAX_BOK_ZDJECIA / Math.max(bitmapa.width, bitmapa.height));
  const plotno = document.createElement('canvas');
  plotno.width = Math.max(1, Math.round(bitmapa.width * skala));
  plotno.height = Math.max(1, Math.round(bitmapa.height * skala));
  const ctx = plotno.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, plotno.width, plotno.height);
  ctx.drawImage(bitmapa, 0, 0, plotno.width, plotno.height);
  bitmapa.close();
  const url = plotno.toDataURL('image/jpeg', 0.85);
  const dane = url.slice(url.indexOf(',') + 1);
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    mime: 'image/jpeg',
    dane,
    url,
    nazwa: plik.name || 'zdjecie.jpg',
    rozmiar: Math.floor((dane.length * 3) / 4) - (dane.endsWith('==') ? 2 : dane.endsWith('=') ? 1 : 0),
  };
}

interface Szkic {
  requestId: string;
  pytanie: string;
  zdjecia: Zdjecie[];
  tekst: string;
  sprawdzenia: AsystentSprawdzenie[];
  /** The question is saved (the `start` event came): it shows from the list, not from here. */
  zapisane: boolean;
}

/** Above this share of the limit the panel says how much is left. */
const PROG_OSTRZEZENIA = 0.8;

// ---------------------------------------------------------------------------
// The answer's markdown, drawn as elements
// ---------------------------------------------------------------------------

const Wstawki: React.FC<{ wstawki: Wstawka[]; onNawiguj?: (cel: CelLinku) => void }> = ({ wstawki, onNawiguj }) => (
  <>
    {wstawki.map((w, i) => {
      switch (w.typ) {
        case 'tekst':
          return <React.Fragment key={i}>{w.tekst}</React.Fragment>;
        case 'pogrubienie':
          return (
            <strong key={i}>
              <Wstawki wstawki={w.dzieci} onNawiguj={onNawiguj} />
            </strong>
          );
        case 'kursywa':
          return (
            <em key={i}>
              <Wstawki wstawki={w.dzieci} onNawiguj={onNawiguj} />
            </em>
          );
        case 'kod':
          return <code key={i}>{w.tekst}</code>;
        case 'link':
          return !onNawiguj ? (
            <span key={i} className="asy-link asy-link--static">
              {w.tekst}
            </span>
          ) : (
            <button key={i} type="button" className="asy-link" onClick={() => onNawiguj(w.cel)}>
              {w.tekst}
              <Icon name="arrow-right" size={13} />
            </button>
          );
        default:
          return null;
      }
    })}
  </>
);

/** An answer as the chat shows it. Without `onNawiguj` (Administration, where it is only read) the links do not click. */
export const TrescMarkdown: React.FC<{ tekst: string; onNawiguj?: (cel: CelLinku) => void }> = ({ tekst, onNawiguj }) => {
  const bloki: Blok[] = useMemo(() => parsujMarkdown(tekst), [tekst]);
  return (
    <div className="asy-md">
      {bloki.map((b, i) =>
        b.typ === 'akapit' ? (
          <p key={i}>
            <Wstawki wstawki={b.wstawki} onNawiguj={onNawiguj} />
          </p>
        ) : b.numerowana ? (
          <ol key={i} start={b.start}>
            {b.punkty.map((p, j) => (
              <li key={j}>
                <Wstawki wstawki={p} onNawiguj={onNawiguj} />
              </li>
            ))}
          </ol>
        ) : (
          <ul key={i}>
            {b.punkty.map((p, j) => (
              <li key={j}>
                <Wstawki wstawki={p} onNawiguj={onNawiguj} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Pieces of the conversation
// ---------------------------------------------------------------------------

const Sprawdzenia: React.FC<{ lista: AsystentSprawdzenie[]; label: string }> = ({ lista, label }) =>
  lista.length === 0 ? null : (
    <div className="asy-checked">
      <Icon name="search" size={12} />
      <span className="asy-checked__label">{label}</span>
      {lista.map((s, i) => (
        <span key={i} className="asy-checked__chip">
          {s.opis}
        </span>
      ))}
    </div>
  );

const Ocena: React.FC<{
  wiadomosc: AsystentWiadomosc;
  language: Language;
  /** Resolves true when the rating was saved (a failure is already said out loud by the caller). */
  onOcen: (ocena: 1 | -1 | null, komentarz?: string) => Promise<boolean>;
}> = ({ wiadomosc, language, onOcen }) => {
  const t = translations[language];
  const [komentarz, setKomentarz] = useState(wiadomosc.ocenaKomentarz);
  const [pole, setPole] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wyslano, setWyslano] = useState(false);

  const ocen = async (ocena: 1 | -1 | null, tekst?: string) => {
    setBusy(true);
    try {
      return await onOcen(ocena, tekst);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="asy-rate">
      <div className="asy-rate__buttons">
        <button
          type="button"
          className={`asy-rate__btn${wiadomosc.ocena === 1 ? ' is-on' : ''}`}
          disabled={busy}
          data-tip={t.asyOcenaDobra}
          aria-label={t.asyOcenaDobra}
          aria-pressed={wiadomosc.ocena === 1}
          onClick={() => {
            setPole(false);
            void ocen(wiadomosc.ocena === 1 ? null : 1);
          }}
        >
          <Icon name="thumbs-up" size={14} />
        </button>
        <button
          type="button"
          className={`asy-rate__btn${wiadomosc.ocena === -1 ? ' is-on is-bad' : ''}`}
          disabled={busy}
          data-tip={t.asyOcenaZla}
          aria-label={t.asyOcenaZla}
          aria-pressed={wiadomosc.ocena === -1}
          onClick={() => {
            if (wiadomosc.ocena === -1) {
              setPole(false);
              setWyslano(false);
              void ocen(null);
            } else {
              setPole(true);
              setWyslano(false);
              void ocen(-1, komentarz);
            }
          }}
        >
          <Icon name="thumbs-down" size={14} />
        </button>
        {wiadomosc.ocena === 1 && <span className="asy-rate__thanks">{t.asyDziekiZaOcene}</span>}
      </div>
      {pole && wiadomosc.ocena === -1 && (
        <div className="asy-rate__comment">
          {wyslano ? (
            <span className="asy-rate__thanks">{t.asyDziekiZaKomentarz}</span>
          ) : (
            <>
              <textarea
                rows={2}
                maxLength={2000}
                value={komentarz}
                placeholder={t.asyCoBylo}
                onChange={(e) => setKomentarz(e.target.value)}
              />
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={busy || !komentarz.trim()}
                // "Thanks" only once the comment is really saved: on a failure the box stays for another try.
                onClick={() => void ocen(-1, komentarz).then((ok) => ok && setWyslano(true))}
              >
                {t.asyWyslijKomentarz}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

/** The photos of a sent question; a click opens the photo full size. */
const Miniatury: React.FC<{ lista?: Zdjecie[]; etykieta: string; onOtworz: (lista: Zdjecie[], i: number) => void }> = ({
  lista,
  etykieta,
  onOtworz,
}) =>
  lista && lista.length > 0 ? (
    <span className="asy-thumbs">
      {lista.map((z, i) => (
        <button
          key={z.id}
          type="button"
          className="asy-thumbs__btn"
          data-tip={etykieta.replace('{name}', z.nazwa)}
          aria-label={etykieta.replace('{name}', z.nazwa)}
          onClick={() => onOtworz(lista, i)}
        >
          <img src={z.url} alt="" draggable={false} />
        </button>
      ))}
    </span>
  ) : null;

const PomocWynik: React.FC<{ wynik: WynikPomocy; onNawiguj: (cel: CelLinku) => void }> = ({ wynik, onNawiguj }) => {
  const [otwarty, setOtwarty] = useState(false);
  const tresc = useMemo(
    () => modulPomocy(wynik.modulId)?.sekcje.find((s) => s.id === wynik.sekcjaId)?.tresc ?? wynik.fragment,
    [wynik],
  );
  return (
    <li className={`asy-help__item${otwarty ? ' is-open' : ''}`}>
      <button type="button" className="asy-help__head" onClick={() => setOtwarty((o) => !o)} aria-expanded={otwarty}>
        <Icon name="book" size={13} />
        <span className="asy-help__title">{wynik.sekcjaTytul}</span>
        <span className="asy-help__module">{wynik.modulTytul}</span>
        <Icon name={otwarty ? 'chevron-down' : 'chevron-right'} size={13} />
      </button>
      {otwarty && <TrescMarkdown tekst={tresc} onNawiguj={onNawiguj} />}
    </li>
  );
};

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------

const AsystentPanel: React.FC<Props> = ({ language, widok, zakladka, onNawiguj }) => {
  const t = translations[language];
  const tRef = useRef(t);
  tRef.current = t;
  const notify = useNotify();
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const stan = useAsystentStan();
  const otwarty = stan?.otwarty ?? false;

  const [tryb, setTryb] = useState<'czat' | 'rozmowy'>('czat');
  const [powiekszony, setPowiekszony] = useState(wczytajPowiekszenie);
  const przelaczPowiekszenie = () => {
    const nowy = !powiekszony;
    setPowiekszony(nowy);
    try {
      window.localStorage.setItem(KLUCZ_POWIEKSZENIA, nowy ? '1' : '0');
    } catch {
      // the choice then lasts until the app closes
    }
  };
  const [rozmowaId, setRozmowaId] = useState<number | null>(null);
  const [wiadomosci, setWiadomosci] = useState<AsystentWiadomosc[]>([]);
  const [rozmowy, setRozmowy] = useState<AsystentRozmowa[] | null>(null);
  const [szkic, setSzkic] = useState<Szkic | null>(null);
  const [pole, setPole] = useState('');
  const [zdjecia, setZdjecia] = useState<Zdjecie[]>([]);
  /** Thumbnails of photos sent in this session, by the saved message — the photos themselves are not stored. */
  const [zdjeciaWiadomosci, setZdjeciaWiadomosci] = useState<Record<number, Zdjecie[]>>({});
  const [przeciaganie, setPrzeciaganie] = useState(false);
  /** A sent photo open full size. */
  const [podglad, setPodglad] = useState<{ lista: Zdjecie[]; start: number } | null>(null);
  const otworzPodglad = useCallback((lista: Zdjecie[], start: number) => setPodglad({ lista, start }), []);
  const plikRef = useRef<HTMLInputElement | null>(null);
  const [limit, setLimit] = useState<AsystentLimitStan | null>(null);
  /** The month's limit is used up — the friendly notice. */
  const [limitNotka, setLimitNotka] = useState<string | null>(null);
  /** No connection for a moment — a quiet line, not an error. */
  const [notka, setNotka] = useState<string | null>(null);
  const [laduje, setLaduje] = useState(false);

  const aktywny = useRef<string | null>(null);
  const szkicRef = useRef<Szkic | null>(null);
  szkicRef.current = szkic;
  const przewijanie = useRef<HTMLDivElement | null>(null);
  const poleRef = useRef<HTMLTextAreaElement | null>(null);

  const nawiguj = useCallback((cel: CelLinku) => onNawiguj(cel), [onNawiguj]);

  // The answer's events. Subscribed for the panel's whole life, so an answer
  // keeps arriving while the panel is closed.
  useEffect(
    () =>
      window.electronAPI.onAsystentZdarzenie((z: AsystentZdarzenie) => {
        if (z.requestId !== aktywny.current) return;
        switch (z.typ) {
          case 'start':
            setRozmowaId(z.rozmowa.id);
            setWiadomosci((w) => [...w, z.pytanie]);
            if (szkicRef.current?.zdjecia.length) {
              const wyslane = szkicRef.current.zdjecia;
              setZdjeciaWiadomosci((m) => ({ ...m, [z.pytanie.id]: wyslane }));
            }
            setSzkic((s) => (s ? { ...s, zapisane: true } : s));
            setRozmowy((r) => (r ? [z.rozmowa, ...r.filter((x) => x.id !== z.rozmowa.id)] : r));
            break;
          case 'tekst':
            setSzkic((s) => (s ? { ...s, tekst: s.tekst + z.delta } : s));
            break;
          case 'sprawdzam':
            setSzkic((s) => (s ? { ...s, sprawdzenia: [...s.sprawdzenia, z.sprawdzenie] } : s));
            break;
          case 'koniec':
            aktywny.current = null;
            setWiadomosci((w) => [...w, z.wiadomosc]);
            setSzkic(null);
            setLimit(z.limit);
            break;
          case 'blad': {
            aktywny.current = null;
            const s = szkicRef.current;
            setSzkic(null);
            // The question never reached the conversation: back in the box, to send again.
            if (s && !s.zapisane) {
              setPole((p) => (p.trim() ? p : s.pytanie));
              setZdjecia((z) => (z.length ? z : s.zdjecia));
            }
            if (z.limit) setLimit(z.limit);
            if (z.kod === 'limit') setLimitNotka(z.komunikat);
            else if (z.kod === 'siec') setNotka(z.komunikat);
            else notifyRef.current.error(shownText(z.komunikat), tRef.current.asyBladTytul);
            break;
          }
        }
      }),
    [],
  );

  // The month's state, read again whenever it may have changed (the admin raised the limit, the
  // month rolled over); null and quietly nothing when it cannot be read.
  const odswiezLimit = useCallback(async (): Promise<AsystentLimitStan | null> => {
    try {
      const l = await window.electronAPI.asystentLimit();
      setLimit(l);
      setLimitNotka((n) => (l.wyczerpany ? (n ?? tRef.current.asyLimitWyczerpany) : null));
      return l;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!otwarty) return;
    void odswiezLimit();
    const naPowrot = () => void odswiezLimit();
    window.addEventListener('focus', naPowrot);
    return () => window.removeEventListener('focus', naPowrot);
  }, [otwarty, odswiezLimit]);

  // A question a view asked to type in ("Zapytaj asystenta o tę transakcję").
  const wpis = stan?.wpis;
  useEffect(() => {
    if (!wpis) return;
    setTryb('czat');
    setPole(wpis.tresc);
    requestAnimationFrame(() => {
      const el = poleRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }, [wpis]);

  // Focus the box on opening.
  useEffect(() => {
    if (otwarty && tryb === 'czat') requestAnimationFrame(() => poleRef.current?.focus());
  }, [otwarty, tryb]);

  // Follow the answer down while it is being written.
  useEffect(() => {
    const el = przewijanie.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [wiadomosci, szkic?.tekst, szkic?.sprawdzenia.length, szkic?.zapisane, limitNotka, tryb]);

  const wyczerpany = limit?.wyczerpany === true;

  const wyslij = async (tekst?: string) => {
    const tresc = (tekst ?? pole).trim().slice(0, MAX_PYTANIE);
    if ((!tresc && zdjecia.length === 0) || szkic || !stan) return;
    const doWyslania = zdjecia;
    if (wyczerpany) {
      // Used up when last read — read again before refusing; the main process checks for real anyway.
      const teraz = await odswiezLimit();
      if (!teraz || teraz.wyczerpany) {
        setLimitNotka((n) => n ?? t.asyLimitWyczerpany);
        return;
      }
    }
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    aktywny.current = requestId;
    setSzkic({ requestId, pytanie: tresc, zdjecia: doWyslania, tekst: '', sprawdzenia: [], zapisane: false });
    setPole('');
    setZdjecia([]);
    setNotka(null);
    setLimitNotka(null);
    try {
      await window.electronAPI.asystentZapytaj({
        requestId,
        rozmowaId,
        tresc,
        kontekst: { widok, zakladka, ekran: stan.ekran() },
        zdjecia: doWyslania.map(({ mime, dane }) => ({ mime, dane })),
      });
    } catch (err) {
      aktywny.current = null;
      setSzkic(null);
      setPole(tresc);
      setZdjecia(doWyslania);
      notify.error(ipcErrorMessage(err, t.asyBlad), t.asyBladTytul);
    }
  };

  const zatrzymaj = () => {
    if (szkic) void window.electronAPI.asystentZatrzymaj(szkic.requestId);
  };

  const nowaRozmowa = () => {
    if (szkic) return;
    setRozmowaId(null);
    setWiadomosci([]);
    setNotka(null);
    setTryb('czat');
  };

  const pokazRozmowy = async () => {
    setTryb('rozmowy');
    setLaduje(true);
    try {
      setRozmowy(await window.electronAPI.asystentRozmowy());
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.asyBlad), t.asyBladTytul);
      setTryb('czat');
    } finally {
      setLaduje(false);
    }
  };

  const otworzRozmowe = async (r: AsystentRozmowa) => {
    setLaduje(true);
    try {
      const lista = await window.electronAPI.asystentWiadomosci(r.id);
      setRozmowaId(r.id);
      setWiadomosci(lista);
      setNotka(null);
      setTryb('czat');
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.asyBlad), t.asyBladTytul);
    } finally {
      setLaduje(false);
    }
  };

  const usunRozmowe = async (r: AsystentRozmowa) => {
    const ok = await notify.confirm(t.asyUsunPytanie.replace('{title}', r.tytul), {
      danger: true,
      confirmLabel: t.asyUsun,
    });
    if (!ok) return;
    try {
      await window.electronAPI.asystentUsunRozmowe(r.id);
      setRozmowy((lista) => (lista ? lista.filter((x) => x.id !== r.id) : lista));
      if (rozmowaId === r.id) {
        setRozmowaId(null);
        setWiadomosci([]);
      }
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.asyBlad), t.asyBladTytul);
    }
  };

  const ocen = async (w: AsystentWiadomosc, ocena: 1 | -1 | null, komentarz?: string): Promise<boolean> => {
    try {
      const nowa = await window.electronAPI.asystentOcen(w.id, ocena, komentarz);
      setWiadomosci((lista) => lista.map((x) => (x.id === nowa.id ? nowa : x)));
      return true;
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.asyBlad), t.asyBladTytul);
      return false;
    }
  };

  // Free answers from the help, as the question is typed — no AI, no cost.
  const szukane = useDeferredValue(pole);
  const pomoc = useMemo(
    () => (szukane.trim().length >= 3 && !szkic ? szukajWPomocy(szukane, 3) : []),
    [szukane, szkic],
  );
  const [pomocZwinieta, setPomocZwinieta] = useState(false);
  useEffect(() => setPomocZwinieta(false), [szukane]);

  const [losowanie, setLosowanie] = useState(() => Math.floor(Math.random() * 1e9));
  const podpowiedzi = useMemo(() => podpowiedziWidoku(widok, language, losowanie), [widok, language, losowanie]);
  const pusto = wiadomosci.length === 0 && !szkic;
  const procent = limit && limit.limitUsd > 0 ? Math.min(1, limit.wydanoUsd / limit.limitUsd) : 0;
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';

  const dodajZdjecia = async (pliki: File[]) => {
    const obrazy = pliki.filter((f) => f.type.startsWith('image/'));
    if (obrazy.length === 0) return;
    const wolne = MAX_ZDJEC - zdjecia.length;
    if (obrazy.length > wolne) notify.info(t.asyZdjeciaLimit);
    for (const plik of obrazy.slice(0, Math.max(0, wolne))) {
      try {
        const z = await wczytajZdjecie(plik);
        setZdjecia((lista) => (lista.length < MAX_ZDJEC ? [...lista, z] : lista));
      } catch {
        notify.error(t.asyZdjecieBlad, t.asyBladTytul);
      }
    }
  };

  const onWklej = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pliki = Array.from(e.clipboardData.files);
    if (pliki.some((f) => f.type.startsWith('image/'))) {
      e.preventDefault();
      void dodajZdjecia(pliki);
    }
  };

  const onKlawisz = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void wyslij();
    }
  };

  return (
    <aside
      className={`asy-panel${otwarty ? ' is-open' : ''}${powiekszony ? ' is-large' : ''}`}
      aria-label={t.asyTytul}
      onKeyDown={(e) => {
        // The photo preview is drawn on the page body but is still a React child
        // of the panel: its Escape closes the preview only.
        if (e.key === 'Escape' && e.currentTarget.contains(e.target as Node)) stan?.ustawOtwarty(false);
      }}
      onDragOver={(e) => {
        if (tryb === 'czat' && Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          setPrzeciaganie(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPrzeciaganie(false);
      }}
      onDrop={(e) => {
        setPrzeciaganie(false);
        if (tryb !== 'czat') return;
        e.preventDefault();
        void dodajZdjecia(Array.from(e.dataTransfer.files));
      }}
    >
      {przeciaganie && <div className="asy-drop">{t.asyPrzeciagnij}</div>}
      <header className="asy-panel__head">
        <span className="asy-panel__avatar" aria-hidden="true">
          👾
        </span>
        <div className="asy-panel__titles">
          <strong>{t.asyTytul}</strong>
          <span>{szkic ? t.asyPisze : t.asyPodtytul}</span>
        </div>
        <div className="asy-panel__actions">
          <button
            type="button"
            className="asy-new-btn"
            onClick={nowaRozmowa}
            disabled={!!szkic}
            aria-label={t.asyNowaRozmowa}
          >
            <Icon name="plus" size={15} />
            <span>{t.asyNowaRozmowa}</span>
          </button>
          <button
            type="button"
            className={`asy-icon-btn${tryb === 'rozmowy' ? ' is-on' : ''}`}
            onClick={() => (tryb === 'rozmowy' ? setTryb('czat') : void pokazRozmowy())}
            disabled={!!szkic}
            data-tip={t.asyRozmowy}
            aria-label={t.asyRozmowy}
          >
            <Icon name="history" size={17} />
          </button>
          <button
            type="button"
            className="asy-icon-btn"
            onClick={przelaczPowiekszenie}
            data-tip={powiekszony ? t.asyPomniejsz : t.asyPowieksz}
            aria-label={powiekszony ? t.asyPomniejsz : t.asyPowieksz}
          >
            <Icon name={powiekszony ? 'minimize' : 'maximize'} size={17} />
          </button>
          <button
            type="button"
            className={`asy-icon-btn${stan?.ikonaWidoczna === false ? ' is-on' : ''}`}
            onClick={() => stan?.ustawIkonaWidoczna(stan.ikonaWidoczna === false)}
            data-tip={stan?.ikonaWidoczna === false ? t.asyPokazIkone : t.asyUkryjIkone}
            aria-label={stan?.ikonaWidoczna === false ? t.asyPokazIkone : t.asyUkryjIkone}
          >
            <Icon name={stan?.ikonaWidoczna === false ? 'eye' : 'eye-off'} size={17} />
          </button>
          <button
            type="button"
            className="asy-icon-btn"
            onClick={() => stan?.ustawOtwarty(false)}
            data-tip={t.close}
            aria-label={t.close}
          >
            <Icon name="x" size={17} />
          </button>
        </div>
      </header>

      {tryb === 'rozmowy' ? (
        <div className="asy-panel__body asy-convs">
          <div className="asy-convs__head">
            <strong>{t.asyTwojeRozmowy}</strong>
            <span>{t.asyRozmowyPrywatne}</span>
          </div>
          {laduje && !rozmowy ? (
            <div className="asy-muted">{t.asyLaduje}</div>
          ) : !rozmowy || rozmowy.length === 0 ? (
            <div className="asy-muted">{t.asyBrakRozmow}</div>
          ) : (
            <ul className="asy-convs__list">
              {rozmowy.map((r) => (
                <li key={r.id} className={r.id === rozmowaId ? 'is-current' : ''}>
                  <button type="button" className="asy-convs__open" onClick={() => void otworzRozmowe(r)} disabled={laduje}>
                    <span className="asy-convs__title">{r.tytul}</span>
                    <span className="asy-convs__date">
                      {new Date(r.updatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="asy-icon-btn asy-icon-btn--danger"
                    onClick={() => void usunRozmowe(r)}
                    data-tip={t.asyUsunRozmowe}
                    aria-label={t.asyUsunRozmowe}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="asy-panel__body" ref={przewijanie}>
          {pusto && (
            <div className="asy-hello">
              <span className="asy-hello__mascot" aria-hidden="true">
                👾
              </span>
              <TrescMarkdown tekst={t.asyPowitanie} onNawiguj={nawiguj} />
              {!wyczerpany && (
                <div className="asy-hello__chips">
                  {podpowiedzi.map((p) => (
                    <button key={p} type="button" className="asy-chip" onClick={() => void wyslij(p)}>
                      {p}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="asy-chip asy-chip--more"
                    onClick={() => setLosowanie(Math.floor(Math.random() * 1e9))}
                  >
                    <Icon name="refresh" size={13} /> {t.asyInnePomysly}
                  </button>
                </div>
              )}
            </div>
          )}

          {wiadomosci.map((w) =>
            w.rola === 'user' ? (
              <div key={w.id} className="asy-msg asy-msg--user">
                <div className="asy-bubble">
                  <Miniatury lista={zdjeciaWiadomosci[w.id]} etykieta={t.zadImgOpen} onOtworz={otworzPodglad} />
                  {w.tresc}
                </div>
              </div>
            ) : (
              <div key={w.id} className="asy-msg asy-msg--bot">
                <span className="asy-msg__avatar" aria-hidden="true">
                  👾
                </span>
                <div className="asy-msg__col">
                  <div className="asy-bubble">
                    <TrescMarkdown tekst={w.tresc} onNawiguj={nawiguj} />
                  </div>
                  <Sprawdzenia lista={w.sprawdzenia} label={t.asySprawdzilem} />
                  {w.nieWiem && <div className="asy-dontknow">{t.asyNieWiemZgloszone}</div>}
                  <Ocena wiadomosc={w} language={language} onOcen={(o, k) => ocen(w, o, k)} />
                </div>
              </div>
            ),
          )}

          {szkic && (
            <>
              {!szkic.zapisane && (
                <div className="asy-msg asy-msg--user">
                  <div className="asy-bubble">
                    <Miniatury lista={szkic.zdjecia} etykieta={t.zadImgOpen} onOtworz={otworzPodglad} />
                    {szkic.pytanie}
                  </div>
                </div>
              )}
              <div className="asy-msg asy-msg--bot">
                <span className="asy-msg__avatar asy-msg__avatar--busy" aria-hidden="true">
                  👾
                </span>
                <div className="asy-msg__col">
                  <div className="asy-bubble">
                    {szkic.tekst ? (
                      <TrescMarkdown tekst={szkic.tekst} onNawiguj={nawiguj} />
                    ) : (
                      <span className="asy-typing" aria-label={t.asyPisze}>
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                  </div>
                  <Sprawdzenia lista={szkic.sprawdzenia} label={t.asySprawdzam} />
                </div>
              </div>
            </>
          )}

          {limitNotka && (
            <div className="asy-limit-card">
              <span className="asy-limit-card__emoji" aria-hidden="true">
                👾💤
              </span>
              <TrescMarkdown tekst={limitNotka} onNawiguj={nawiguj} />
            </div>
          )}
        </div>
      )}

      {tryb === 'czat' && (
        <footer className="asy-panel__foot">
          {pomoc.length > 0 && (
            <div className="asy-help">
              <button
                type="button"
                className="asy-help__toggle"
                onClick={() => setPomocZwinieta((z) => !z)}
                aria-expanded={!pomocZwinieta}
              >
                <Icon name="book" size={13} />
                {t.asyZPomocy}
                <span className="asy-help__free">{t.asyBezAi}</span>
                <Icon name={pomocZwinieta ? 'chevron-right' : 'chevron-down'} size={13} />
              </button>
              {!pomocZwinieta && (
                <ul className="asy-help__list">
                  {pomoc.map((w) => (
                    <PomocWynik key={`${w.modulId}#${w.sekcjaId}`} wynik={w} onNawiguj={nawiguj} />
                  ))}
                </ul>
              )}
            </div>
          )}
          {notka && <div className="asy-note">{notka}</div>}
          {zdjecia.length > 0 && (
            <div className="asy-attach-row">
              {zdjecia.map((z) => (
                <span key={z.id} className="asy-attach">
                  <img src={z.url} alt="" />
                  <button
                    type="button"
                    className="asy-attach__x"
                    onClick={() => setZdjecia((lista) => lista.filter((x) => x.id !== z.id))}
                    data-tip={t.asyUsunZdjecie}
                    aria-label={t.asyUsunZdjecie}
                  >
                    <Icon name="x" size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="asy-input">
            <input
              ref={plikRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void dodajZdjecia(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="asy-attach-btn"
              onClick={() => plikRef.current?.click()}
              disabled={!!szkic || zdjecia.length >= MAX_ZDJEC}
              data-tip={t.asyDodajZdjecie}
              aria-label={t.asyDodajZdjecie}
            >
              <Icon name="image" size={18} />
            </button>
            <textarea
              ref={poleRef}
              rows={2}
              value={pole}
              maxLength={MAX_PYTANIE}
              placeholder={wyczerpany ? t.asyPlaceholderLimit : t.asyPlaceholder}
              onChange={(e) => setPole(e.target.value)}
              onKeyDown={onKlawisz}
              onPaste={onWklej}
            />
            {szkic ? (
              <button
                type="button"
                className="asy-send asy-send--stop"
                onClick={zatrzymaj}
                data-tip={t.asyZatrzymaj}
                aria-label={t.asyZatrzymaj}
              >
                <Icon name="square" size={15} />
              </button>
            ) : (
              <button
                type="button"
                className="asy-send"
                onClick={() => void wyslij()}
                disabled={!pole.trim() && zdjecia.length === 0}
                data-tip={t.asyWyslij}
                aria-label={t.asyWyslij}
              >
                <Icon name="send" size={16} />
              </button>
            )}
          </div>
          {limit && (wyczerpany || procent >= PROG_OSTRZEZENIA) && (
            <div className={`asy-meter${wyczerpany ? ' is-out' : ''}`}>
              <span className="asy-meter__bar">
                <span style={{ width: `${Math.round(procent * 100)}%` }} />
              </span>
              {t.asyLimitBiura.replace('{pct}', String(Math.round(procent * 100)))}
            </div>
          )}
        </footer>
      )}
      {podglad && (
        <ImageLightbox images={podglad.lista} startIndex={podglad.start} t={t} onClose={() => setPodglad(null)} />
      )}
    </aside>
  );
};

export default AsystentPanel;
