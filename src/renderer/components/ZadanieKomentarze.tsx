import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppUser, ZadanieKomentarz, ZADANIE_KOMENTARZ_MAX_LENGTH } from '../../shared/types';
import { personColor, personLabel } from '../../shared/app-users';
import { MentionEditor, MentionEditorHandle, MentionText } from './MentionEditor';
import { translations, Language } from '../translations';
import { pollWhileVisible } from '../hooks/pollWhileVisible';
import { useNotify } from './Notifications';
import Icon from './Icon';
import { Spinner } from './Loader';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { MiejsceSzkicu, naZmianeSzkicu, usunWyslanySzkic, wczytajSzkic, zapiszSzkic } from '../szkiceKomentarzy';

/** What the conversation needs from a comment — a task's and a mail's alike. */
type Komentarz = Pick<ZadanieKomentarz, 'id' | 'autorEmail' | 'tresc' | 'mentions' | 'createdAt'>;

/** Where a conversation lives. The default is a task's; a mail brings its own. */
export interface KomentarzeZrodlo {
  /** Whose drafts these are: a task's and a mail's ids overlap. */
  rodzaj: MiejsceSzkicu['rodzaj'];
  load: (threadId: number) => Promise<Komentarz[]>;
  add: (threadId: number, tresc: string, mentions: string[]) => Promise<Komentarz>;
  remove: (id: number) => Promise<unknown>;
}

const zrodloZadania: KomentarzeZrodlo = {
  rodzaj: 'zadanie',
  load: (id) => window.electronAPI.getZadanieKomentarze(id),
  add: (zadanieId, tresc, mentions) =>
    window.electronAPI.addZadanieKomentarz({ zadanieId, tresc, mentions }),
  remove: (id) => window.electronAPI.deleteZadanieKomentarz(id),
};

/** The conversation under a mail of the shared mailbox ("Poczta"). */
export const zrodloPoczty: KomentarzeZrodlo = {
  rodzaj: 'poczta',
  load: (id) => window.electronAPI.pocztaGetKomentarze(id),
  add: (wiadomoscId, tresc, mentions) =>
    window.electronAPI.pocztaAddKomentarz({ wiadomoscId, tresc, mentions }),
  remove: (id) => window.electronAPI.pocztaDeleteKomentarz(id),
};

interface Props {
  language: Language;
  /** The task's id — or, with a different `source`, the id of whatever the conversation hangs on. */
  zadanieId: number;
  /** Where the comments are read from and written to (a task's by default). */
  source?: KomentarzeZrodlo;
  users: AppUser[];
  /** The signed-in mailbox — whose comments carry a delete button, and who is never offered as a tag. */
  userEmail: string;
  /** Put the caret in the comment box as soon as it opens (the quick "add comment" button). */
  autoFocus?: boolean;
  /** Without its own title and divider — for a modal that already says "Komentarze". */
  bare?: boolean;
  /** The conversation changed (loaded, added to, trimmed): the board refreshes its card from it. */
  onChange?: (zadanieId: number, komentarze: ZadanieKomentarz[]) => void;
}

/** Comments re-read while the card is open, so a reply shows up without reopening it. */
const REFRESH_MS = 30_000;
const same = (a: string | null | undefined, b: string | null | undefined): boolean =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase() && (a ?? '').trim() !== '';

/** The comment's text with its tags as pills — kept under its old name for the board. */
export const CommentText = MentionText;

const Rozmowa: React.FC<Props> = ({
  language,
  zadanieId,
  users,
  userEmail,
  autoFocus = false,
  bare = false,
  onChange,
  source = zrodloZadania,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const [komentarze, setKomentarze] = useState<Komentarz[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const miejsce = useMemo<MiejsceSzkicu>(
    () => ({ email: userEmail, rodzaj: source.rodzaj, id: zadanieId }),
    [userEmail, source.rodzaj, zadanieId],
  );
  // What was typed here before and not added: the box starts with it.
  const [szkic] = useState(() => wczytajSzkic(miejsce));
  const [draftLength, setDraftLength] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const editor = useRef<MentionEditorHandle>(null);
  const list = useRef<HTMLDivElement>(null);
  const stickToEnd = useRef(true);
  const onChangeRef = useRef(onChange);
  const seq = useRequestSeq();
  onChangeRef.current = onChange;

  const usersByEmail = useMemo(() => {
    const map = new Map<string, AppUser>();
    for (const u of users) map.set(u.email.trim().toLowerCase(), u);
    return map;
  }, [users]);

  useEffect(() => {
    let cancelled = false;
    const load = async (first: boolean) => {
      try {
        const ticket = seq.next();
        const rows = await source.load(zadanieId);
        // A comment added or deleted here meanwhile (seq.next()) makes this read older than the screen.
        if (cancelled || !seq.isLatest(ticket)) return;
        // Only a longer conversation scrolls the list down — a refresh that found
        // nothing new must not yank it away from what is being read.
        setKomentarze((prev) => {
          if (rows.length > prev.length) stickToEnd.current = true;
          return rows;
        });
        setLoaded(true);
        setLoadFailed(false);
      } catch {
        // A failed background refresh keeps what is on screen; only the first
        // load has nothing to fall back on.
        if (!cancelled && first) setLoadFailed(true);
      } finally {
        if (!cancelled && first) setIsLoading(false);
      }
    };
    void load(true);
    // Paused while the window is hidden; refreshed the moment it is back.
    const stopPolling = pollWhileVisible(() => void load(false), REFRESH_MS);
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [zadanieId, seq, source]);

  // Tell the board, so the card under the modal shows the same last comment.
  // Held back until the first read: an empty list that has not loaded yet is not
  // "no comments".
  useEffect(() => {
    if (loaded) onChangeRef.current?.(zadanieId, komentarze as ZadanieKomentarz[]);
  }, [komentarze, loaded, zadanieId]);

  useEffect(() => {
    if (stickToEnd.current && list.current) {
      list.current.scrollTop = list.current.scrollHeight;
      stickToEnd.current = false;
    }
  }, [komentarze]);

  /** The box shows the draft as it is stored — nothing, when there is none. */
  const pokazSzkic = (box: MentionEditorHandle) => {
    const zapisany = wczytajSzkic(miejsce);
    if (zapisany) box.set(zapisany);
    else box.clear();
  };

  // Typed or sent in the other place this conversation is open in.
  useEffect(
    () =>
      naZmianeSzkicu(miejsce, () => {
        const box = editor.current;
        if (box && box.value().text !== (wczytajSzkic(miejsce)?.text ?? '')) pokazSzkic(box);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [miejsce],
  );

  const send = async () => {
    const box = editor.current;
    if (!box || isSending) return;
    const { text, mentions } = box.value();
    const tresc = text.trim();
    if (!tresc || tresc.length > ZADANIE_KOMENTARZ_MAX_LENGTH) return;
    setIsSending(true);
    try {
      const created = await source.add(zadanieId, tresc, mentions);
      seq.next();
      stickToEnd.current = true;
      setKomentarze((prev) => [...prev, created]);
      // Also when the card was closed while sending: the added text must not come back as a draft.
      usunWyslanySzkic(miejsce, text);
      pokazSzkic(box);
    } catch {
      notify.error(t.zadCommentSendError);
    } finally {
      setIsSending(false);
    }
  };

  const remove = async (id: number) => {
    setConfirmId(null);
    try {
      await source.remove(id);
      seq.next();
      setKomentarze((prev) => prev.filter((k) => k.id !== id));
    } catch {
      notify.error(t.zadCommentDeleteError);
    }
  };

  const locale = language === 'en' ? 'en-GB' : 'pl-PL';
  // The bubble carries the time only; the date is said once per day, on a divider.
  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const dayKey = (iso: string) => new Date(iso).toDateString();
  const formatDay = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });

  const tooLong = draftLength > ZADANIE_KOMENTARZ_MAX_LENGTH;

  return (
    <div className={`zad-comments${bare ? ' zad-comments--bare' : ''}`}>
      {!bare && (
        <div className="zad-comments__title">
          {t.zadComments}
          {komentarze.length > 0 && <span className="zad-comments__count">{komentarze.length}</span>}
        </div>
      )}

      <div className="zad-comments__list" ref={list}>
        {isLoading ? (
          <div className="zad-comments__empty">
            <Spinner className="zad-upload__spinner" />
          </div>
        ) : loadFailed ? (
          <div className="zad-comments__empty zad-comments__empty--error">{t.zadCommentLoadError}</div>
        ) : komentarze.length === 0 ? (
          <div className="zad-comments__empty">{t.zadCommentsEmpty}</div>
        ) : (
          komentarze.map((k, index) => {
            const newDay = index === 0 || dayKey(komentarze[index - 1].createdAt) !== dayKey(k.createdAt);
            const author = usersByEmail.get(k.autorEmail.trim().toLowerCase());
            const mine = same(k.autorEmail, userEmail);
            const labels = k.mentions.flatMap((email) => {
              const u = usersByEmail.get(email.trim().toLowerCase());
              return u ? [{ label: personLabel(u), me: same(u.email, userEmail) }] : [];
            });
            return (
              <React.Fragment key={k.id}>
                {newDay && (
                  <div className="zad-comments__day" role="separator">
                    <span>{formatDay(k.createdAt)}</span>
                  </div>
                )}
              <div className={`zad-comment${mine ? ' zad-comment--mine' : ''}`}>
                {/* The person's colour bead, as on the card — not initials. */}
                <span
                  className={`zad-avatar zad-comment__avatar${author ? '' : ' zad-avatar--none'}`}
                  style={author ? { ['--avatar' as string]: personColor(author) } : undefined}
                  aria-hidden="true"
                />
                <div className="zad-comment__main">
                  <div className="zad-comment__meta">
                    <span className="zad-comment__author">
                      {author ? personLabel(author) : k.autorEmail}
                    </span>
                    <span className="zad-comment__time">{formatTime(k.createdAt)}</span>
                    {mine &&
                      (confirmId === k.id ? (
                        <span className="zad-comment__confirm">
                          {t.zadCommentDeleteConfirm}
                          <button
                            type="button"
                            className="zad-comment__link zad-comment__link--danger"
                            onClick={() => void remove(k.id)}
                          >
                            {t.zadCommentDeleteYes}
                          </button>
                          <button
                            type="button"
                            className="zad-comment__link"
                            onClick={() => setConfirmId(null)}
                          >
                            {t.cancel}
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="zad-icon-btn zad-icon-btn--danger zad-comment__delete"
                          data-tip={t.zadCommentDelete}
                          aria-label={t.zadCommentDelete}
                          onClick={() => setConfirmId(k.id)}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      ))}
                  </div>
                  <div className="zad-comment__text">
                    <MentionText text={k.tresc} labels={labels} />
                  </div>
                </div>
              </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      <div className="zad-comments__compose">
        <MentionEditor
          ref={editor}
          users={users}
          userEmail={userEmail}
          placeholder={t.zadCommentPlaceholder}
          ariaLabel={t.zadComments}
          noMatchLabel={t.zadNoPersonFound}
          disabled={isSending}
          autoFocus={autoFocus}
          initial={szkic ?? undefined}
          onChange={(wartosc) => zapiszSzkic(miejsce, wartosc)}
          onLengthChange={setDraftLength}
          onSubmit={() => void send()}
        />
        <div className="zad-comments__actions">
          <span className={`zad-upload__hint${tooLong ? ' zad-comments__hint--error' : ''}`}>
            {draftLength > ZADANIE_KOMENTARZ_MAX_LENGTH * 0.9
              ? `${draftLength}/${ZADANIE_KOMENTARZ_MAX_LENGTH}`
              : t.zadCommentHint}
          </span>
          <button
            type="button"
            className="button button-primary button-small"
            onClick={() => void send()}
            disabled={isSending || draftLength === 0 || tooLong}
          >
            <Icon name="mail" size={13} /> {t.zadCommentSend}
          </button>
        </div>
      </div>
    </div>
  );
};

/** One conversation, one box: another one (or another person) starts afresh, with its own draft. */
const ZadanieKomentarze: React.FC<Props> = (props) => (
  <Rozmowa key={`${props.userEmail}|${(props.source ?? zrodloZadania).rodzaj}|${props.zadanieId}`} {...props} />
);

export default ZadanieKomentarze;
