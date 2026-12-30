import React, { useEffect, useRef, useState } from 'react';
import ConversionModal, { type StanKonwersji } from '../components/ConversionModal';
import ErrorBoundary from '../components/ErrorBoundary';
import { useNotify } from '../components/Notifications';
import { useStableCallback } from '../hooks/useStableCallback';
import { translations, Language } from '../translations';
import { naOtworzKonwersje, zglosSkonwertowano, type KonwersjaDoOtwarcia } from './zdarzenia';

/**
 * The conversion dialog over every view. It belongs to the app, not to
 * Księgowania: the decisions of a review are nowhere but on its screen, so it
 * has to outlast the view while the user looks something up elsewhere. One at a
 * time — another one waits until this one's files are finished.
 */
export const KonwersjaWarstwa: React.FC<{
  language: Language;
  /** Where the user is (view and tab); moving elsewhere puts a running conversion on its bar. */
  miejsce: string;
}> = ({ language, miejsce }) => {
  const t = translations[language];
  const notify = useNotify();
  const [otwarta, setOtwarta] = useState<{ nr: number; konwersja: KonwersjaDoOtwarcia } | null>(null);
  const [zwiniete, setZwiniete] = useState(false);
  const stan = useRef<StanKonwersji>(null);

  const otworz = useStableCallback((konwersja: KonwersjaDoOtwarcia) => {
    setZwiniete(false);
    if (otwarta && stan.current) {
      notify.info(stan.current === 'trwa' ? t.konwNajpierwDokoncz : t.konwNajpierwZamknij);
      return;
    }
    setOtwarta({ nr: (otwarta?.nr ?? 0) + 1, konwersja });
  });
  useEffect(() => naOtworzKonwersje(otworz), [otworz]);

  if (!otwarta) return null;
  return (
    // Inside the layer, so a crash of the dialog leaves the listener above able to open the next one.
    <ErrorBoundary key={otwarta.nr} language={language} onClose={() => setOtwarta(null)}>
      <ConversionModal
        language={language}
        title={otwarta.konwersja.title}
        entries={otwarta.konwersja.entries}
        dropFor={otwarta.konwersja.dropFor}
        miejsce={miejsce}
        zwiniete={zwiniete}
        setZwiniete={setZwiniete}
        stan={stan}
        onClose={(converted, wTle) => {
          setOtwarta(null);
          if (converted) zglosSkonwertowano({ wTle });
        }}
      />
    </ErrorBoundary>
  );
};
