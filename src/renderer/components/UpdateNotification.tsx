import React, { useState, useEffect } from 'react';
import { translations, Language } from '../translations';
import Icon from './Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from './Modal';
import { useRestartApp } from './RestartAppButton';
import { ipcErrorMessage } from '../ipcError';
import type { UpdateErrorEvent } from '../../shared/update-errors';

interface UpdateNotificationProps {
  language: Language;
}

const UpdateNotification: React.FC<UpdateNotificationProps> = ({ language }) => {
  const t = translations[language];
  const isMac = typeof window !== 'undefined' && window.electronAPI?.platform === 'darwin';
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDownloaded, setUpdateDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [updateInfo, setUpdateInfo] = useState<any>(null);
  const [platform, setPlatform] = useState<string>('');
  // A failed update, shown as a dialog with a restart. A check that failed only
  // because the server did not answer for a moment never lands here — the
  // footer shows that quietly (Footer.tsx) and the hourly check retries.
  const [error, setError] = useState<UpdateErrorEvent | null>(null);
  const { restarting, restart } = useRestartApp();
  const [macReleaseOpened, setMacReleaseOpened] = useState(false);
  // Shown when the user waves the update away: they get told once, plainly,
  // what running an old build risks. Main re-checks every hour, so the card
  // comes back on its own until the update is actually installed.
  const [showRequiredNotice, setShowRequiredNotice] = useState(false);

  useEffect(() => {
    // Listen for update events. Each subscription returns an unsubscribe fn;
    // collect them and tear down on unmount so listeners don't accumulate across
    // login/logout remounts (each remount previously leaked 4 IPC listeners).
    if (typeof window === 'undefined' || !window.electronAPI) return;

    const unsubscribers = [
      window.electronAPI.onUpdateAvailable((info: any) => {
        console.log('Update available:', info);
        // A check went through, so a dialog about a failed check is out of date.
        setError(prev => (prev?.phase === 'check' ? null : prev));
        setUpdateAvailable(true);
        setUpdateInfo(info);
        // An hourly re-announcement puts the offer back on screen rather than
        // the warning the user has already read.
        setShowRequiredNotice(false);
      }),
      window.electronAPI.onUpdateDownloaded((info: any) => {
        console.log('Update downloaded:', info);
        setUpdateDownloaded(true);
        setDownloading(false);
        setUpdateInfo(info);
        setPlatform(info.platform || '');
      }),
      window.electronAPI.onUpdateNotAvailable(() => {
        setError(prev => (prev?.phase === 'check' ? null : prev));
      }),
      window.electronAPI.onUpdateError((err: UpdateErrorEvent) => {
        console.error('Update error:', err);
        setDownloading(false);
        if (err.transient && err.phase === 'check') return;
        setError(err);
      }),
      window.electronAPI.onDownloadProgress((progress: any) => {
        console.log('Download progress:', progress.percent);
        setDownloadProgress(Math.round(progress.percent || 0));
      }),
    ];

    return () => unsubscribers.forEach(unsub => unsub());
  }, []);

  const handleDownload = async () => {
    console.log('Starting download...');
    setError(null);
    if (isMac) {
      // macOS: niepodpisana aplikacja — handler IPC otworzy stronę Release
      // w przeglądarce zamiast pobierać przez electron-updater (i tak by się
      // wywaliło na weryfikacji podpisu).
      try {
        const result = await window.electronAPI.downloadUpdate();
        if (result.success && result.openedRelease) {
          setMacReleaseOpened(true);
        } else if (result.error) {
          setError({ message: result.error, phase: 'download', transient: result.transient ?? false });
        }
      } catch (err) {
        setError({ message: ipcErrorMessage(err, t.errorUnexpected), phase: 'download', transient: false });
      }
      return;
    }
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const result = await window.electronAPI.downloadUpdate();
      console.log('Download result:', result);
      if (!result.success && result.error) {
        // The updater's 'error' event reports the same failure; both say the same.
        setError({ message: result.error, phase: 'download', transient: result.transient ?? false });
        setDownloading(false);
      }
    } catch (err) {
      console.error('Download error:', err);
      setError({ message: ipcErrorMessage(err, t.errorUnexpected), phase: 'download', transient: false });
      setDownloading(false);
    }
  };

  const handleOpenDownloads = async () => {
    console.log('Opening Downloads folder...');
    await window.electronAPI.openDownloadsFolder();
  };

  const handleDismiss = () => {
    setUpdateAvailable(false);
    setUpdateDownloaded(false);
    setMacReleaseOpened(false);
    setShowRequiredNotice(false);
  };

  const closeError = () => {
    if (!restarting) setError(null);
  };

  /**
   * "Później" on a pending update. The update is not optional — an old build
   * writes accounting files against yesterday's rules — so instead of silently
   * closing, the card turns into the warning and offers the update again.
   */
  const handleLater = () => {
    setShowRequiredNotice(true);
  };

  const handleUpdateNow = () => {
    setShowRequiredNotice(false);
    void handleDownload();
  };

  const showCard = updateAvailable || updateDownloaded || macReleaseOpened;
  if (!showCard && !error) {
    return null;
  }

  return (
    <>
    {showCard && (
    <div className="update-notification">
      {showRequiredNotice ? (
        <div className="update-content update-required">
          <div className="update-icon is-warning">
            <Icon name="alert-triangle" size={24} />
          </div>
          <div className="update-text">
            <strong>{t.updateRequiredTitle}</strong>
            <p>{t.updateRequiredMessage}</p>
          </div>
          <div className="update-actions">
            {updateDownloaded && platform !== 'win32' ? (
              <button className="button button-primary" onClick={handleOpenDownloads}>
                <Icon name="folder" size={14} />{' '}
                {t.updateOpenDownloads}
              </button>
            ) : (
              <button className="button button-primary" onClick={handleUpdateNow}>
                <Icon name="download" size={14} />{' '}{t.updateNow}
              </button>
            )}
            <button className="button button-secondary" onClick={handleDismiss}>
              <Icon name="x" size={14} />{' '}{t.updateLaterAnyway}
            </button>
          </div>
        </div>
      ) : macReleaseOpened ? (
        <div className="update-content">
          <div className="update-icon is-success"><Icon name="sparkles" size={24} /></div>
          <div className="update-text">
            <strong>{t.macReleasePageOpened}</strong>
            <p>{t.macUpdateInstructions}</p>
          </div>
          <div className="update-actions">
            <button className="button button-secondary" onClick={handleDismiss}>
              <Icon name="x" size={14} />{' '}{t.close}
            </button>
          </div>
        </div>
      ) : updateDownloaded ? (
        <div className="update-content">
          <div className="update-icon is-success"><Icon name="sparkles" size={24} /></div>
          <div className="update-text">
            <strong>{t.updateDownloadedTitle}</strong>
            {platform === 'win32' ? (
              <p>{t.updateDownloadedAuto}</p>
            ) : (
              <p>{t.updateDownloadedManual}</p>
            )}
          </div>
          <div className="update-actions">
            {platform !== 'win32' && (
              <button className="button button-primary" onClick={handleOpenDownloads}>
                <Icon name="folder" size={14} />{' '}{t.updateOpenDownloads}
              </button>
            )}
            <button className="button button-secondary" onClick={handleLater}>
              <Icon name="x" size={14} />{' '}{t.later}
            </button>
          </div>
        </div>
      ) : updateAvailable ? (
        <div className="update-content">
          <div className="update-icon is-info"><Icon name="refresh" size={24} /></div>
          <div className="update-text">
            <strong>{t.updateAvailableTitle}</strong>
            <p>
              {t.newVersion}: {updateInfo?.version}
            </p>
          </div>
          <div className="update-actions">
            {downloading ? (
              <div className="update-progress">
                <Icon name="loader" size={14} className="icon-spin" />
                <span>{t.downloading} {downloadProgress > 0 ? `${downloadProgress}%` : ''}</span>
              </div>
            ) : (
              <>
                <button className="button button-primary" onClick={handleDownload}>
                  <Icon name="download" size={14} />{' '}{isMac ? t.openDownloadPage : t.download}
                </button>
                <button className="button button-secondary" onClick={handleLater}>
                  <Icon name="x" size={14} />{' '}{t.later}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
    )}

    {error && (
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
            onCancel={closeError}
            cancelLabel={t.close}
            // Restarting is the remedy here (the startup check retries the
            // update), so unlike the other error dialogs it is the main button.
            onSubmit={() => void restart()}
            submitLabel={restarting ? t.restartingApp : t.restartApp}
            submitIcon="refresh"
            busy={restarting}
            // It can open on its own (the hourly check) while someone types:
            // a stray Enter must not quit the app.
            autoFocus="cancel"
          />
        </div>
      </div>
    )}
    </>
  );
};

export default UpdateNotification;
