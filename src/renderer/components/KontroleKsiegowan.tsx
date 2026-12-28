import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppUser } from '../../shared/types';
import { personLabel } from '../../shared/app-users';
import { kontroleNaLiscie, kontroleOsoby, type KsiegowanieKontrola } from '../../shared/ksiegowania-kontrole';
import { translations, Language } from '../translations';
import { ipcErrorMessage } from '../ipcError';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { useNotify } from './Notifications';
import Icon from './Icon';

interface Props {
  language: Language;
  /** E-mail of the signed-in user: whose PDFs "Moje" are. */
  userEmail?: string;
  users: readonly AppUser[];
  formatDateTime: (iso: string) => string;
  /** Changes when the dashboard is refreshed — the list is read again with it. */
  reloadKey: number;
}

const NONE: ReadonlySet<number> = new Set();

/**
 * The booking audit's PDFs above the filters of Księgowania: open one, tick it
 * off once gone through. Opens on the signed-in person's own PDFs still to do.
 * Shows nothing while there is no PDF at all, or no table for them.
 */
const KontroleKsiegowan: React.FC<Props> = ({ language, userEmail, users, formatDateTime, reloadKey }) => {
  const t = translations[language];
  const notify = useNotify();
  const [kontrole, setKontrole] = useState<KsiegowanieKontrola[]>([]);
  const [zakres, setZakres] = useState<'moje' | 'wszystkie'>('moje');
  const [zrobione, setZrobione] = useState(false);
  /** (Un)ticked since the list was last chosen: kept in place, so a click never makes its row vanish. */
  const [trzymane, setTrzymane] = useState<ReadonlySet<number>>(NONE);
  const [busy, setBusy] = useState<ReadonlySet<number>>(NONE);

  const loadSeq = useRequestSeq();
  const loading = useRef(false);
  const load = useCallback(
    (keepTicked: boolean) => {
      const ticket = loadSeq.next();
      loading.current = true;
      window.electronAPI
        .getKsiegowaniaKontrole()
        .then((stan) => {
          if (!loadSeq.isLatest(ticket)) return;
          setKontrole(stan.kontrole);
          if (!keepTicked) setTrzymane(NONE);
        })
        // An extra on this screen: offline it keeps what it had, and the dashboard itself says what is wrong.
        .catch(() => undefined)
        .finally(() => {
          if (loadSeq.isLatest(ticket)) loading.current = false;
        });
    },
    [loadSeq],
  );
  useEffect(() => load(false), [reloadKey, load]);

  const osoby = useMemo(() => kontroleOsoby(kontrole, zakres, userEmail), [kontrole, zakres, userEmail]);
  const lista = useMemo(() => kontroleNaLiscie(osoby, zrobione, trzymane), [osoby, zrobione, trzymane]);
  /** How many PDFs the scope holds under the current filter. */
  const ile = (z: 'moje' | 'wszystkie') =>
    kontroleOsoby(kontrole, z, userEmail).filter((k) => (k.zrobioneAt !== null) === zrobione).length;

  if (kontrole.length === 0) return null;

  const nameOf = (email: string) => {
    const user = users.find((u) => u.email.trim().toLowerCase() === email.trim().toLowerCase());
    return user ? personLabel(user) : email;
  };

  /** One action per PDF at a time: a second click while it runs does nothing. */
  const run = async (id: number, action: () => Promise<void>, failed: string) => {
    if (busy.has(id)) return;
    setBusy((prev) => new Set(prev).add(id));
    try {
      await action();
    } catch (err: unknown) {
      notify.error(`${failed}\n${ipcErrorMessage(err, t.errorUnexpected)}`);
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const open = (k: KsiegowanieKontrola) =>
    run(
      k.id,
      async () => {
        if (!(await window.electronAPI.previewKsiegowanieKontrola(k.id))) notify.error(t.ksKontroleOpenError);
      },
      t.ksKontroleOpenError,
    );

  const mark = (k: KsiegowanieKontrola) =>
    run(
      k.id,
      async () => {
        const saved = await window.electronAPI.setKsiegowanieKontrolaDone(k.id, k.zrobioneAt === null);
        setTrzymane((prev) => new Set(prev).add(k.id));
        setKontrole((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
        // A list being read since before this save would put the old mark back: read anew.
        if (loading.current) load(true);
      },
      t.ksKontroleSaveError,
    );

  return (
    <section className="ksieg-kontrole" aria-label={t.ksKontroleTitle}>
      <span className="ksieg-toolbar__label">{t.ksKontroleTitle}</span>
      <div className="ksieg-kontrole__list">
        {lista.length === 0 && (
          <span className="ksieg-kontrole__none">{zrobione ? t.ksKontroleNoneDone : t.ksKontroleNone}</span>
        )}
        {lista.map((k) => {
          const done = k.zrobioneAt !== null;
          return (
            <div key={k.id} className={`ksieg-kontrola${done ? ' is-done' : ''}`}>
              <button
                type="button"
                className="ksieg-kontrola__open"
                onClick={() => void open(k)}
                data-tip={`${t.ksKontroleOpen}: ${k.nazwa}`}
              >
                <Icon name="file-pdf" size={16} />
                <span>{zakres === 'wszystkie' ? `${nameOf(k.email)} · ${k.okres}` : k.okres}</span>
              </button>
              <label
                className="ksieg-kontrola__done"
                data-tip={
                  k.zrobioneAt !== null
                    ? t.ksKontroleDoneBy
                        .replace('{who}', nameOf(k.zrobioneBy))
                        .replace('{when}', formatDateTime(k.zrobioneAt))
                    : t.ksKontroleMarkHint
                }
              >
                <input type="checkbox" checked={done} disabled={busy.has(k.id)} onChange={() => void mark(k)} />
                <span>{t.ksKontroleMark}</span>
              </label>
            </div>
          );
        })}
      </div>
      <div className="ksieg-kontrole__view">
        <div className="kal-view-toggle">
          {(['moje', 'wszystkie'] as const).map((z) => (
            <button
              key={z}
              type="button"
              className={zakres === z ? 'is-active' : ''}
              aria-pressed={zakres === z}
              onClick={() => {
                setZakres(z);
                setTrzymane(NONE);
              }}
            >
              <span>{z === 'moje' ? t.ksKontroleMine : t.ksKontroleAll}</span>
              <span className="ksieg-toolbar__notes-count">{ile(z)}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`ksieg-toolbar__notes${zrobione ? ' is-active' : ''}`}
          aria-pressed={zrobione}
          onClick={() => {
            setZrobione(!zrobione);
            setTrzymane(NONE);
          }}
          data-tip={t.ksKontroleDoneFilterHint}
        >
          <Icon name="check" size={14} />
          <span>{t.ksKontroleDoneFilter}</span>
          <span className="ksieg-toolbar__notes-count">{osoby.filter((k) => k.zrobioneAt !== null).length}</span>
        </button>
      </div>
    </section>
  );
};

export default KontroleKsiegowan;
