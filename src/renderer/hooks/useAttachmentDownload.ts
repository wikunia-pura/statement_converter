import { useState } from 'react';
import type { ZadanieZalacznik } from '../../shared/types';
import { useNotify } from '../components/Notifications';
import type { translations } from '../translations';

/** `busyId` while every file of a card is coming down — never an attachment's uuid. */
export const ALL_ATTACHMENTS = 'all';

/**
 * Saving an attachment, from the card or from the form. The save dialog opens
 * first (the main process asks for it before fetching anything), and the result
 * is always said out loud — a download that fails silently looks exactly like a
 * link that does nothing.
 */
export function useAttachmentDownload(t: (typeof translations)['pl']) {
  const notify = useNotify();
  const [busyId, setBusyId] = useState<string | null>(null);
  const download = async (z: ZadanieZalacznik) => {
    if (busyId) return;
    setBusyId(z.id);
    try {
      const saved = await window.electronAPI.zadaniaDownloadAttachment({
        sciezka: z.sciezka,
        nazwa: z.nazwa,
      });
      if (saved) notify.success(t.zadAttachSaved, { file: saved });
    } catch {
      notify.error(t.zadAttachDownloadError);
    } finally {
      setBusyId(null);
    }
  };
  /** Every file of the card into one folder; `busyId` reads 'all' meanwhile. */
  const downloadAll = async (list: ZadanieZalacznik[]) => {
    if (busyId || list.length === 0) return;
    setBusyId(ALL_ATTACHMENTS);
    try {
      const result = await window.electronAPI.zadaniaDownloadAllAttachments(
        list.map((z) => ({ sciezka: z.sciezka, nazwa: z.nazwa })),
      );
      if (!result) return;
      if (result.saved === 0) {
        notify.error(t.zadAttachDownloadAllNone.replace('{list}', result.failed.join(', ')));
      } else if (result.failed.length > 0) {
        notify.warning(
          t.zadAttachSavedSome
            .replace('{saved}', String(result.saved))
            .replace('{total}', String(list.length))
            .replace('{list}', result.failed.join(', ')),
          { file: result.folder },
        );
      } else {
        notify.success(t.zadAttachSavedAll.replace('{count}', String(result.saved)), {
          file: result.folder,
        });
      }
    } catch {
      notify.error(t.zadAttachDownloadError);
    } finally {
      setBusyId(null);
    }
  };
  return { busyId, download, downloadAll };
}
