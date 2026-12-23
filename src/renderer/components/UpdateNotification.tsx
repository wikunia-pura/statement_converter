import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { translations, Language } from '../translations';
import Icon from './Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from './Modal';
import RestartAppButton from './RestartAppButton';
import { ipcErrorMessage } from '../ipcError';
import type { UpdateErrorEvent } from '../../shared/update-errors';

interface UpdateNotificationProps {
  language: Language;
}

type PendingUpdate = { version: string; releaseDate?: string };

/**
 * The update gate: while a newer version is out, nobody works on the old one.
 *
 * Whenever a check finds a newer version — the one at startup, the hourly one,
 * "Sprawdź aktualizacje" — the whole window is covered by a dialog that cannot
 * be closed: the only way on is to update. An old build writes accounting files
 * against yesterday's rules, which is worse than a minute's wait.
 *
 * Updating is always in-app: the updater downloads the new version and
 * installs it, and the app starts again on it. There is no download page and
 * nothing to install by hand (no macOS build is released; on a Mac the check
 * finds no update for it, so the gate never shows there).
 *
 * The one exception is an update that cannot be had: any updater error (no
 * network, the server down, a failed download) lifts the gate — the main
 * process forgets the pending version too — so a broken release or a dead
 * connection never locks anyone out. The next check that finds the update
 * puts the gate back.
 */
const UpdateNotification: React.FC<UpdateNotificationProps> = ({ language }) => {
  const t = translations[language];
  const [pending, setPending] = useState<PendingUpdate | null>(null);
  const [currentVersion, setCurrentVersion] = useState('');
  const [updateDownloaded, setUpdateDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  // A failed update, shown as a dialog that sends the person back to work (the
  // gate is already lifted) and offers a restart to try again. A check that failed only
  // because the server did not answer for a moment never lands here — the
  // footer shows that quietly (Footer.tsx) and the hourly check retries.
  const [error, setError] = useState<UpdateErrorEvent | null>(null);

  useEffect(() => {
    // Listen for update events. Each subscription returns an unsubscribe fn;
    // collect them and tear down on unmount so listeners don't accumulate across
    // login/logout remounts.
    if (typeof window === 'undefined' || !window.electronAPI) return;
    let alive = true;

    const unsubscribers = [
      window.electronAPI.onUpdateAvailable((info: any) => {
        // A check went through, so a dialog about a failed check is out of date.
        setError(prev => (prev?.phase === 'check' ? null : prev));
        setPending({ version: info?.version ?? '', releaseDate: info?.releaseDate });
      }),
      window.electronAPI.onUpdateDownloaded(() => {
        setUpdateDownloaded(true);
        setDownloading(false);
      }),
      window.electronAPI.onUpdateNotAvailable(() => {
        setError(prev => (prev?.phase === 'check' ? null : prev));
        setPending(null);
      }),
      window.electronAPI.onUpdateError((err: UpdateErrorEvent) => {
        console.error('Update error:', err);
        setDownloading(false);
        // The update cannot be had right now: work goes on until a check finds it again.
        liftGate();
        if (err.transient && err.phase === 'check') return;
        setError(err);
      }),
      window.electronAPI.onDownloadProgress((progress: any) => {
        setDownloadProgress(Math.round(progress.percent || 0));
      }),
    ];

    // The startup check may have answered before this mounted (it does after a
    // login, and can behind the splash) — main remembers what it found.
    void window.electronAPI.getPendingUpdate?.().then(found => {
      if (alive && found) setPending(prev => prev ?? found);
    }).catch(() => { /* no gate is the safe side of a failed IPC */ });
    void window.electronAPI.getAppVersion?.().then(v => {
      if (alive) setCurrentVersion(v);
    }).catch(() => {});

    return () => {
      alive = false;
      unsubscribers.forEach(unsub => unsub());
    };
  }, []);

  const liftGate = () => {
    setPending(null);
    setUpdateDownloaded(false);
  };

  const gated = pending !== null;

  // Everything under the gate is out of reach: no focus, no clicks (inert), and
  // no app shortcuts. Every key stops before the app's own listeners — also one
  // pressed on the gate's button, or Cmd+K would still open the assistant under
  // it. Only propagation stops, not the default action, so Tab, Enter and Space
  // still work on the button. Native menu accelerators (Cmd+Q) are handled by
  // Electron first, so quitting still works.
  useEffect(() => {
    if (!gated) return;
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    const swallowKeys = (e: KeyboardEvent) => e.stopImmediatePropagation();
    window.addEventListener('keydown', swallowKeys, true);
    window.addEventListener('keyup', swallowKeys, true);
    return () => {
      root?.removeAttribute('inert');
      window.removeEventListener('keydown', swallowKeys, true);
      window.removeEventListener('keyup', swallowKeys, true);
    };
  }, [gated]);

  const handleDownload = async () => {
    setError(null);
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const result = await window.electronAPI.downloadUpdate();
      if (!result.success && result.error) {
        // The updater's 'error' event reports the same failure; both say the same.
        liftGate();
        setError({ message: result.error, phase: 'download', transient: result.transient ?? false });
        setDownloading(false);
      }
    } catch (err) {
      console.error('Download error:', err);
      liftGate();
      setError({ message: ipcErrorMessage(err, t.errorUnexpected), phase: 'download', transient: false });
      setDownloading(false);
    }
  };

  const closeError = () => setError(null);

  if (!gated && !error) {
    return null;
  }

  const subtitle = t.updateRequiredSubtitle
    .replace('{version}', pending?.version ?? '')
    .replace('{current}', currentVersion || '—');

  let body: React.ReactNode;
  let footer: React.ReactNode;
  if (updateDownloaded) {
    // Main quits and installs two seconds after the download; the app comes
    // back on the new version.
    body = <p className="notification-dialog__message">{t.updateDownloadedAuto}</p>;
    footer = (
      <div className="modal-footer">
        <div className="update-progress">
          <Icon name="loader" size={14} className="icon-spin" />
          <span>{t.updateInstalling}</span>
        </div>
      </div>
    );
  } else if (downloading) {
    body = (
      <>
        <p className="notification-dialog__message">{t.updateRequiredMessage}</p>
        <div className="conversion-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={downloadProgress}>
          <div className="conversion-progress-bar-fill" style={{ width: `${Math.max(downloadProgress, 3)}%` }} />
          <div className="conversion-progress-bar-text">{downloadProgress > 0 ? `${downloadProgress}%` : t.downloading}</div>
        </div>
      </>
    );
    footer = (
      <ModalFooter onSubmit={() => {}} submitLabel={t.downloading} submitIcon="download" busy />
    );
  } else {
    body = <p className="notification-dialog__message">{t.updateRequiredMessage}</p>;
    footer = (
      <ModalFooter
        onSubmit={() => void handleDownload()}
        submitLabel={t.updateNow}
        submitIcon="download"
        autoFocus="submit"
      />
    );
  }

  return (
    <>
    {gated && createPortal(
      <div className="modal-overlay update-gate">
        {/* No X, no Escape, no click-outside: updating is the only way on. */}
        <div className="modal notification-dialog update-gate__dialog" role="alertdialog" aria-modal="true" aria-label={t.updateRequiredTitle}>
          <ModalHeader icon="refresh" tone="warning" title={t.updateRequiredTitle} subtitle={subtitle} />
          <div className="modal-body modal-body--sectioned">{body}</div>
          {footer}
        </div>
      </div>,
      document.body,
    )}

    {/* In document.body like the gate: it opens in the same render that lifts
        the gate, while #root is still inert — inside it, "Pracuj dalej" could
        not take the focus. */}
    {error && createPortal(
      <div
        className="modal-overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) closeError();
        }}
      >
        <div className="modal notification-dialog" role="alertdialog" aria-modal="true">
          <ModalDismiss onClose={closeError} ariaLabel={t.close} />
          <ModalHeader
            icon="alert-triangle"
            tone="danger"
            title={error.phase === 'download' ? t.updateDownloadFailedTitle : t.updateCheckFailedTitle}
            subtitle={t.updateErrorSubtitle}
          />
          <div className="modal-body modal-body--sectioned">
            <p className="notification-dialog__message">
              {error.transient ? t.updateErrorTransientMessage : t.updateErrorMessage}
            </p>
            {/* The updater's own text: headers, paths, the feed — for whoever
                debugs it, not for the person reading the dialog. */}
            <details className="error-details">
              <summary>{t.errorTechnicalDetails}</summary>
              <pre>{error.message}</pre>
            </details>
          </div>
          <ModalFooter
            // The update failed, so the gate is gone: working on is the answer.
            // Restarting only tries the update again (the startup check does).
            onSubmit={closeError}
            submitLabel={t.updateKeepWorking}
            submitIcon="arrow-right"
            secondaryAction={<RestartAppButton label={t.restartApp} busyLabel={t.restartingApp} />}
            autoFocus="submit"
          />
        </div>
      </div>,
      document.body,
    )}
    </>
  );
};

export default UpdateNotification;
