import React, { useEffect, useState } from 'react';
import { translations, Language } from '../translations';
import Icon from '../components/Icon';
import { useCzat } from './CzatContext';
import CzatOkno from './CzatOkno';

/** The chat window over every view — kept mounted after the first opening, so a half-typed message stays. */
export const CzatWarstwa: React.FC<{ language: Language; userEmail: string }> = ({ language, userEmail }) => {
  const otwarty = useCzat()?.otwarty ?? false;
  const [zaladowany, setZaladowany] = useState(false);
  useEffect(() => {
    if (otwarty) setZaladowany(true);
  }, [otwarty]);
  return zaladowany ? <CzatOkno language={language} userEmail={userEmail} /> : null;
};

/** The sidebar's entry under Pan Funky: opens and closes the window rather than going to a view. */
export const CzatNavItem: React.FC<{ language: Language; label: string }> = ({ language, label }) => {
  const t = translations[language];
  const czat = useCzat();
  const nowe = czat?.nieprzeczytane ?? 0;
  const opis = nowe > 0 ? t.czatNavTipNowe.replace('{n}', String(nowe)) : t.czatNavTip;
  return (
    <div
      className={`nav-item${czat?.otwarty ? ' active' : ''}`}
      onClick={() => czat?.przelacz()}
      data-tip={opis}
      aria-label={nowe > 0 ? opis : label}
      role="button"
      aria-pressed={czat?.otwarty ?? false}
    >
      <Icon name="messages" />
      <span className="nav-label">{label}</span>
      {nowe > 0 && <span className="nav-dot nav-dot--red" aria-hidden="true" />}
    </div>
  );
};
