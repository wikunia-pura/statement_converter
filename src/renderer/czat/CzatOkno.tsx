import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AppUser } from '../../shared/types';
import { personLabel } from '../../shared/app-users';
import { inniWRozmowie, nazwaRozmowy, odbiorcy } from '../../shared/czat';
import { translations, Language } from '../translations';
import Icon from '../components/Icon';
import type { MentionEditorHandle, MentionValue } from '../components/MentionEditor';
import { Spinner } from '../components/Loader';
import { useCzat } from './CzatContext';
import CzatAwatar from './CzatAwatar';
import CzatGrupa from './CzatGrupa';
import CzatLista from './CzatLista';
import CzatRozmowaOkno, { PUSTY_SZKIC, type CzatWysylane } from './CzatRozmowaOkno';
import type { CzatDoWyslania } from './CzatPliki';
import { obecnoscOsoby, opisObecnosci, useObecnosc } from './useObecnosc';

/** Where this computer remembers that the window is enlarged. */
const KLUCZ_POWIEKSZENIA = 'czat.powiekszony';
const BEZ_PLIKOW: CzatDoWyslania[] = [];

function wczytajPowiekszenie(): boolean {
  try {
    return window.localStorage.getItem(KLUCZ_POWIEKSZENIA) === '1';
  } catch {
    return false;
  }
}

/** The chat window: the list of conversations, one of them, or a group's name and people. */
const CzatOkno: React.FC<{ language: Language; userEmail: string }> = ({ language, userEmail }) => {
  const t = translations[language];
  const czat = useCzat();
  const otwarty = czat?.otwarty ?? false;
  const rozmowaId = czat?.rozmowaId ?? null;
  const ikonaWidoczna = czat?.ikonaWidoczna ?? true;
  const rozmowa = czat?.rozmowy?.find((r) => r.id === rozmowaId) ?? null;
  const [osoby, setOsoby] = useState<AppUser[]>([]);
  const obecni = useObecnosc(otwarty);
  /** The group form: a new group, or the one on screen. */
  const [grupa, setGrupa] = useState<'nowa' | 'zmien' | null>(null);
  /** Unsent texts by conversation. */
  const [szkice, setSzkice] = useState<Record<number, MentionValue>>({});
  /** Unsent files by conversation. */
  const [doWyslania, setDoWyslania] = useState<Record<number, CzatDoWyslania[]>>({});
  /** Messages on their way, by conversation. */
  const [wysylane, setWysylane] = useState<Record<number, CzatWysylane | undefined>>({});
  /** The message field of each conversation: a send that fails puts its text back into the one on screen. */
  const pola = useRef<Record<number, ReturnType<typeof React.createRef<MentionEditorHandle>>>>({});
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
  const okno = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!otwarty) return;
    // Names and colours may have changed since the last opening.
    window.electronAPI
      .getAppUsers()
      .then(setOsoby)
      .catch(() => undefined); // mailboxes are shown instead
  }, [otwarty]);

  // The form belongs to the conversation it was opened from.
  useEffect(() => setGrupa(null), [rozmowaId]);

  // A conversation takes the focus to its field; the list has none, and Escape must reach the window.
  const naLiscie = rozmowaId === null && grupa === null;
  useEffect(() => {
    if (otwarty && naLiscie) okno.current?.focus();
  }, [otwarty, naLiscie]);

  const setSzkic = useCallback((id: number, zmien: (teraz: MentionValue) => MentionValue) => {
    setSzkice((prev) => ({ ...prev, [id]: zmien(prev[id] ?? PUSTY_SZKIC) }));
  }, []);

  const setPliki = useCallback((id: number, zmien: (teraz: CzatDoWyslania[]) => CzatDoWyslania[]) => {
    setDoWyslania((prev) => ({ ...prev, [id]: zmien(prev[id] ?? BEZ_PLIKOW) }));
  }, []);

  const formularz = grupa === 'nowa' || (grupa === 'zmien' && rozmowa !== null);
  const wroc = () => {
    if (grupa) setGrupa(null);
    else czat?.otworzRozmowe(null);
  };

  let tytul = t.czatTytul;
  let opis = t.czatPodtytul;
  /** The whole of what the line under the title only begins to say. */
  let opisTip: string | undefined;
  let awatar: React.ReactNode = <CzatAwatar ikona="messages" />;
  if (grupa === 'nowa') {
    tytul = t.czatNowaGrupa;
    opis = t.czatKtoWGrupie;
    awatar = <CzatAwatar ikona="users" />;
  } else if (rozmowa) {
    const inni = inniWRozmowie(rozmowa, userEmail, osoby);
    if (rozmowa.rodzaj === 'ogolny') {
      tytul = t.czatOgolny;
      opis = t.czatOgolnyOpis;
      awatar = <CzatAwatar ikona="biuro" />;
    } else {
      tytul = nazwaRozmowy(rozmowa, userEmail, osoby) ?? t.czatGrupaPusta;
      opis = rozmowa.rodzaj === 'osoba' ? t.czatOsobaOpis : [...inni.map(personLabel), t.czatTy].join(', ');
      awatar = <CzatAwatar ikona="users" />;
    }
    if (rozmowa.rodzaj === 'osoba') {
      const o = obecnoscOsoby(obecni, inni[0]?.email);
      const obecnosc = o && { stan: o.stan, opis: opisObecnosci(o, t, language) };
      awatar = <CzatAwatar osoba={inni[0]} obecnosc={obecnosc} />;
      opisTip = obecnosc && `${obecnosc.opis}\n${opis}`;
      opis = obecnosc?.opis ?? opis;
    } else {
      const wszyscy = odbiorcy(rozmowa, userEmail, osoby);
      const przyKomputerze = wszyscy.filter((os) => obecnoscOsoby(obecni, os.email)?.stan === 'jest');
      opisTip = opis;
      if (obecni.size > 0 && wszyscy.length > 0) {
        const kto = przyKomputerze.map(personLabel).join(', ') || t.czatNikt;
        opisTip = `${opis}\n${t.czatPrzyKomputerze}: ${kto}`;
        opis = `${t.czatPrzyKomputerzeIle.replace('{n}', String(przyKomputerze.length)).replace('{m}', String(wszyscy.length))} · ${opis}`;
      }
    }
  }

  return (
    <aside
      ref={okno}
      tabIndex={-1}
      className={`czat-okno${otwarty ? ' is-open' : ''}${powiekszony ? ' is-large' : ''}`}
      aria-label={t.czatTytul}
      aria-hidden={!otwarty}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !e.currentTarget.contains(e.target as Node)) return;
        e.stopPropagation();
        if (grupa) setGrupa(null);
        else czat?.zamknij();
      }}
    >
      <header className="czat-okno__head">
        {!naLiscie && (
          <button type="button" className="czat-btn" onClick={wroc} data-tip={t.czatWroc} aria-label={t.czatWroc}>
            <Icon name="chevron-left" size={18} />
          </button>
        )}
        {awatar}
        <div className="czat-okno__tytuly">
          <strong>{tytul}</strong>
          <span data-tip={opisTip}>{opis}</span>
        </div>
        {naLiscie && (
          <button
            type="button"
            className="czat-btn"
            onClick={() => setGrupa('nowa')}
            data-tip={t.czatNowaGrupa}
            aria-label={t.czatNowaGrupa}
          >
            <Icon name="user-plus" size={17} />
          </button>
        )}
        {rozmowa?.rodzaj === 'grupa' && grupa === null && (
          <button
            type="button"
            className="czat-btn"
            onClick={() => setGrupa('zmien')}
            data-tip={t.czatUstawieniaGrupy}
            aria-label={t.czatUstawieniaGrupy}
          >
            <Icon name="edit" size={16} />
          </button>
        )}
        <button
          type="button"
          className="czat-btn"
          onClick={przelaczPowiekszenie}
          data-tip={powiekszony ? t.czatPomniejsz : t.czatPowieksz}
          aria-label={powiekszony ? t.czatPomniejsz : t.czatPowieksz}
        >
          <Icon name={powiekszony ? 'minimize' : 'maximize'} size={16} />
        </button>
        <button
          type="button"
          className="czat-btn"
          onClick={() => czat?.ustawIkonaWidoczna(!ikonaWidoczna)}
          data-tip={ikonaWidoczna ? t.czatUkryjIkone : t.czatPokazIkone}
          aria-label={ikonaWidoczna ? t.czatUkryjIkone : t.czatPokazIkone}
        >
          <Icon name={ikonaWidoczna ? 'eye-off' : 'eye'} size={16} />
        </button>
        <button
          type="button"
          className="czat-btn"
          onClick={() => czat?.zamknij()}
          data-tip={t.czatZamknij}
          aria-label={t.czatZamknij}
        >
          <Icon name="x" size={18} />
        </button>
      </header>

      {formularz ? (
        <CzatGrupa
          key={grupa}
          language={language}
          userEmail={userEmail}
          osoby={osoby}
          rozmowa={grupa === 'zmien' ? rozmowa : null}
          onGotowe={() => setGrupa(null)}
        />
      ) : rozmowaId === null ? (
        <CzatLista language={language} userEmail={userEmail} osoby={osoby} obecni={obecni} />
      ) : rozmowa ? (
        <CzatRozmowaOkno
          key={rozmowa.id}
          language={language}
          userEmail={userEmail}
          rozmowa={rozmowa}
          osoby={osoby}
          szkic={szkice[rozmowa.id] ?? PUSTY_SZKIC}
          setSzkic={(zmien) => setSzkic(rozmowa.id, zmien)}
          pliki={doWyslania[rozmowa.id] ?? BEZ_PLIKOW}
          setPliki={(zmien) => setPliki(rozmowa.id, zmien)}
          pole={(pola.current[rozmowa.id] ??= React.createRef<MentionEditorHandle>())}
          wysylane={wysylane[rozmowa.id]}
          setWysylane={(stan) => setWysylane((prev) => ({ ...prev, [rozmowa.id]: stan }))}
        />
      ) : (
        <div className="czat-pusto">
          <Spinner />
        </div>
      )}
    </aside>
  );
};

export default CzatOkno;
