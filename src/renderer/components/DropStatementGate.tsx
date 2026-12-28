import React, { useState } from 'react';
import type { AddressBookingGroup } from '../../shared/bookings';
import { translations, Language } from '../translations';
import Icon from './Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from './Modal';
import { useNotify } from './Notifications';

/**
 * Between the folder scan and a hand-dropped statement ("wrzuć wyciąg"): what
 * the scan left for the community in the month on screen.
 *
 * - Files not yet booked — statements waiting for a conversion, accounting files
 *   waiting for the DOM tick — are listed: the statement about to be dropped is
 *   likely one of them, and "Konwertuj znalezione" converts the waiting ones.
 * - Nothing at all: a warning, so a file from outside the statements folder is
 *   dropped on purpose — with the folder one click away to check first.
 * Either way, dropping by hand passes a second, red warning: files belong to
 * the scan, and a hand-dropped statement can lead to errors.
 */
const DropStatementGate: React.FC<{
  language: Language;
  nazwa: string;
  monthLabel: string;
  /** The community's row after the scan's reload; undefined when it has none for the month. */
  group: AddressBookingGroup | undefined;
  /** The scan did not run (no folder, or it failed and the user went on). */
  skipped: boolean;
  /** Files of the folder the scan could not attribute — one may be this statement. */
  unrecognized: number;
  statementsFolder: string;
  onCancel: () => void;
  onConvert: () => void;
  onDrop: () => void;
}> = ({ language, nazwa, monthLabel, group, skipped, unrecognized, statementsFolder, onCancel, onConvert, onDrop }) => {
  const t = translations[language];
  const notify = useNotify();
  /** "Wrzuć mimo to" was clicked once: the second, red warning is up. */
  const [confirming, setConfirming] = useState(false);
  const waiting = group ? group.statements.filter((s) => !s.conversion) : [];
  const toTick = group?.todo ?? 0;
  const found = waiting.length + toTick > 0;

  /**
   * The scan folder, in Finder / Explorer. Beside three buttons (cancel, drop,
   * convert) the footer has no room for its words: an icon, named on hover.
   */
  const folderButton = (iconOnly = false) =>
    statementsFolder ? (
      <button
        type="button"
        className={`button button-secondary${iconOnly ? ' button-icon' : ''}`}
        data-tip={iconOnly ? `${t.ksDropGateOpenFolder}: ${statementsFolder}` : statementsFolder}
        aria-label={t.ksDropGateOpenFolder}
        onClick={async () => {
          const ok = await window.electronAPI.openFile(statementsFolder);
          if (!ok) notify.error(t.fileNotFound);
        }}
      >
        <Icon name="folder" size={14} />
        {!iconOnly && ` ${t.ksDropGateOpenFolder}`}
      </button>
    ) : null;

  const unrecognizedHint =
    unrecognized > 0 ? <p className="ks-drop-gate__hint">{t.ksDropGateUnrecognized.replace('{n}', String(unrecognized))}</p> : null;

  let body: React.ReactNode;
  let footer: React.ReactNode;
  if (found && !confirming) {
    body = (
      <>
        <p className="ks-drop-gate__text">
          {t.ksDropGateFoundIntro.replace('{name}', nazwa).replace('{month}', monthLabel)}
        </p>
        {waiting.length > 0 && (
          <div className="ks-drop-gate__group">
            <span className="ks-drop-gate__label">
              {t.ksDropGateWaiting.replace('{n}', String(waiting.length))}
            </span>
            <ul className="ks-drop-gate__files">
              {waiting.map((s) => (
                <li key={s.plik.id}>
                  <Icon name="file-text" size={13} />
                  <span data-tip={s.plik.relPath}>{s.plik.fileName}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {toTick > 0 && (
          <div className="ks-drop-gate__group">
            <span className="ks-drop-gate__label">{t.ksDropGateToTick.replace('{n}', String(toTick))}</span>
          </div>
        )}
        {unrecognizedHint}
        <p className="ks-drop-gate__hint">{t.ksDropGateFoundHint}</p>
      </>
    );
    footer =
      waiting.length > 0 ? (
        <ModalFooter
          note={folderButton(true)}
          onCancel={onCancel}
          cancelLabel={t.cancel}
          secondaryAction={
            <button type="button" className="button button-danger" onClick={() => setConfirming(true)}>
              <Icon name="upload" size={14} /> {t.ksDropGateDropOther}
            </button>
          }
          onSubmit={onConvert}
          submitLabel={t.ksDropGateConvert.replace('{n}', String(waiting.length))}
          submitIcon="zap"
          autoFocus="submit"
        />
      ) : (
        <ModalFooter
          note={folderButton()}
          onCancel={onCancel}
          cancelLabel={t.cancel}
          onSubmit={() => setConfirming(true)}
          submitLabel={t.ksDropGateDropOther}
          submitIcon="upload"
          submitTone="danger"
          autoFocus="cancel"
        />
      );
  } else if (confirming) {
    body = (
      <div className="ks-drop-gate__danger" role="alert">
        <Icon name="alert-triangle" size={16} />
        <div>
          <p>{t.ksDropGateDangerText}</p>
          <p>{t.ksDropGateDangerErrors}</p>
        </div>
      </div>
    );
    footer = (
      <ModalFooter
        note={folderButton()}
        onCancel={onCancel}
        cancelLabel={t.cancel}
        onSubmit={onDrop}
        submitLabel={t.ksDropGateDangerConfirm}
        submitIcon="upload"
        submitTone="danger"
        autoFocus="cancel"
      />
    );
  } else {
    body = (
      <>
        <p className="ks-drop-gate__text">
          {(skipped ? t.ksDropGateNotScanned : t.ksDropGateNothing)
            .replace('{name}', nazwa)
            .replace('{month}', monthLabel)}
        </p>
        <p className="ks-drop-gate__text">{t.ksDropGateCheckFolder}</p>
        {unrecognizedHint}
      </>
    );
    // A warning: Enter stays on "Anuluj", so the drop is never a reflex.
    footer = (
      <ModalFooter
        note={folderButton()}
        onCancel={onCancel}
        cancelLabel={t.cancel}
        onSubmit={() => setConfirming(true)}
        submitLabel={t.ksDropGateDropAnyway}
        submitIcon="upload"
        submitTone="danger"
        autoFocus="cancel"
      />
    );
  }

  const title = confirming ? t.ksDropGateDangerTitle : found ? t.ksDropGateFoundTitle : t.ksDropGateWarnTitle;
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal ks-drop-gate" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onCancel} />
        <ModalHeader
          icon={found && !confirming ? 'info' : 'alert-triangle'}
          tone={confirming ? 'danger' : found ? 'accent' : 'warning'}
          title={title}
          subtitle={`${nazwa} · ${monthLabel}`}
        />
        <div className="modal-body">{body}</div>
        {footer}
      </div>
    </div>
  );
};

export default DropStatementGate;
