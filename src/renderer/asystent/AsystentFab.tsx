import React from 'react';
import maskotka from '../assets/asystent-maskotka.png';
import { translations, Language } from '../translations';
import { useAsystent } from './AsystentContext';

/**
 * The floating mascot in the bottom-right corner — the llama and the cat from
 * the logo — that opens the assistant from anywhere. It steps aside while the
 * panel is open (the panel has its own close).
 */
const AsystentFab: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const asystent = useAsystent();
  if (!asystent) return null;
  return (
    <button
      type="button"
      className={`asy-fab${asystent.otwarty ? ' is-hidden' : ''}`}
      onClick={asystent.przelacz}
      data-tip={t.asyFabTip}
      aria-label={t.asyTytul}
      tabIndex={asystent.otwarty ? -1 : 0}
    >
      <img src={maskotka} alt="" draggable={false} />
      <span className="asy-fab__spark" aria-hidden="true">
        ✨
      </span>
    </button>
  );
};

export default AsystentFab;
