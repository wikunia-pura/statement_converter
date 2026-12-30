import React, { useCallback, useEffect, useState } from 'react';
import type { InboxNotification, NotificationTarget } from '../../shared/types';
import { dayKey } from '../../shared/zadania';
import Icon, { type IconName } from '../components/Icon';
import { ago } from '../components/NotificationBell';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { translations, type Language } from '../translations';

const IKONY: Record<NotificationTarget['view'], IconName> = {
  zadania: 'clipboard',
  ksiegowania: 'book',
  poczta: 'mail',
  czat: 'messages',
  kalendarz: 'calendar',
};

/**
 * The bell's list, larger and easier to read: unread on top, then grouped into
 * today and earlier. The same local inbox as the bell (each person's own, on
 * their one computer) — both follow `onInboxChanged`, so reading one here
 * clears it there too.
 */
const PulpitPowiadomienia: React.FC<{
  language: Language;
  onOpenTarget: (target: NotificationTarget) => void;
}> = ({ language, onOpenTarget }) => {
  const t = translations[language];
  const [items, setItems] = useState<InboxNotification[]>([]);
  const seq = useRequestSeq();

  const reload = useCallback(async () => {
    const ticket = seq.next();
    try {
      const list = await window.electronAPI.getInbox();
      if (seq.isLatest(ticket)) setItems(list);
    } catch {
      /* keep the last list */
    }
  }, [seq]);

  useEffect(() => {
    void reload();
    return window.electronAPI.onInboxChanged(() => void reload());
  }, [reload]);

  const markRead = (ids: string[] | null) => {
    setItems((prev) => prev.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)));
    void window.electronAPI.markInboxRead(ids).catch(() => void reload());
  };
  const remove = (ids: string[] | null) => {
    setItems((prev) => (ids ? prev.filter((n) => !ids.includes(n.id)) : []));
    void window.electronAPI.deleteInbox(ids).catch(() => void reload());
  };
  const open = (n: InboxNotification) => {
    if (!n.read) markRead([n.id]);
    onOpenTarget(n.target);
  };

  const unread = items.filter((n) => !n.read).length;
  const dzis = dayKey(new Date());
  const sorted = [...items].sort((a, b) => Number(a.read) - Number(b.read) || b.createdAt.localeCompare(a.createdAt));
  const grupy: { label: string; list: InboxNotification[] }[] = [
    { label: t.pulGrDzis, list: sorted.filter((n) => dayKey(new Date(n.createdAt)) === dzis) },
    { label: t.pulPowWczesniej, list: sorted.filter((n) => dayKey(new Date(n.createdAt)) !== dzis) },
  ].filter((g) => g.list.length > 0);

  return (
    <section className="pulpit-card pulpit-pow">
      <header className="pulpit-card__head">
        <Icon name="bell" size={15} />
        <h2>{t.inboxTitle}</h2>
        {unread > 0 && <span className="pulpit-count pulpit-count--accent">{t.pulPowNowe.replace('{n}', String(unread))}</span>}
        <span className="pulpit-pow__bulk">
          <button
            type="button"
            className="pulpit-icon-btn"
            data-tip={t.inboxMarkAllRead}
            aria-label={t.inboxMarkAllRead}
            disabled={unread === 0}
            onClick={() => markRead(null)}
          >
            <Icon name="check-circle" size={16} />
          </button>
          <button
            type="button"
            className="pulpit-icon-btn"
            data-tip={t.inboxDeleteAll}
            aria-label={t.inboxDeleteAll}
            disabled={items.length === 0}
            onClick={() => remove(null)}
          >
            <Icon name="trash" size={16} />
          </button>
        </span>
      </header>
      {grupy.length === 0 ? (
        <div className="pulpit-empty">{t.inboxEmpty}</div>
      ) : (
        <div className="pulpit-card__scroll">
          {grupy.map((g) => (
            <React.Fragment key={g.label}>
              <div className="pulpit-grp">{g.label}</div>
              {g.list.map((n) => (
                <div key={n.id} className={`pulpit-nt${n.read ? '' : ' is-unread'}`}>
                  <button type="button" className="pulpit-nt__open" onClick={() => open(n)}>
                    <span className="pulpit-nt__ic" aria-hidden="true">
                      <Icon name={IKONY[n.target.view] ?? 'bell'} size={13} />
                    </span>
                    <span className="pulpit-main">
                      <span className="pulpit-main__t">{n.title}</span>
                      {n.body && <span className="pulpit-main__m">{n.body}</span>}
                    </span>
                    <span className="pulpit-nt__ago">{ago(n.createdAt, language, t.inboxJustNow)}</span>
                  </button>
                  <span className="pulpit-nt__actions">
                    {!n.read && (
                      <button
                        type="button"
                        className="pulpit-icon-btn"
                        data-tip={t.inboxMarkRead}
                        aria-label={t.inboxMarkRead}
                        onClick={() => markRead([n.id])}
                      >
                        <Icon name="check" size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="pulpit-icon-btn"
                      data-tip={t.inboxDelete}
                      aria-label={t.inboxDelete}
                      onClick={() => remove([n.id])}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </span>
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      )}
    </section>
  );
};

export default PulpitPowiadomienia;
