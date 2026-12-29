import React, { useMemo, useState } from 'react';
import type { AppUser, CzatRozmowa } from '../../shared/types';
import { greetingName, personLabel, type NamedPerson } from '../../shared/app-users';
import { inniWRozmowie, kluczOsoby, listaCzatu, nazwaRozmowy } from '../../shared/czat';
import { translations, Language } from '../translations';
import { ipcErrorMessage } from '../ipcError';
import { Spinner } from '../components/Loader';
import { useNotify } from '../components/Notifications';
import { useCzat } from './CzatContext';
import CzatAwatar from './CzatAwatar';
import { obecnoscOsoby, opisObecnosci, type Obecni } from './useObecnosc';

/** The channel, the conversations and the people one can write to — one click each. */
const CzatLista: React.FC<{ language: Language; userEmail: string; osoby: AppUser[]; obecni: Obecni }> = ({
  language,
  userEmail,
  osoby,
  obecni,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const czat = useCzat();
  const [otwiera, setOtwiera] = useState(false);
  const wszystkie = czat?.rozmowy ?? null;
  const lista = useMemo(() => wszystkie && listaCzatu(wszystkie, userEmail, osoby), [wszystkie, userEmail, osoby]);

  if (!czat || !lista) {
    return <div className="czat-pusto">{czat?.blad ? t.czatBladWczytania : <Spinner />}</div>;
  }

  const napiszDo = async (osoba: AppUser) => {
    setOtwiera(true);
    try {
      const id = await window.electronAPI.czatZOsoba(osoba.email);
      await czat.odswiez();
      czat.otworzRozmowe(id);
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.czatBladRozmowy));
    } finally {
      setOtwiera(false);
    }
  };

  const locale = language === 'en' ? 'en-GB' : 'pl-PL';
  const kiedy = (iso: string) => {
    const data = new Date(iso);
    return data.toDateString() === new Date().toDateString()
      ? data.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
      : data.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  };
  const kto = (email: string) => {
    if (kluczOsoby(email) === kluczOsoby(userEmail)) return t.czatTy;
    return greetingName(osoby.find((o) => kluczOsoby(o.email) === kluczOsoby(email)) ?? { email });
  };
  const awatarOsoby = (osoba: NamedPerson | undefined) => {
    const o = obecnoscOsoby(obecni, osoba?.email);
    return <CzatAwatar osoba={osoba} obecnosc={o && { stan: o.stan, opis: opisObecnosci(o, t, language) }} />;
  };
  const awatar = (r: CzatRozmowa) =>
    r.rodzaj === 'osoba' ? (
      awatarOsoby(inniWRozmowie(r, userEmail, osoby)[0])
    ) : (
      <CzatAwatar ikona={r.rodzaj === 'ogolny' ? 'biuro' : 'users'} />
    );

  return (
    <div className="czat-spis">
      {lista.rozmowy.map((r) => (
        <button
          key={r.id}
          type="button"
          className={`czat-pozycja${r.nieprzeczytane > 0 ? ' is-nowe' : ''}`}
          onClick={() => czat.otworzRozmowe(r.id)}
        >
          {awatar(r)}
          <span className="czat-pozycja__srodek">
            <span className="czat-pozycja__wiersz">
              <span className="czat-pozycja__nazwa">
                {r.rodzaj === 'ogolny' ? t.czatOgolny : (nazwaRozmowy(r, userEmail, osoby) ?? t.czatGrupaPusta)}
              </span>
              {r.nieprzeczytane > 0 && <span className="czat-kropka" role="img" aria-label={t.czatNieprzeczytane} />}
              {r.ostatnia && <time dateTime={r.ostatnia.createdAt}>{kiedy(r.ostatnia.createdAt)}</time>}
            </span>
            <span className="czat-pozycja__wiersz">
              <span className="czat-pozycja__tresc">
                {r.ostatnia ? `${kto(r.ostatnia.autorEmail)}: ${r.ostatnia.tresc}` : t.czatBezWiadomosci}
              </span>
            </span>
          </span>
        </button>
      ))}
      {lista.osoby.length > 0 && <div className="czat-spis__tytul">{t.czatOsoby}</div>}
      {lista.osoby.map((o) => (
        <button
          key={o.id}
          type="button"
          className="czat-pozycja"
          onClick={() => void napiszDo(o)}
          disabled={otwiera}
        >
          {awatarOsoby(o)}
          <span className="czat-pozycja__nazwa">{personLabel(o)}</span>
        </button>
      ))}
    </div>
  );
};

export default CzatLista;
