import React, { useState } from 'react';
import type { AppUser, CzatRozmowa } from '../../shared/types';
import { comparePeople, personLabel, type NamedPerson } from '../../shared/app-users';
import { CZAT_NAZWA_MAX, inniWRozmowie, kluczOsoby } from '../../shared/czat';
import { translations, Language } from '../translations';
import { ipcErrorMessage } from '../ipcError';
import { useNotify } from '../components/Notifications';
import { useCzat } from './CzatContext';
import CzatAwatar from './CzatAwatar';

interface Props {
  language: Language;
  userEmail: string;
  osoby: AppUser[];
  /** The group being changed; null = a new one. */
  rozmowa: CzatRozmowa | null;
  onGotowe: () => void;
}

/** A group's name and people — for a new one and for one there is. */
const CzatGrupa: React.FC<Props> = ({ language, userEmail, osoby, rozmowa, onGotowe }) => {
  const t = translations[language];
  const notify = useNotify();
  const czat = useCzat();
  // Who was in when the form opened: only the differences are sent.
  const [byli] = useState(() => new Set(rozmowa ? inniWRozmowie(rozmowa, userEmail, []).map((o) => o.email) : []));
  const [wybrani, setWybrani] = useState<ReadonlySet<string>>(byli);
  const [nazwaByla] = useState(rozmowa?.nazwa ?? '');
  const [nazwa, setNazwa] = useState(nazwaByla);
  const [zapisuje, setZapisuje] = useState(false);
  const [opuszcza, setOpuszcza] = useState(false);

  const konta = osoby.filter((o) => o.email.trim() !== '' && kluczOsoby(o.email) !== kluczOsoby(userEmail));
  // Somebody whose account is gone may still be in the group — and can be taken off it.
  const znane = new Set(konta.map((o) => kluczOsoby(o.email)));
  const doWyboru: NamedPerson[] = [...konta, ...[...byli].filter((e) => !znane.has(e)).map((email) => ({ email }))].sort(
    comparePeople,
  );

  const przelacz = (email: string) =>
    setWybrani((prev) => {
      const next = new Set(prev);
      if (!next.delete(email)) next.add(email);
      return next;
    });

  const zapisz = async () => {
    if (zapisuje || wybrani.size === 0) return;
    setZapisuje(true);
    try {
      const id = await window.electronAPI.czatGrupa({
        id: rozmowa?.id ?? null,
        // Untouched is not sent, so a rename made meanwhile by somebody else stays.
        nazwa: rozmowa && nazwa.trim() === nazwaByla ? null : nazwa.trim(),
        dodaj: [...wybrani].filter((e) => !byli.has(e)),
        usun: [...byli].filter((e) => !wybrani.has(e)),
      });
      await czat?.odswiez();
      czat?.otworzRozmowe(id);
      onGotowe();
    } catch (err) {
      setZapisuje(false);
      notify.error(ipcErrorMessage(err, t.czatBladGrupy));
    }
  };

  const opusc = async () => {
    if (!rozmowa || zapisuje) return;
    setZapisuje(true);
    try {
      await window.electronAPI.czatOpusc(rozmowa.id);
      czat?.otworzRozmowe(null);
      onGotowe();
    } catch (err) {
      setZapisuje(false);
      setOpuszcza(false);
      notify.error(ipcErrorMessage(err, t.czatBladOpuszczania));
    }
  };

  return (
    <form
      className="czat-grupa"
      onSubmit={(e) => {
        e.preventDefault();
        void zapisz();
      }}
    >
      <div className="czat-grupa__nazwa">
        <input
          type="text"
          value={nazwa}
          maxLength={CZAT_NAZWA_MAX}
          placeholder={t.czatNazwaGrupy}
          aria-label={t.czatNazwaGrupy}
          onChange={(e) => setNazwa(e.target.value)}
          autoFocus
        />
      </div>
      <div className="czat-spis" role="group" aria-label={t.czatKtoWGrupie}>
        <div className="czat-spis__tytul">{t.czatKtoWGrupie}</div>
        {doWyboru.map((o) => {
          const email = kluczOsoby(o.email);
          return (
            <label key={email} className="czat-pozycja">
              <input type="checkbox" checked={wybrani.has(email)} onChange={() => przelacz(email)} />
              <CzatAwatar osoba={o} />
              <span className="czat-pozycja__nazwa">{personLabel(o)}</span>
            </label>
          );
        })}
      </div>
      <div className="czat-grupa__stopka">
        {rozmowa &&
          (opuszcza ? (
            <span className="czat-wpis__potwierdz">
              <button type="button" className="is-danger" onClick={() => void opusc()} disabled={zapisuje}>
                {t.czatOpuscTak}
              </button>
              <button type="button" onClick={() => setOpuszcza(false)}>
                {t.cancel}
              </button>
            </span>
          ) : (
            <span className="czat-wpis__potwierdz">
              <button type="button" onClick={() => setOpuszcza(true)}>
                {t.czatOpusc}
              </button>
            </span>
          ))}
        <button type="submit" className="button button-small button-primary" disabled={zapisuje || wybrani.size === 0}>
          {rozmowa ? t.czatZapiszGrupe : t.czatUtworzGrupe}
        </button>
      </div>
    </form>
  );
};

export default CzatGrupa;
