import React, { useEffect, useRef, useState } from 'react';
import { translations, Language } from '../translations';
import { FileEntry } from '../../shared/types';
import Converter from '../views/Converter';
import ModalDismiss, { ModalHeader } from './Modal';
import { ConversionSessionProvider, useConversionSession } from '../conversionSession';
import { useStableCallback } from '../hooks/useStableCallback';
import { KonwersjaPasek } from '../konwersja/KonwersjaPasek';
import { zglosSkonwertowano, zglosZwinieto, type KonwersjaDoOtwarcia } from '../konwersja/zdarzenia';

interface ConversionModalProps {
  language: Language;
  title: string;
  entries: FileEntry[];
  /** Without it the files arrive already recognised. */
  dropFor?: KonwersjaDoOtwarcia['dropFor'];
  /** Where the user is; when it changes, work in progress goes to the bar. */
  miejsce: string;
  zwiniete: boolean;
  setZwiniete: (zwiniete: boolean) => void;
  /** Kept current for the owner: what replacing this dialog would lose. */
  stan: React.MutableRefObject<StanKonwersji>;
  /** `converted` — at least one file finished; `wTle` — it had been minimized before. */
  onClose: (converted: boolean, wTle: boolean) => void;
}

/** `trwa` — files are being converted or wait for a review; `niedokonczona` — some failed or were never converted. */
export type StanKonwersji = 'trwa' | 'niedokonczona' | null;

/**
 * The Converter, over the dashboard: the statements the folder scan pinned —
 * one file, one community's, or several communities' at once — open here
 * already recognised, and are converted without leaving the Pulpit. The
 * review screen opens full-screen above it, as in the Converter, and closing
 * it comes back to this list.
 *
 * Opened without files and with `dropFor`, it starts on a drop zone — the
 * statement is brought by hand — and turns into this list once it is dropped.
 *
 * The review can be minimized to a bar in the corner (`KonwersjaPasek`): the
 * whole dialog is then hidden, not removed, so every decision stays in it.
 *
 * The list is its own, not the Converter tab's: what was being converted
 * there stays where it was.
 */
const ConversionModal: React.FC<ConversionModalProps> = (props) => {
  const [files, setFiles] = useState<FileEntry[]>(props.entries);
  return (
    // Its own run: a batch going on in the Converter tab is not this one.
    <ConversionSessionProvider files={files} setFiles={setFiles} language={props.language}>
      <OknoKonwersji {...props} files={files} setFiles={setFiles} />
    </ConversionSessionProvider>
  );
};

const OknoKonwersji: React.FC<ConversionModalProps & {
  files: FileEntry[];
  setFiles: React.Dispatch<React.SetStateAction<FileEntry[]>>;
}> = ({ language, title, entries, dropFor, miejsce, zwiniete, setZwiniete, stan, onClose, files, setFiles }) => {
  const t = translations[language];
  const { running } = useConversionSession();
  const [selectedBank, setSelectedBank] = useState<number | null>(
    entries.find((e) => e.bankId != null)?.bankId ?? dropFor?.bankId ?? null,
  );
  // Not the files alone: between two of a batch none is being processed for a moment.
  const busy = running || files.some((f) => f.status === 'processing');
  const done = files.filter((f) => f.status === 'success').length;
  const failed = files.filter((f) => f.status === 'error').length;
  const finished = done + failed;
  const bylaZwinieta = useRef(false);
  if (zwiniete) bylaZwinieta.current = true;

  const niedokonczona = done < files.length;
  useEffect(() => {
    stan.current = busy ? 'trwa' : niedokonczona ? 'niedokonczona' : null;
    return () => {
      stan.current = null;
    };
  }, [busy, niedokonczona, stan]);

  const close = () => {
    if (busy) return; // a conversion in flight would lose its result
    onClose(finished > 0, bylaZwinieta.current);
  };

  const zwin = () => {
    setZwiniete(true);
    zglosZwinieto();
  };

  // Behind the bar nobody closes the dialog, so the views hear of each finished file at once.
  const zgloszone = useRef(0);
  useEffect(() => {
    // A file run again is out of the count until it finishes, and then it is news again.
    zgloszone.current = Math.min(zgloszone.current, finished);
    if (!zwiniete || finished <= zgloszone.current) return;
    zgloszone.current = finished;
    zglosSkonwertowano({ wTle: true });
  }, [zwiniete, finished]);

  // Moving elsewhere (Alt+←, a notification, a link) must not cost the decisions made so far.
  const naZmianeMiejsca = useStableCallback(() => {
    if (zwiniete) return;
    if (busy) zwin();
    else close();
  });
  const poprzednieMiejsce = useRef(miejsce);
  useEffect(() => {
    if (poprzednieMiejsce.current === miejsce) return;
    poprzednieMiejsce.current = miejsce;
    naZmianeMiejsca();
  }, [miejsce, naZmianeMiejsca]);

  return (
    <>
      {/* No close on a click beside it: the list is the work in progress, and a
          stray click must not throw it away. The X and Escape close it.
          Minimized, it also gives up its class: the corner icons and the chat
          step under any `.modal-overlay` there is, hidden or not. */}
      <div
        className={zwiniete ? undefined : `modal-overlay${bylaZwinieta.current ? ' is-przywrocone' : ''}`}
        hidden={zwiniete}
      >
        <div className="modal conv-modal">
          {!busy && !zwiniete && <ModalDismiss onClose={close} ariaLabel={t.close} />}
          <ModalHeader
            icon="zap"
            title={title}
            subtitle={
              files.length === 0
                ? undefined
                : t.ksConvModalProgress.replace('{done}', String(done)).replace('{total}', String(files.length))
            }
          />
          <div className="conv-modal__body">
            <Converter
              language={language}
              files={files}
              setFiles={setFiles}
              selectedBank={selectedBank}
              setSelectedBank={setSelectedBank}
              embedded
              dropForAdresId={dropFor?.adresId}
              dropForMonthKey={dropFor?.monthKey}
              reviewMinimized={zwiniete}
              onMinimizeReview={zwin}
            />
          </div>
        </div>
      </div>
      {zwiniete && (
        <KonwersjaPasek
          language={language}
          busy={busy}
          failed={failed > 0}
          done={done}
          total={files.length}
          onRozwin={() => setZwiniete(false)}
        />
      )}
    </>
  );
};

export default ConversionModal;
