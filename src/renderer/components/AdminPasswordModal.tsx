import React, { useRef, useState } from 'react';
import ModalDismiss, { ModalFooter, ModalHeader } from './Modal';
import { FormField, FormSection } from './FormSection';
import Icon from './Icon';
import { useNotify } from './Notifications';
import { translations, Language } from '../translations';
import { ipcErrorMessage } from '../ipcError';

/**
 * Settings → Administracja opens behind a password — a lock against a stray click,
 * not data protection (Supabase's rights are what guard the data). Main checks it
 * against the hash in Supabase app_config; the renderer never sees the hash.
 *
 * Once given, the section stays open for whoever is signed in while the app runs —
 * the window's X only hides it, so until "Zamknij FileFunky" in the tray. Kept in
 * memory only, never on disk or in localStorage, and tied to the signed-in mailbox,
 * so signing in as someone else asks again.
 *
 * The same password guards actions that hit the whole team at once — clearing one
 * of the shared histories (see `useAdminGate`); one unlock covers both.
 */
let unlockedFor: string | null = null;

export function isAdminUnlocked(email: string | undefined): boolean {
  return unlockedFor !== null && unlockedFor === (email ?? '');
}

interface AdminPasswordModalProps {
  language: Language;
  /** Mailbox of the signed-in user — the unlock holds for them only. */
  userEmail?: string;
  /** The right password was given: open the section. */
  onUnlocked: () => void;
  /** Cancel, Escape, the X, or a failure that keeps the section shut. */
  onClose: () => void;
  /** Line under the title — by default "this section opens after the password". */
  subtitle?: string;
  /** The submit button — by default "Otwórz". */
  submitLabel?: string;
}

const AdminPasswordModal: React.FC<AdminPasswordModalProps> = ({
  language,
  userEmail,
  onUnlocked,
  onClose,
  subtitle,
  submitLabel,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const [password, setPassword] = useState('');
  const [checking, setChecking] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [offline, setOffline] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = () => {
    if (!checking) onClose();
  };

  const submit = async () => {
    if (!password || checking) return;
    setChecking(true);
    setWrong(false);
    setOffline(false);
    try {
      const result = await window.electronAPI.verifyAdminPassword(password);
      if (result === 'ok') {
        unlockedFor = userEmail ?? '';
        onUnlocked();
        return;
      }
      setPassword('');
      if (result === 'offline') setOffline(true);
      else setWrong(true);
      setChecking(false);
      // The input was disabled while checking: focus it once it is enabled again.
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch (err: unknown) {
      // No row, a malformed one, an expired session: a real fault — the error dialog, section shut.
      notify.error(ipcErrorMessage(err, t.adminPwCheckFailed));
      onClose();
    }
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={close} ariaLabel={t.close} />
        <ModalHeader icon="shield" title={t.setSectionAdmin} subtitle={subtitle ?? t.adminPwSubtitle} />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="shield" title={t.adminPwSection} description={t.adminPwSectionHint}>
            <FormField label={t.adminPwLabel} htmlFor="admin-password" error={wrong ? t.adminPwWrong : null}>
              <input
                id="admin-password"
                ref={inputRef}
                type="password"
                autoComplete="off"
                autoFocus
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setWrong(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submit();
                }}
                disabled={checking}
              />
            </FormField>
            {offline && (
              <div className="callout callout--muted" role="status">
                <Icon name="info" size={16} />
                <div className="callout__body">{t.adminPwOffline}</div>
              </div>
            )}
          </FormSection>
        </div>
        <ModalFooter
          onCancel={close}
          cancelLabel={t.cancel}
          onSubmit={() => void submit()}
          submitLabel={submitLabel ?? t.adminPwSubmit}
          submitIcon="check"
          submitDisabled={!password}
          submitTitle={t.adminPwEmpty}
          busy={checking}
        />
      </div>
    </div>
  );
};

/**
 * Runs an action only after the Administracja password — at once when it was
 * given already while the app runs. The view renders `modal` (null until asked).
 */
export function useAdminGate(
  language: Language,
  userEmail: string | undefined,
  texts?: { subtitle?: string; submitLabel?: string },
): { requireAdmin: (action: () => void) => void; modal: React.ReactNode } {
  const pending = useRef<(() => void) | null>(null);
  const [asking, setAsking] = useState(false);

  const requireAdmin = (action: () => void) => {
    if (isAdminUnlocked(userEmail)) {
      action();
      return;
    }
    pending.current = action;
    setAsking(true);
  };

  const modal = asking ? (
    <AdminPasswordModal
      language={language}
      userEmail={userEmail}
      subtitle={texts?.subtitle}
      submitLabel={texts?.submitLabel}
      onUnlocked={() => {
        const action = pending.current;
        pending.current = null;
        setAsking(false);
        action?.();
      }}
      onClose={() => {
        pending.current = null;
        setAsking(false);
      }}
    />
  ) : null;

  return { requireAdmin, modal };
}

export default AdminPasswordModal;
