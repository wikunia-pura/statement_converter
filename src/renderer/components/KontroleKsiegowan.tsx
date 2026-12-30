import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppUser } from '../../shared/types';
import { comparePeople, personColor, personLabel } from '../../shared/app-users';
import {
  kontroleNaLiscie,
  kontroleOsoby,
  kontrolePrzypisywalne,
  type KontroleZakres,
  type KsiegowanieKontrola,
} from '../../shared/ksiegowania-kontrole';
import { translations, Language } from '../translations';
import { ipcErrorMessage } from '../ipcError';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { useNotify } from './Notifications';
import Icon from './Icon';
import LlamaSmile from './LlamaSmile';
import SearchableSelect from './SearchableSelect';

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
const NOT_MOVED: ReadonlyMap<number, boolean> = new Map();
/** A value no mailbox can have: "assign to me", as on a community's row. */
const ASSIGN_TO_ME = '__me__';
const COLLAPSED_KEY = 'ksiegowania-kontrole-collapsed';

/** Whether this viewer folded the list. A per-person convenience: storage may be unavailable. */
function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The booking audit's PDFs right under the banner of Księgowania, above the tiles and filters: open one, mark
 * it done once gone through, give it to somebody. Opens on everyone's PDFs still to do;
 * a done one leaves the list, and "Pokaż zrobione" brings those back at the bottom,
 * in green. The list folds to its heading.
 * Shows nothing while there is no PDF at all, or no table for them.
 */
const KontroleKsiegowan: React.FC<Props> = ({ language, userEmail, users, formatDateTime, reloadKey }) => {
  const t = translations[language];
  const notify = useNotify();
  const [kontrole, setKontrole] = useState<KsiegowanieKontrola[]>([]);
  const [zakres, setZakres] = useState<KontroleZakres>('wszystkie');
  /** Off on every visit: the list is what is left to do. */
  const [pokazZrobione, setPokazZrobione] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  /** (Un)marked since the list was last chosen, with what they were before: a click never moves its row. */
  const [miejsca, setMiejsca] = useState<ReadonlyMap<number, boolean>>(NOT_MOVED);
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
          if (!keepTicked) setMiejsca(NOT_MOVED);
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
  const userOf = useCallback(
    (email: string) => users.find((u) => u.email.trim().toLowerCase() === email.trim().toLowerCase()),
    [users],
  );
  const nameOf = useCallback(
    (email: string) => {
      const user = userOf(email);
      return user ? personLabel(user) : email;
    },
    [userOf],
  );
  const lista = useMemo(
    () => kontroleNaLiscie(pokazZrobione ? osoby : osoby.filter((k) => k.zrobioneAt === null), miejsca, nameOf),
    [osoby, pokazZrobione, miejsca, nameOf],
  );
  /** How many PDFs the scope still has to go through. */
  const ile = (z: KontroleZakres) =>
    kontroleOsoby(kontrole, z, userEmail).filter((k) => k.zrobioneAt === null).length;

  const peopleOptions = useMemo(
    () => [...users].sort(comparePeople).map((u) => ({ value: u.email, label: personLabel(u), hint: u.email })),
    [users],
  );

  if (kontrole.length === 0) return null;

  /** Without the column there is nobody to assign, and "Niepodjęte" would be every PDF. */
  const przypisywalne = kontrolePrzypisywalne(kontrole);
  const zakresy: { id: KontroleZakres; label: string }[] = [
    { id: 'wszystkie', label: t.ksKontroleAll },
    ...(przypisywalne ? [{ id: 'niepodjete' as const, label: t.ksKontroleUntaken }] : []),
    { id: 'moje', label: t.ksKontroleMine },
  ];
  const doZrobienia = ile('wszystkie');

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      /* the fold just does not survive a restart */
    }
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

  /** The saved row in place of the old one. */
  const saveRow = (saved: KsiegowanieKontrola) => {
    setKontrole((prev) => prev.map((x) => (x.id === saved.id ? saved : x)));
    // A list being read since before this save would put the old state back: read anew.
    if (loading.current) load(true);
  };

  const assign = (k: KsiegowanieKontrola, email: string | null) =>
    run(k.id, async () => saveRow(await window.electronAPI.setKsiegowanieKontrolaOsoba(k.id, email)), t.ksAssignError);

  const mark = (k: KsiegowanieKontrola) =>
    run(
      k.id,
      async () => {
        const saved = await window.electronAPI.setKsiegowanieKontrolaDone(k.id, k.zrobioneAt === null);
        setMiejsca((prev) => (prev.has(k.id) ? prev : new Map(prev).set(k.id, k.zrobioneAt !== null)));
        saveRow(saved);
      },
      t.ksKontroleSaveError,
    );

  /** Who takes care of the PDF: the person IS the control, as on a community's row. */
  const osoba = (k: KsiegowanieKontrola) => {
    const kto = k.przypisanyEmail ?? '';
    const user = kto ? userOf(kto) : undefined;
    const ja = !!userEmail && kto.trim().toLowerCase() === userEmail.trim().toLowerCase();
    const tip = kto ? t.ksKontroleTakenBy.replace('{who}', nameOf(kto)) : t.ksKontroleAssignHint;
    return (
      // The menu is a portal, but its clicks still bubble here: picking a person must not open the PDF.
      <span className="ksieg-who" data-tip={tip} onClick={(e) => e.stopPropagation()}>
        <span
          className={`zad-avatar${kto ? '' : ' zad-avatar--none'}`}
          style={kto ? { ['--avatar' as string]: personColor(user ?? { email: kto }) } : undefined}
          aria-hidden="true"
        />
        <SearchableSelect
          className="zad-who-select ksieg-who__select"
          size="sm"
          overlay
          menuMinWidth={240}
          value={user?.email ?? kto}
          options={[
            ...(userEmail && !ja ? [{ value: ASSIGN_TO_ME, label: t.ksAssignToMe, hint: '' }] : []),
            { value: '', label: t.ksAssignNobody, hint: '' },
            ...peopleOptions,
            ...(kto && !user ? [{ value: kto, label: kto, hint: '' }] : []),
          ]}
          onChange={(email) => void assign(k, email === ASSIGN_TO_ME ? userEmail ?? null : email || null)}
          placeholder={t.ksAssignNobody}
          searchPlaceholder={t.zadSearchPerson}
          emptyText={t.zadNoPersonFound}
          disabled={busy.has(k.id)}
          ariaLabel={`${t.ksKontroleAssignLabel}: ${nameOf(k.email)}, ${k.okres}`}
          title={tip}
        />
      </span>
    );
  };

  return (
    <section className="ksieg-kontrole" aria-label={t.ksKontroleTitle}>
      {/* One target, as in FormSection: the whole bar folds the list. The button is there for the
          keyboard (its click bubbles up to the bar); the filters on the right do not fold. */}
      <div className="ksieg-kontrole__head" onClick={toggleCollapsed}>
        <button type="button" className="ksieg-kontrole__title" aria-expanded={!collapsed}>
          <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} size={14} />
          <span>{t.ksKontroleTitle}</span>
          {doZrobienia > 0 && (
            <span className="ksieg-kontrole__badge" data-tip={t.ksKontroleLeft.replace('{n}', String(doZrobienia))}>
              {doZrobienia}
            </span>
          )}
        </button>
        {!collapsed && (
          <div className="ksieg-kontrole__view" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`ksieg-toolbar__notes${pokazZrobione ? ' is-active' : ''}`}
              aria-pressed={pokazZrobione}
              onClick={() => {
                setPokazZrobione(!pokazZrobione);
                setMiejsca(NOT_MOVED);
              }}
            >
              <Icon name="check" size={14} />
              <span>{t.ksKontroleShowDone}</span>
              <span className="ksieg-toolbar__notes-count">{osoby.length - ile(zakres)}</span>
            </button>
            <span className="ksieg-kontrole__sep" aria-hidden="true" />
            <div className="kal-view-toggle">
              {zakresy.map(({ id: z, label }) => (
                <button
                  key={z}
                  type="button"
                  className={zakres === z ? 'is-active' : ''}
                  aria-pressed={zakres === z}
                  onClick={() => {
                    setZakres(z);
                    setMiejsca(NOT_MOVED);
                  }}
                >
                  <span>{label}</span>
                  <span className="ksieg-toolbar__notes-count">{ile(z)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {!collapsed && lista.length === 0 && (
        <div className="ksieg-kontrole__none">
          <LlamaSmile className="ksieg-kontrole__smile" />
          <span>{t.ksKontroleNone}</span>
        </div>
      )}
      {!collapsed && lista.length > 0 && (
        <ul className="ksieg-kontrole__list">
          {lista.map((k) => (
            // The whole row opens the PDF; the button is the visible way (its click bubbles up to the row).
            <li
              key={k.id}
              className={`ksieg-kontrola${k.zrobioneAt !== null ? ' is-done' : ''}`}
              onClick={() => void open(k)}
            >
              {przypisywalne && osoba(k)}
              <span className="ksieg-kontrola__okres">
                <Icon name="calendar" size={14} />
                <span>{k.okres}</span>
              </span>
              <button type="button" className="ksieg-kontrola__open" disabled={busy.has(k.id)} aria-label={`${t.ksKontroleOpen}: ${nameOf(k.email)}, ${k.okres}`}>
                <Icon name="eye" size={14} />
                <span>{t.ksKontroleOpen}</span>
              </button>
              {k.zrobioneAt !== null ? (
                <button
                  type="button"
                  className="ksieg-kontrola__mark ksieg-kontrola__mark--done"
                  disabled={busy.has(k.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    void mark(k);
                  }}
                  data-tip={t.ksKontroleDoneBy
                    .replace('{who}', nameOf(k.zrobioneBy))
                    .replace('{when}', formatDateTime(k.zrobioneAt))}
                >
                  <Icon name="check" size={14} />
                  <span>{t.ksKontroleDone}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="ksieg-kontrola__mark"
                  disabled={busy.has(k.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    void mark(k);
                  }}
                  data-tip={t.ksKontroleMarkHint}
                >
                  <Icon name="check" size={14} />
                  <span>{t.ksKontroleMark}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default KontroleKsiegowan;
