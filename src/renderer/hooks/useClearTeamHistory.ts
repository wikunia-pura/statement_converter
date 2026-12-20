import type React from 'react';
import { translations, Language } from '../translations';
import { useNotify } from '../components/Notifications';
import { useAdminGate } from '../components/AdminPasswordModal';
import { ipcErrorMessage } from '../ipcError';

/**
 * "Wyczyść historię" of the four logs — conversions, meter readings, signing,
 * mailing. Each is one table shared by the whole team (RLS lets every signed-in
 * user delete every row), so clearing it wipes it for everyone. Hence: the
 * Administracja password first (skipped once given while the app runs), then a
 * question that says it is the whole team's history, then `clear`.
 *
 * The view renders `adminModal` (null until the password is asked for).
 */
export function useClearTeamHistory(
  language: Language,
  userEmail: string | undefined,
): {
  clearTeamHistory: (message: string, clear: () => Promise<void>) => void;
  adminModal: React.ReactNode;
} {
  const t = translations[language];
  const notify = useNotify();
  const { requireAdmin, modal } = useAdminGate(language, userEmail, {
    subtitle: t.clearTeamHistoryAdmin,
    submitLabel: t.clearTeamHistoryAdminSubmit,
  });

  const clearTeamHistory = (message: string, clear: () => Promise<void>) =>
    requireAdmin(() => {
      void (async () => {
        const ok = await notify.confirm(message, {
          danger: true,
          title: t.clearTeamHistoryTitle,
          confirmLabel: t.clearTeamHistoryConfirm,
        });
        if (!ok) return;
        try {
          await clear();
        } catch (err: unknown) {
          // Without this a refused or failed wipe would vanish as an unhandled rejection.
          notify.error(ipcErrorMessage(err, t.errorUnexpected));
        }
      })();
    });

  return { clearTeamHistory, adminModal: modal };
}
