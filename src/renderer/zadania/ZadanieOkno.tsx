import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AppUser, Spotkanie, Zadanie, ZadanieKomentarz } from '../../shared/types';
import { translations, Language } from '../translations';
import Icon from '../components/Icon';
import { useNotify } from '../components/Notifications';
import { pollWhileVisible } from '../hooks/pollWhileVisible';
import { markSeenComment } from '../zadaniaSeen';
import { ZadanieTresc, ZadanieZnaczki } from './ZadanieTresc';
import { jestPrzyAplikacji, nowszaWersja } from './przeczytane';
import { naOdswiezZadanie, naPokazZadanie, naTablice, zglosPrzeczytane, zglosRozmowe } from './zdarzenia';
import './zadanie-okno.css';

/** Where this computer remembers that the window is enlarged. */
const KLUCZ_POWIEKSZENIA = 'zadanieOkno.powiekszone';
/** The task is re-read while its window is open, as its comments are. */
const ODSWIEZANIE_MS = 30_000;

function wczytajPowiekszenie(): boolean {
  try {
    return window.localStorage.getItem(KLUCZ_POWIEKSZENIA) === '1';
  } catch {
    return false;
  }
}

interface Props {
  language: Language;
  userEmail: string;
  /** The task's form, on the board. */
  onEdit: (zadanieId: number) => void;
  onOpenSpotkanie: (spotkanie: Spotkanie) => void;
}

/**
 * One task in a window over every view, like the chat's: it stays, comments and
 * all, while the user works elsewhere. One at a time — another task takes its place.
 */
export const ZadanieOknoWarstwa: React.FC<Props> = (props) => {
  const t = translations[props.language];
  const notify = useNotify();
  const [zadanie, setZadanie] = useState<Zadanie | null>(null);
  const [zwiniete, setZwiniete] = useState(false);
  const okno = useRef<HTMLElement>(null);
  const zadanieRef = useRef(zadanie);
  zadanieRef.current = zadanie;

  /** A comment typed but not sent would go with the window: ask first. */
  const moznaPorzucic = async (): Promise<boolean> => {
    if (!okno.current?.querySelector('.zad-editor')?.textContent?.trim()) return true;
    return notify.confirm(t.zadOknoSzkic, { confirmLabel: t.zadOknoSzkicPorzuc, danger: true });
  };
  const moznaPorzucicRef = useRef(moznaPorzucic);
  moznaPorzucicRef.current = moznaPorzucic;

  useEffect(
    () =>
      naPokazZadanie((nowe) => {
        void (async () => {
          const inne = zadanieRef.current !== null && zadanieRef.current.id !== nowe.id;
          if (inne && !(await moznaPorzucicRef.current())) return;
          // A card already in the window may be fresher there than on the board.
          setZadanie((teraz) => (teraz?.id === nowe.id ? nowszaWersja(teraz, nowe) : nowe));
          setZwiniete(false);
          // After the dialog it was opened from is gone, so Escape reaches the window.
          window.setTimeout(() => okno.current?.focus(), 0);
        })();
      }),
    [],
  );

  if (!zadanie) return null;
  return (
    <ZadanieOkno
      key={zadanie.id}
      {...props}
      ref={okno}
      zadanie={zadanie}
      onZadanie={setZadanie}
      zwiniete={zwiniete}
      setZwiniete={setZwiniete}
      onClose={() => void moznaPorzucic().then((tak) => tak && setZadanie(null))}
    />
  );
};

interface OknoProps extends Props {
  zadanie: Zadanie;
  /** The task as it is now — read again, or changed on the board. */
  onZadanie: React.Dispatch<React.SetStateAction<Zadanie | null>>;
  zwiniete: boolean;
  setZwiniete: (zwiniete: boolean) => void;
  onClose: () => void;
}

const ZadanieOkno = React.forwardRef<HTMLElement, OknoProps>(
  (
    { language, userEmail, zadanie: z, onZadanie, zwiniete, setZwiniete, onClose, onEdit, onOpenSpotkanie },
    ref,
  ) => {
    const t = translations[language];
    const [users, setUsers] = useState<AppUser[]>([]);
    const [spotkanie, setSpotkanie] = useState<Spotkanie | undefined>();
    const [usuniete, setUsuniete] = useState(false);
    const [komentarze, setKomentarze] = useState<ZadanieKomentarz[] | null>(null);
    const [powiekszone, setPowiekszone] = useState(wczytajPowiekszenie);
    const duze = powiekszone && !zwiniete;

    const przelaczPowiekszenie = () => {
      const nowe = !powiekszone;
      setPowiekszone(nowe);
      try {
        window.localStorage.setItem(KLUCZ_POWIEKSZENIA, nowe ? '1' : '0');
      } catch {
        // the choice then lasts until the app closes
      }
    };

    // Only an answer about the task still in the window counts.
    const podmien = useCallback(
      (swieze: Zadanie) => onZadanie((teraz) => (teraz?.id === swieze.id ? swieze : teraz)),
      [onZadanie],
    );

    useEffect(() => {
      let koniec = false;
      let numer = 0;
      const wczytaj = async () => {
        const moj = ++numer;
        try {
          const swieze = await window.electronAPI.getZadanie(z.id);
          if (koniec || moj !== numer) return;
          setUsuniete(swieze === null);
          if (swieze) podmien(swieze);
        } catch {
          // Offline for a moment: what was read stays on screen until the next try.
        }
      };
      void wczytaj();
      const stop = pollWhileVisible(() => void wczytaj(), ODSWIEZANIE_MS);
      const offOdswiez = naOdswiezZadanie(() => void wczytaj());
      const offTablica = naTablice((zadania) => {
        const karta = zadania.find((x) => x.id === z.id);
        if (!karta) {
          if (zadania.length > 0) void wczytaj();
          return;
        }
        // The board's list may be older than what the window has read itself.
        onZadanie((teraz) => (teraz?.id === karta.id ? nowszaWersja(teraz, karta) : teraz));
      });
      return () => {
        koniec = true;
        stop();
        offOdswiez();
        offTablica();
      };
    }, [z.id, onZadanie, podmien]);

    useEffect(() => {
      window.electronAPI
        .getAppUsers()
        .then(setUsers)
        .catch(() => undefined); // mailboxes are shown instead
    }, []);

    useEffect(() => {
      setSpotkanie(undefined);
      if (z.spotkanieId === null) return;
      let koniec = false;
      window.electronAPI
        .getSpotkania()
        .then((lista) => {
          if (!koniec) setSpotkanie(lista.find((s) => s.id === z.spotkanieId));
        })
        .catch(() => undefined); // the task is then shown without its meeting
      return () => {
        koniec = true;
      };
    }, [z.spotkanieId]);

    // The board's card follows the conversation, only when it was read again: on
    // a mere collapse this list may already be older than the board's.
    useEffect(() => {
      if (komentarze) zglosRozmowe({ zadanieId: z.id, komentarze });
    }, [komentarze, z.id]);

    /** Last sign of the person in the app (a click opened the window), and whether a comment waits for the next one. */
    const ruch = useRef(Date.now());
    const czekaNaRuch = useRef(false);
    // The window stays open for hours, so being on screen is not enough: behind a
    // collapsed window, or with nobody at the app, nothing counts as read.
    const oznaczPrzeczytane = useCallback(() => {
      const ostatni = komentarze?.[komentarze.length - 1];
      const jest = jestPrzyAplikacji(document.hasFocus(), ruch.current, Date.now());
      czekaNaRuch.current = ostatni !== undefined && !zwiniete && !jest;
      if (!ostatni || zwiniete || !jest) return;
      markSeenComment(userEmail, z.id, ostatni.id);
      zglosPrzeczytane({ zadanieId: z.id, komentarzId: ostatni.id });
    }, [komentarze, zwiniete, userEmail, z.id]);
    useEffect(oznaczPrzeczytane, [oznaczPrzeczytane]);
    useEffect(() => {
      const naRuch = () => {
        ruch.current = Date.now();
        if (czekaNaRuch.current) oznaczPrzeczytane();
      };
      const znaki = ['focus', 'pointermove', 'pointerdown', 'wheel', 'keydown'] as const;
      for (const znak of znaki) window.addEventListener(znak, naRuch, { capture: true, passive: true });
      return () => {
        for (const znak of znaki) window.removeEventListener(znak, naRuch, { capture: true });
      };
    }, [oznaczPrzeczytane]);

    return (
      <aside
        ref={ref}
        tabIndex={-1}
        className={`zad-okno${duze ? ' is-large' : ''}${zwiniete ? ' is-collapsed' : ''}`}
        aria-label={`${t.zadOknoTytul}: ${z.tytul}`}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !e.currentTarget.contains(e.target as Node)) return;
          e.stopPropagation();
          onClose();
        }}
      >
        <header className="zad-okno__head">
          <button
            type="button"
            className="zad-okno__pasek"
            onClick={() => setZwiniete(!zwiniete)}
            aria-expanded={!zwiniete}
            data-tip={zwiniete ? t.zadOknoRozwin : t.zadOknoZwin}
          >
            <span className="czat-ikona">
              <Icon name="clipboard" size={15} />
            </span>
            <span className="zad-okno__nazwa">{zwiniete ? z.tytul : t.zadOknoTytul}</span>
            <Icon name="chevron-down" size={16} className="zad-okno__strzalka" />
          </button>
          {!zwiniete && (
            <button
              type="button"
              className="czat-btn"
              onClick={przelaczPowiekszenie}
              data-tip={powiekszone ? t.czatPomniejsz : t.czatPowieksz}
              aria-label={powiekszone ? t.czatPomniejsz : t.czatPowieksz}
            >
              <Icon name={powiekszone ? 'minimize' : 'maximize'} size={16} />
            </button>
          )}
          <button
            type="button"
            className="czat-btn"
            onClick={onClose}
            data-tip={t.zadOknoZamknij}
            aria-label={t.zadOknoZamknij}
          >
            <Icon name="x" size={18} />
          </button>
        </header>

        {/* Hidden, not removed, when collapsed: a half-typed comment stays. */}
        <div className="zad-okno__tresc" hidden={zwiniete}>
          <div className="zad-okno__tytul">
            <strong>{z.tytul}</strong>
            <div className="zad-okno__meta">
              <ZadanieZnaczki zadanie={z} t={t} />
              {!usuniete && (
                <button type="button" className="button button-small button-subtle" onClick={() => onEdit(z.id)}>
                  <Icon name="edit" size={13} /> {t.edit}
                </button>
              )}
            </div>
          </div>
          {usuniete ? (
            <div className="callout callout--warning">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">{t.zadOknoUsuniete}</div>
            </div>
          ) : (
            <ZadanieTresc
              language={language}
              zadanie={z}
              spotkanie={spotkanie}
              onOpenSpotkanie={onOpenSpotkanie}
              users={users}
              userEmail={userEmail}
              onCommentsChange={(_, lista) => setKomentarze(lista)}
            />
          )}
        </div>
      </aside>
    );
  },
);
ZadanieOkno.displayName = 'ZadanieOkno';
