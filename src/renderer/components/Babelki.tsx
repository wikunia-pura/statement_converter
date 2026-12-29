import React from 'react';
import { translations, Language } from '../translations';
import { useAsystent } from '../asystent/AsystentContext';
import { useCzat } from '../czat/CzatContext';
import Icon from './Icon';
import { useNotify } from './Notifications';

/** One floating icon, with the X that puts it away on its corner. */
const Babel: React.FC<{
  className: string;
  opis: string;
  /** What the X does, as its hint. */
  ukryjOpis: string;
  onOtworz: () => void;
  onUkryj: () => void;
  children: React.ReactNode;
}> = ({ className, opis, ukryjOpis, onOtworz, onUkryj, children }) => (
  <div className="babel">
    <button type="button" className={`babel__btn ${className}`} onClick={onOtworz} data-tip={opis} aria-label={opis}>
      {children}
    </button>
    <button type="button" className="babel__x" onClick={onUkryj} data-tip={ukryjOpis} aria-label={ukryjOpis}>
      <Icon name="x" size={13} />
    </button>
  </div>
);

/**
 * The floating icons in the bottom-right corner: the office chat and, in the very
 * corner, Pan Funky. Both step aside while either window is open — the windows open
 * in the same place. Each can be put away with its X; the button with the eye in
 * its window brings it back, and the sidebar entry stays either way.
 */
const Babelki: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const notify = useNotify();
  const asystent = useAsystent();
  const czat = useCzat();
  const nowe = czat?.nieprzeczytane ?? 0;

  const ukryj = (ustaw: (widoczna: boolean) => void, komunikat: string) => {
    ustaw(false);
    notify.info(komunikat, { akcja: { label: t.babelCofnij, onClick: () => ustaw(true) } });
  };

  return (
    <div className={`babelki${asystent?.otwarty || czat?.otwarty ? ' is-hidden' : ''}`}>
      {czat?.ikonaWidoczna && (
        <Babel
          className="czat-fab"
          opis={nowe > 0 ? t.czatNavTipNowe.replace('{n}', String(nowe)) : t.czatNavTip}
          ukryjOpis={t.czatUkryjIkone}
          onOtworz={czat.przelacz}
          onUkryj={() => ukryj(czat.ustawIkonaWidoczna, t.czatIkonaUkryta)}
        >
          <Icon name="messages" size={26} />
          {nowe > 0 && <span className="czat-fab__ile">{nowe > 99 ? '99+' : nowe}</span>}
        </Babel>
      )}
      {asystent?.ikonaWidoczna && (
        <Babel
          className="asy-fab"
          opis={t.asyFabTip}
          ukryjOpis={t.asyUkryjIkone}
          onOtworz={asystent.przelacz}
          onUkryj={() => ukryj(asystent.ustawIkonaWidoczna, t.asyIkonaUkryta)}
        >
          <span className="asy-fab__icon" aria-hidden="true">
            👾
          </span>
          <span className="asy-fab__spark" aria-hidden="true">
            ✨
          </span>
        </Babel>
      )}
    </div>
  );
};

export default Babelki;
