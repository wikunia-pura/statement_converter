import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { Language } from '../translations';
import type { CelLinku } from '../../shared/asystent/markdown';
import { useAsystent } from './AsystentContext';

// The panel (and the knowledge base it searches) loads on the first opening.
const AsystentPanel = lazy(() => import('./AsystentPanel'));

/**
 * The assistant's panel over every view, once it has been opened — kept mounted
 * after that, so an answer keeps arriving and the conversation stays while the
 * panel is closed. The floating mascot is in components/Babelki.
 */
export const AsystentWarstwa: React.FC<{
  language: Language;
  widok: string;
  zakladka?: string;
  onNawiguj: (cel: CelLinku) => void;
}> = ({ language, widok, zakladka, onNawiguj }) => {
  const asystent = useAsystent();
  const [zaladowany, setZaladowany] = useState(false);
  const otwarty = asystent?.otwarty ?? false;
  useEffect(() => {
    if (otwarty) setZaladowany(true);
  }, [otwarty]);

  return (
    zaladowany && (
      <Suspense fallback={null}>
        <AsystentPanel language={language} widok={widok} zakladka={zakladka} onNawiguj={onNawiguj} />
      </Suspense>
    )
  );
};

/** The sidebar's entry: opens and closes the panel rather than going to a view. */
export const AsystentNavItem: React.FC<{
  label: string;
  title?: string;
}> = ({ label, title }) => {
  const asystent = useAsystent();
  return (
    <div
      className={`nav-item nav-item--asystent${asystent?.otwarty ? ' active' : ''}`}
      onClick={() => asystent?.przelacz()}
      data-tip={title ?? label}
      aria-label={label}
      role="button"
      aria-pressed={asystent?.otwarty ?? false}
    >
      <span className="asy-emoji" aria-hidden="true">
        👾
      </span>
      <span className="nav-label">{label}</span>
    </div>
  );
};
