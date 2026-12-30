import React from 'react';
import { translations, Language } from '../translations';
import Icon from './Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from './Modal';
import RestartAppButton from './RestartAppButton';

interface Props {
  language: Language;
  children: React.ReactNode;
  /**
   * What crashed is a dialog, not a view: closing the error closes it for good,
   * and no message is left behind, as there is no place of its own to leave it in.
   */
  onClose?: () => void;
}

interface State {
  error: Error | null;
  /** The crash is announced as a dialog first; closing it leaves the message in the view. */
  dialogOpen: boolean;
}

/**
 * A view that throws while rendering takes only itself down.
 *
 * Without a boundary React unmounts the whole tree on an uncaught render error,
 * and the window goes white: the sidebar with it, so there is no way to another
 * view, and every unsaved piece of work in the shell — a mailing being written,
 * files queued in the Converter — with it. Here the failed view is replaced by
 * a message with the error, "Przeładuj widok" and "Uruchom ponownie"; the rest
 * of the app stays.
 *
 * Like every error, it first opens as a dialog. Closing the dialog does not
 * reload the view — a view that crashes on every render would bring the dialog
 * straight back and the overlay would keep the sidebar out of reach — so the
 * same message and buttons stay in the view's place instead.
 *
 * The app shell keys it by view (and tab), so moving elsewhere starts clean.
 */
class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, dialogOpen: false };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)), dialogOpen: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] view crashed:', error, info.componentStack);
  }

  private reload = () => this.setState({ error: null, dialogOpen: false });

  private closeDialog = () => {
    if (this.props.onClose) this.props.onClose();
    else this.setState({ dialogOpen: false });
  };

  render() {
    const { error, dialogOpen } = this.state;
    if (!error) return this.props.children;
    const t = translations[this.props.language];
    const message = error.message || String(error);
    return (
      <div className="content-body">
        {dialogOpen && (
          <div
            className="modal-overlay"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) this.closeDialog();
            }}
          >
            <div className="modal notification-dialog" role="alertdialog" aria-modal="true">
              <ModalDismiss onClose={this.closeDialog} ariaLabel={t.close} />
              <ModalHeader icon="alert-triangle" tone="danger" title={t.errBoundaryTitle} />
              <div className="modal-body modal-body--sectioned">
                <p className="notification-dialog__message">{t.errBoundaryText}</p>
                <details className="error-details">
                  <summary>{t.errorTechnicalDetails}</summary>
                  <pre>{message}</pre>
                </details>
              </div>
              <ModalFooter
                note={<RestartAppButton label={t.restartApp} busyLabel={t.restartingApp} />}
                onCancel={this.closeDialog}
                cancelLabel={t.close}
                onSubmit={this.reload}
                submitLabel={t.errBoundaryReload}
                submitIcon="refresh"
                autoFocus="cancel"
              />
            </div>
          </div>
        )}
        {!this.props.onClose && <div className="callout callout--danger view-error" role="alert">
          <Icon name="alert-triangle" size={18} />
          <div className="callout__body">
            <span className="callout__title">{t.errBoundaryTitle}</span>
            <p className="view-error__text">{t.errBoundaryText}</p>
            <pre className="view-error__message">{message}</pre>
            <div className="view-error__actions">
              <button type="button" className="button button-secondary" onClick={this.reload}>
                <Icon name="refresh" size={14} /> {t.errBoundaryReload}
              </button>
              <RestartAppButton label={t.restartApp} busyLabel={t.restartingApp} />
            </div>
          </div>
        </div>}
      </div>
    );
  }
}

export default ErrorBoundary;
