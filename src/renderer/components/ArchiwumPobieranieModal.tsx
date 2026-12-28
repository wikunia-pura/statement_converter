import React, { useEffect, useRef, useState } from 'react';
import { ArchiwumPobieranieZdarzenie } from '../../shared/types';
import { formatBytes } from '../../shared/zadania';
import { translations, Language } from '../translations';
import { useNotify } from './Notifications';
import ModalDismiss, { ModalFooter, ModalHeader } from './Modal';
import Icon from './Icon';

interface Props {
  language: Language;
}

/** A small file opens before this — no window flashing up and away. */
const POKAZ_PO_MS = 300;

/**
 * "Otwórz" on a file this computer does not have: its cloud copy coming down
 * (main/archiwum.ts, in the background process), with the progress and a way
 * to stop it. Mounted once in App; the 27 places that open a file know nothing
 * of it. When it fails it says so here — a connection gone is a quiet note, any
 * other failure the app's error dialog — and "Otwórz" then reports nothing more.
 * Its layer sits over the views' own modals (a file is often opened from one)
 * and under the error dialogs.
 */
const ArchiwumPobieranieModal: React.FC<Props> = ({ language }) => {
  const t = translations[language];
  const notify = useNotify();
  const [biezace, setBiezace] = useState<ArchiwumPobieranieZdarzenie | null>(null);
  const [widoczne, setWidoczne] = useState(false);
  const widoczneRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const biezaceId = useRef<string | null>(null);
  // The latest labels and notifier, read by the one subscription below.
  const tRef = useRef(t);
  tRef.current = t;
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    const unsubscribe = window.electronAPI.onArchiwumPobieranie((z) => {
      if (z.etap === 'start' || z.etap === 'postep') {
        if (z.etap === 'start') {
          biezaceId.current = z.id;
          if (timer.current) clearTimeout(timer.current);
          widoczneRef.current = false;
          timer.current = setTimeout(() => {
            widoczneRef.current = true;
            setWidoczne(true);
          }, POKAZ_PO_MS);
        }
        if (biezaceId.current === z.id) setBiezace(z);
        return;
      }
      // Saved in Downloads: always said, with the name it got there. A copy only
      // read by the app is said when it was too quick for the window to show.
      if (z.etap === 'gotowe' && (z.doPobranych || (biezaceId.current === z.id && !widoczneRef.current))) {
        const tt = tRef.current;
        const tekst = z.tymczasowa ? tt.archDlTemp : z.doPobranych ? tt.archDlSaved : tt.archDlRead;
        notifyRef.current.info(tekst.replace('{name}', z.nazwa));
      }
      if (biezaceId.current === z.id) {
        biezaceId.current = null;
        widoczneRef.current = false;
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        setWidoczne(false);
        setBiezace(null);
      }
      if (z.etap === 'blad') {
        const tt = tRef.current;
        if (z.przejsciowy) notifyRef.current.info(tt.archDlOffline.replace('{name}', z.nazwa));
        else notifyRef.current.error(tt.archDlFailed.replace('{name}', z.nazwa));
      }
    });
    return () => {
      unsubscribe();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  if (!biezace || !widoczne) return null;

  const anuluj = () => void window.electronAPI.archiwumAnulujPobieranie(biezace.id);
  const procent = biezace.razem > 0 ? Math.min(100, Math.round((biezace.pobrane / biezace.razem) * 100)) : 0;

  return (
    <div className="modal-overlay modal-overlay--archiwum">
      <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={anuluj} ariaLabel={t.cancel} />
        <ModalHeader icon="download" title={t.archDlTitle} subtitle={biezace.nazwa} />
        <div className="modal-body">
          <div className="callout callout--muted">
            <Icon name="info" size={16} />
            <div className="callout__body">{biezace.doPobranych ? t.archDlIntro : t.archDlIntroRead}</div>
          </div>
          <div
            className="conversion-progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={procent}
            aria-label={t.archDlTitle}
          >
            <div className="conversion-progress-bar-fill" style={{ width: `${procent}%` }} />
            <span className="conversion-progress-bar-text">
              {biezace.razem > 0
                ? t.archDlProgress
                    .replace('{done}', formatBytes(biezace.pobrane))
                    .replace('{total}', formatBytes(biezace.razem))
                    .replace('{percent}', String(procent))
                : formatBytes(biezace.pobrane)}
            </span>
          </div>
        </div>
        <ModalFooter onCancel={anuluj} cancelLabel={t.cancel} autoFocus="cancel" />
      </div>
    </div>
  );
};

export default ArchiwumPobieranieModal;
