import React from 'react';
import Icon from '../components/Icon';
import { useConversionSession } from '../conversionSession';
import { translations, Language } from '../translations';
import '../zadania/zadanie-okno.css';
import './konwersja.css';

/**
 * The minimized conversion: a bar dressed as the collapsed task window. No X —
 * closing would throw the decisions away, so that is done on the screen itself.
 */
export const KonwersjaPasek: React.FC<{
  language: Language;
  busy: boolean;
  failed: boolean;
  done: number;
  total: number;
  onRozwin: () => void;
}> = ({ language, busy, failed, done, total, onRozwin }) => {
  const t = translations[language];
  const { reviewData } = useConversionSession();
  const nazwa = reviewData
    ? t.konwPasekAkceptacja.replace('{nazwa}', () => reviewData.adresName || reviewData.fileName)
    : (busy ? t.konwPasekTrwa : failed ? t.konwPasekBlad : t.konwPasekGotowa)
        .replace('{done}', String(done))
        .replace('{total}', String(total));
  return (
    <aside className="konw-pasek" aria-label={nazwa}>
      <button
        type="button"
        className="zad-okno__pasek"
        onClick={onRozwin}
        aria-expanded={false}
        data-tip={reviewData ? t.konwPasekWroc : t.zadOknoRozwin}
      >
        <span className="czat-ikona">
          <Icon name={reviewData ? 'check-circle' : failed && !busy ? 'alert-triangle' : 'zap'} size={15} />
        </span>
        <span className="zad-okno__nazwa">{nazwa}</span>
        <Icon name="chevron-down" size={16} className="konw-pasek__strzalka" />
      </button>
    </aside>
  );
};
