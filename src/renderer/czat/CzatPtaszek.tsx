import React from 'react';
import { personLabel } from '../../shared/app-users';
import type { CzatPrzeczytali } from '../../shared/czat';
import Icon from '../components/Icon';
import type { Language, translations } from '../translations';

type Teksty = (typeof translations)[Language];

/** In words: "Read" / "Sent" between two people, a count where there are more. */
export function opisOdczytu({ przeczytali, nie }: CzatPrzeczytali, para: boolean, t: Teksty): string | null {
  const wszyscy = przeczytali.length + nie.length;
  if (wszyscy === 0) return null; // nobody to read it
  if (nie.length === 0) return para ? t.czatOdczytana : t.czatOdczytaliWszyscy;
  if (przeczytali.length === 0) return t.czatNieodczytana;
  return t.czatOdczytaliIle.replace('{n}', String(przeczytali.length)).replace('{m}', String(wszyscy));
}

/** The tick by one's own message: one = nobody has read it, two = somebody, two in colour = everybody. */
const CzatPtaszek: React.FC<{ odczytana: CzatPrzeczytali; para: boolean; t: Teksty }> = ({ odczytana, para, t }) => {
  const opis = opisOdczytu(odczytana, para, t);
  if (opis === null) return null;
  const { przeczytali, nie } = odczytana;
  const imiona = (osoby: CzatPrzeczytali['nie']) => osoby.map(personLabel).join(', ');
  const tip = para
    ? opis
    : [
        przeczytali.length > 0 && `${t.czatOdczytali}: ${imiona(przeczytali)}`,
        nie.length > 0 && `${t.czatJeszczeNie}: ${imiona(nie)}`,
      ]
        .filter(Boolean)
        .join('\n');
  return (
    <span className={`czat-ptaszek${nie.length === 0 ? ' is-wszyscy' : ''}`} data-tip={tip} role="img" aria-label={tip}>
      <Icon name={przeczytali.length > 0 ? 'check-double' : 'check'} size={14} />
    </span>
  );
};

export default CzatPtaszek;
