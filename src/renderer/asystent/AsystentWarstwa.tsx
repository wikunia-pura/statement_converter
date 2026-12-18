import React, { Suspense, lazy, useEffect, useState } from 'react';
import Icon from '../components/Icon';
import type { Language } from '../translations';
import type { CelLinku } from '../../shared/asystent/markdown';
import { useAsystent } from './AsystentContext';
import AsystentFab from './AsystentFab';

// The panel (and the knowledge base it searches) loads on the first opening.
const AsystentPanel = lazy(() => import('./AsystentPanel'));

/**
 * The assistant on top of every view: the floating mascot, and the panel once
 * it has been opened — kept mounted after that, so an answer keeps arriving
 * and the conversation stays while the panel is closed.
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
    <>
      <AsystentFab language={language} />
      {zaladowany && (
        <Suspense fallback={null}>
          <AsystentPanel language={language} widok={widok} zakladka={zakladka} onNawiguj={onNawiguj} />
        </Suspense>
      )}
    </>
  );
};

/** The sidebar's entry: opens and closes the panel rather than going to a view. */
export const AsystentNavItem: React.FC<{
  icon: React.ComponentProps<typeof Icon>['name'];
  label: string;
  title?: string;
}> = ({ icon, label, title }) => {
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
      <Icon name={icon} />
      <span className="nav-label">{label}</span>
    </div>
  );
};
