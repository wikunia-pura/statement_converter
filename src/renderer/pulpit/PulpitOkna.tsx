import React, { useEffect, useState } from 'react';
import type { PocztaWiadomosc } from '../../shared/poczta';
import type { AppUser, Spotkanie, Zadanie, ZadanieInput } from '../../shared/types';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import { NoteEditor } from '../components/PostingNotes';
import { useNotify } from '../components/Notifications';
import { ipcErrorMessage, isIpcError } from '../ipcError';
import { translations, type Language } from '../translations';
import { ZadanieFormModal, ZadaniePreviewModal } from '../views/Zadania';
import { SpotkanieKartaModal } from '../views/Kalendarz';
import Poczta from '../views/Poczta';
import Ksiegowania from '../views/Ksiegowania';
import { monthLabel, type BookingFilter } from '../../shared/bookings';
import { naZwinieto } from '../konwersja/zdarzenia';
import { useStableCallback } from '../hooks/useStableCallback';

/**
 * The windows the Pulpit opens over itself — a task, a meeting, a mail, a
 * note. Loaded only when one is opened, so the first screen of the app does
 * not wait for the code of Zadania, Kalendarz and Poczta.
 */
export type PulpitOkno =
  | { rodzaj: 'zadanie'; zadanie: Zadanie; edycja?: boolean }
  | { rodzaj: 'spotkanie'; spotkanieId: number }
  | { rodzaj: 'ksiegowanie'; monthKey: string; nazwa: string }
  /** A month-bar segment: its communities, each row as in Księgowania. */
  | { rodzaj: 'ksiegowania'; monthKey: string; tytul: string; nazwy: string[]; filtr: BookingFilter }
  | { rodzaj: 'mail'; wiadomosc: PocztaWiadomosc }
  | {
      rodzaj: 'notatka';
      tytul: string;
      podtytul: string;
      placeholder: string;
      initial: string;
      initialMentions: string[];
      allowEmpty: boolean;
      zapisz: (text: string, mentions: string[]) => Promise<void>;
    };

interface Props {
  language: Language;
  userEmail: string;
  users: AppUser[];
  spotkania: Spotkanie[];
  okno: PulpitOkno;
  onClose: () => void;
  /** Something changed behind the window: read the Pulpit again. */
  onChanged: () => void;
  /** Swap this window for another one (a mail's task, a mail's community). */
  onOtworz: (okno: PulpitOkno) => void;
  /** Konwerter → Księgowania on a month: one community searched, or a filter tile on. */
  onShowKsiegowanie: (monthKey: string, nazwa: string | null, filter?: BookingFilter) => void;
}

const PulpitOkna: React.FC<Props> = ({
  language,
  userEmail,
  users,
  spotkania,
  okno,
  onClose,
  onChanged,
  onOtworz,
  onShowKsiegowanie,
}) => {
  if (okno.rodzaj === 'zadanie') {
    return (
      <ZadanieOkno
        language={language}
        userEmail={userEmail}
        users={users}
        spotkania={spotkania}
        zadanie={okno.zadanie}
        edycja={!!okno.edycja}
        onClose={onClose}
        onChanged={onChanged}
      />
    );
  }
  if (okno.rodzaj === 'spotkanie') {
    return (
      <SpotkanieKartaModal
        language={language}
        userEmail={userEmail}
        spotkanieId={okno.spotkanieId}
        onClose={() => {
          onClose();
          onChanged();
        }}
      />
    );
  }
  if (okno.rodzaj === 'ksiegowanie') {
    return (
      <KsiegowanieOkno
        language={language}
        userEmail={userEmail}
        monthKey={okno.monthKey}
        tytul={okno.nazwa}
        nazwy={okno.nazwa}
        onClose={() => {
          onClose();
          onChanged();
        }}
        onShow={() => {
          onClose();
          onShowKsiegowanie(okno.monthKey, okno.nazwa);
        }}
      />
    );
  }
  if (okno.rodzaj === 'ksiegowania') {
    return (
      <KsiegowanieOkno
        language={language}
        userEmail={userEmail}
        monthKey={okno.monthKey}
        tytul={okno.tytul}
        nazwy={okno.nazwy}
        onClose={() => {
          onClose();
          onChanged();
        }}
        onShow={() => {
          onClose();
          onShowKsiegowanie(okno.monthKey, null, okno.filtr);
        }}
      />
    );
  }
  if (okno.rodzaj === 'mail') {
    return (
      <Poczta
        language={language}
        userEmail={userEmail}
        focusId={okno.wiadomosc.id}
        onFocusClose={() => {
          onClose();
          onChanged();
        }}
        onOpenZadanie={(id) => {
          void window.electronAPI
            .getZadanie(id)
            .then((zadanie) => (zadanie ? onOtworz({ rodzaj: 'zadanie', zadanie }) : onClose()))
            .catch(() => onClose());
        }}
        onOpenKsiegowanie={(monthKey, nazwa) => onOtworz({ rodzaj: 'ksiegowanie', monthKey, nazwa })}
      />
    );
  }
  return <NotatkaOkno language={language} userEmail={userEmail} users={users} okno={okno} onClose={onClose} />;
};

// ---- A community's bookings for one month -------------------------------------

/**
 * The Księgowania row of one community — notes, files, convert, assignee — in a
 * window, so the Pulpit's click does not leave the Pulpit; or the rows of
 * several (a month-bar segment), each opening as in Księgowania.
 */
const KsiegowanieOkno: React.FC<{
  language: Language;
  userEmail: string;
  monthKey: string;
  tytul: string;
  /** One name: that community, opened. A list: those rows. */
  nazwy: string | string[];
  onClose: () => void;
  /** "Pokaż w Księgowaniach": leave for the full view on the same place. */
  onShow: () => void;
}> = ({ language, userEmail, monthKey, tytul, nazwy, onClose, onShow }) => {
  const t = translations[language];
  // A conversion minimized to its bar is to free the screen, and this window would still cover it.
  const zamknij = useStableCallback(onClose);
  useEffect(() => naZwinieto(zamknij), [zamknij]);
  const locale = language === 'en' ? 'en-GB' : 'pl-PL';
  return (
    <div className="modal-overlay">
      <div className="modal modal--xl modal--ksieg-okno">
        <ModalDismiss onClose={onClose} />
        <ModalHeader icon="book" title={tytul} subtitle={monthLabel(monthKey, locale)} />
        <div className="modal-body">
          <Ksiegowania
            language={language}
            monthKey={monthKey}
            setMonthKey={() => undefined}
            filter="all"
            setFilter={() => undefined}
            userEmail={userEmail}
            focusNazwa={typeof nazwy === 'string' ? nazwy : undefined}
            focusNazwy={typeof nazwy === 'string' ? undefined : nazwy}
          />
        </div>
        <ModalFooter
          onCancel={onClose}
          cancelLabel={t.close}
          secondaryAction={
            <button type="button" className="button button-secondary" onClick={onShow}>
              {t.pulPokazWKsiegowaniach}
            </button>
          }
        />
      </div>
    </div>
  );
};

// ---- A task: the preview first, its full form on "Edytuj" ------------------

const ZadanieOkno: React.FC<{
  language: Language;
  userEmail: string;
  users: AppUser[];
  spotkania: Spotkanie[];
  zadanie: Zadanie;
  edycja: boolean;
  onClose: () => void;
  onChanged: () => void;
}> = ({ language, userEmail, users, spotkania, zadanie, edycja: edycjaStart, onClose, onChanged }) => {
  const t = translations[language];
  const notify = useNotify();
  const [karta, setKarta] = useState(zadanie);
  const [edycja, setEdycja] = useState(edycjaStart);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spotkanie = karta.spotkanieId ? spotkania.find((s) => s.id === karta.spotkanieId) : undefined;

  const submit = async (input: ZadanieInput) => {
    setSaving(true);
    setError(null);
    try {
      await window.electronAPI.updateZadanie(karta.id, input);
      notify.success(t.kalTaskUpdated);
      onClose();
      onChanged();
    } catch (err) {
      if (isIpcError(err, 'zadanieConflict')) {
        // Keep the edits, rebase on the fresh card — as the board does.
        setError(t.zadConflict);
        const fresh = await window.electronAPI.getZadanie(karta.id).catch(() => null);
        if (fresh) setKarta(fresh);
      } else {
        setError(ipcErrorMessage(err, t.zadSaveError));
      }
    } finally {
      setSaving(false);
    }
  };

  if (edycja) {
    return (
      <ZadanieFormModal
        key={`edit-${karta.id}-${karta.updatedAt}`}
        language={language}
        editing={karta}
        initialStatus={karta.status}
        users={users}
        userEmail={userEmail}
        onCommentsChange={() => {}}
        isSaving={saving}
        error={error}
        onSubmit={(input) => void submit(input)}
        onCancel={onClose}
      />
    );
  }
  return (
    <ZadaniePreviewModal
      language={language}
      zadanie={karta}
      spotkanie={spotkanie}
      users={users}
      userEmail={userEmail}
      onCommentsChange={() => {}}
      onEdit={() => setEdycja(true)}
      onClose={onClose}
    />
  );
};

// ---- A posting / priority note ----------------------------------------------

const NotatkaOkno: React.FC<{
  language: Language;
  userEmail: string;
  users: AppUser[];
  okno: Extract<PulpitOkno, { rodzaj: 'notatka' }>;
  onClose: () => void;
}> = ({ language, userEmail, users, okno, onClose }) => {
  const t = translations[language];
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-overlay">
      <div className="modal modal--md">
        <ModalDismiss onClose={onClose} />
        <ModalHeader icon="message-square" title={okno.tytul} subtitle={okno.podtytul} />
        <div className="modal-body">
          <NoteEditor
            initial={okno.initial}
            initialMentions={okno.initialMentions}
            users={users}
            userEmail={userEmail}
            placeholder={okno.placeholder}
            saveLabel={t.save}
            cancelLabel={t.cancel}
            noMatchLabel={t.zadNoPersonFound}
            busy={busy}
            allowEmpty={okno.allowEmpty}
            onSave={(text, mentions) => {
              setBusy(true);
              okno
                .zapisz(text, mentions)
                .then(onClose)
                .catch(() => undefined)
                .finally(() => setBusy(false));
            }}
            onCancel={onClose}
          />
        </div>
      </div>
    </div>
  );
};

export default PulpitOkna;
