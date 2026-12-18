import React from 'react';
import { translations, Language } from '../translations';
import { useAsystent } from './AsystentContext';

/**
 * The floating 👾 chat icon in the bottom-right corner that opens the assistant
 * from anywhere. It steps aside while the panel is open (the panel has its own
 * close) and can be hidden for good from the panel's header.
 */
const AsystentFab: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const asystent = useAsystent();
  if (!asystent || !asystent.ikonaWidoczna) return null;
  return (
    <button
      type="button"
      className={`asy-fab${asystent.otwarty ? ' is-hidden' : ''}`}
      onClick={asystent.przelacz}
      data-tip={t.asyFabTip}
      aria-label={t.asyTytul}
      tabIndex={asystent.otwarty ? -1 : 0}
    >
      <span className="asy-fab__icon" aria-hidden="true">
        👾
      </span>
      <span className="asy-fab__spark" aria-hidden="true">
        ✨
      </span>
    </button>
  );
};

export default AsystentFab;
