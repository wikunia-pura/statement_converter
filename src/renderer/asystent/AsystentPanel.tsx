import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import maskotka from '../assets/asystent-maskotka.png';
import Icon from '../components/Icon';
import { useNotify } from '../components/Notifications';
import { ipcErrorMessage, shownText } from '../ipcError';
import { translations, Language } from '../translations';
import { modulPomocy, szukajWPomocy, type WynikPomocy } from '../../shared/asystent/pomoc';
import { parsujMarkdown, type Blok, type CelLinku, type Wstawka } from '../../shared/asystent/markdown';
import {
  MAX_PYTANIE,
  type AsystentLimitStan,
  type AsystentRozmowa,
  type AsystentSprawdzenie,
  type AsystentWiadomosc,
  type AsystentZdarzenie,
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
interface Szkic {
  requestId: string;
  pytanie: string;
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

const Wstawki: React.FC<{ wstawki: Wstawka[]; onNawiguj: (cel: CelLinku) => void }> = ({ wstawki, onNawiguj }) => (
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
          return (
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

export const TrescMarkdown: React.FC<{ tekst: string; onNawiguj: (cel: CelLinku) => void }> = ({ tekst, onNawiguj }) => {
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
  onOcen: (ocena: 1 | -1 | null, komentarz?: string) => Promise<void>;
}> = ({ wiadomosc, language, onOcen }) => {
  const t = translations[language];
  const [komentarz, setKomentarz] = useState(wiadomosc.ocenaKomentarz);
  const [pole, setPole] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wyslano, setWyslano] = useState(false);

  const ocen = async (ocena: 1 | -1 | null, tekst?: string) => {
    setBusy(true);
    try {
      await onOcen(ocena, tekst);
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
                onClick={() => void ocen(-1, komentarz).then(() => setWyslano(true))}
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
  const [rozmowaId, setRozmowaId] = useState<number | null>(null);
  const [wiadomosci, setWiadomosci] = useState<AsystentWiadomosc[]>([]);
  const [rozmowy, setRozmowy] = useState<AsystentRozmowa[] | null>(null);
  const [szkic, setSzkic] = useState<Szkic | null>(null);
  const [pole, setPole] = useState('');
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
            if (s && !s.zapisane) setPole((p) => (p.trim() ? p : s.pytanie));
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
    if (!tresc || szkic || !stan) return;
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
    setSzkic({ requestId, pytanie: tresc, tekst: '', sprawdzenia: [], zapisane: false });
    setPole('');
    setNotka(null);
    setLimitNotka(null);
    try {
      await window.electronAPI.asystentZapytaj({
        requestId,
        rozmowaId,
        tresc,
        kontekst: { widok, zakladka, ekran: stan.ekran() },
      });
    } catch (err) {
      aktywny.current = null;
      setSzkic(null);
      setPole(tresc);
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

  const ocen = async (w: AsystentWiadomosc, ocena: 1 | -1 | null, komentarz?: string) => {
    try {
      const nowa = await window.electronAPI.asystentOcen(w.id, ocena, komentarz);
      setWiadomosci((lista) => lista.map((x) => (x.id === nowa.id ? nowa : x)));
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.asyBlad), t.asyBladTytul);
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

  const podpowiedzi = podpowiedziWidoku(widok, language);
  const pusto = wiadomosci.length === 0 && !szkic;
  const procent = limit && limit.limitUsd > 0 ? Math.min(1, limit.wydanoUsd / limit.limitUsd) : 0;
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';

  const onKlawisz = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void wyslij();
    }
  };

  return (
    <aside
      className={`asy-panel${otwarty ? ' is-open' : ''}`}
      aria-label={t.asyTytul}
      onKeyDown={(e) => {
        if (e.key === 'Escape') stan?.ustawOtwarty(false);
      }}
    >
      <header className="asy-panel__head">
        <img src={maskotka} alt="" className="asy-panel__avatar" />
        <div className="asy-panel__titles">
          <strong>{t.asyTytul}</strong>
          <span>{szkic ? t.asyPisze : t.asyPodtytul}</span>
        </div>
        <div className="asy-panel__actions">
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
            onClick={nowaRozmowa}
            disabled={!!szkic}
            data-tip={t.asyNowaRozmowa}
            aria-label={t.asyNowaRozmowa}
          >
            <Icon name="plus" size={17} />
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
              <img src={maskotka} alt="" className="asy-hello__mascot" />
              <TrescMarkdown tekst={t.asyPowitanie} onNawiguj={nawiguj} />
              {!wyczerpany && (
                <div className="asy-hello__chips">
                  {podpowiedzi.map((p) => (
                    <button key={p} type="button" className="asy-chip" onClick={() => void wyslij(p)}>
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {wiadomosci.map((w) =>
            w.rola === 'user' ? (
              <div key={w.id} className="asy-msg asy-msg--user">
                <div className="asy-bubble">{w.tresc}</div>
              </div>
            ) : (
              <div key={w.id} className="asy-msg asy-msg--bot">
                <img src={maskotka} alt="" className="asy-msg__avatar" />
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
                  <div className="asy-bubble">{szkic.pytanie}</div>
                </div>
              )}
              <div className="asy-msg asy-msg--bot">
                <img src={maskotka} alt="" className="asy-msg__avatar asy-msg__avatar--busy" />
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
                🦙💤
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
          <div className="asy-input">
            <textarea
              ref={poleRef}
              rows={2}
              value={pole}
              maxLength={MAX_PYTANIE}
              placeholder={wyczerpany ? t.asyPlaceholderLimit : t.asyPlaceholder}
              onChange={(e) => setPole(e.target.value)}
              onKeyDown={onKlawisz}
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
                disabled={!pole.trim()}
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
    </aside>
  );
};

export default AsystentPanel;
