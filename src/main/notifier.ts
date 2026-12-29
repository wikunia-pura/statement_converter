import Store from 'electron-store';
import log from 'electron-log';
import {
  SPOTKANIE_MATERIALY_STATUSES,
  AppUser,
  CzatNowa,
  KsiegowaniePriorytet,
  KsiegowanieUwaga,
  NotificationTarget,
  PocztaKomentarz,
  Spotkanie,
  SpotkanieMaterialyKrok,
  SpotkanieTyp,
  Zadanie,
  ZadanieKomentarz,
} from '../shared/types';
import type { PocztaWiadomosc } from '../shared/poczta';
import { czatDoPowiadomienia } from '../shared/czat';
import { addToInbox, markInboxRead } from './notificationInbox';
import { dayKey, isOverdue } from '../shared/zadania';
import { personLabel } from '../shared/app-users';
import { showSystemNotification } from './systemNotification';
import { NotificationId, NotificationPrefs, isNotificationEnabled } from '../shared/notifications';
import {
  terminWysylkiDeadline,
  hasMaterialyOutstanding,
} from '../shared/calendar';

/**
 * Operating-system notifications.
 *
 * Everyone shares one cloud database and nothing pushes to the desktop, so this
 * polls: every minute the main process reads what the signed-in person cares
 * about and compares it with what it saw last time. That is also what makes the
 * notifications survive a closed app — the picture is persisted per mailbox, so
 * what changed while the app was off is announced on the next start.
 *
 * Zadania — three things are worth interrupting for, only for tasks assigned to me:
 *   - a task was assigned to me,
 *   - a task assigned to me was changed by SOMEONE ELSE,
 *   - a task assigned to me is past its deadline and not done (once per deadline).
 * Comments add two more, both about what SOMEONE ELSE wrote:
 *   - I was tagged (@) in a comment — on any task, assigned to me or not,
 *   - a comment was left on a task assigned to me, tag or no tag.
 * A comment that does both notifies once, as the tag.
 *
 * Czat — somebody wrote to me alone, or tagged me (@) in a conversation I am in,
 * unless I have read it by then. Asked about more often than the rest, and shown
 * apart from it: never in the bell's list (the chat has its own icon beside it).
 *
 * Księgowania — what the team does on the month's list, whoever it concerns:
 *   - a community was flagged as a priority,
 *   - a priority got a note (written or changed),
 *   - a community got a plain note.
 * And one about me: I was tagged (@) in a priority's note or a community's note,
 * new or edited. A note that both tags me and is news notifies once, as the tag.
 *
 * Kalendarz — the materials of any meeting, whoever takes part in it:
 *   - someone marked them ready to be prepared,
 *   - someone marked them prepared,
 *   - someone marked them sent.
 * And the deadlines and dates of any meeting still ahead:
 *   - the sending deadline is 3 days away or less and the materials are not sent,
 *   - the deadline has passed and the materials are not sent,
 *   - someone else moved the meeting's date.
 * The deadline is the meeting's sending deadline (`terminWysylkiDeadline`): the day set on the
 * meeting, else its kind's notice period. Each deadline notice shows once per
 * meeting and deadline — moving the deadline may announce it again.
 *
 * My own edits never notify me. Every notification has a switch in Ustawienia →
 * Powiadomienia, per person (the task ones and the dashboard tag are locked on, the rest start off).
 * A switched-off one is still noticed — the picture moves on — so switching it
 * back on does not replay what happened while it was off.
 */

const POLL_MS = 60_000;
/** A chat message is waited for: the chat alone is read this often between the polls. */
const CZAT_MS = 20_000;
/** The session is restored shortly after launch; polling earlier only logs a failure. */
const FIRST_POLL_MS = 8_000;
/** More than this at once becomes one summary, so a restored backup is not a barrage. */
const MAX_INDIVIDUAL = 3;
/** How close the sending deadline has to be for the "approaching" notice. */
const SOON_MS = 3 * 24 * 60 * 60 * 1000;
/** Kinds change rarely and deadlines are days apart: re-read them at most this often. */
const TERMINY_CONTEXT_MS = 10 * 60_000;
/**
 * How far back the meetings are read. Materials and dates move before a meeting,
 * not long after it; a meeting further back than this is no longer news.
 */
const SPOTKANIA_PAST_MS = 30 * 24 * 60 * 60 * 1000;

/** The month before `YYYY-MM` — priorities are read from there on. */
function previousMonthKey(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

interface PersonState {
  /** Task id → `updatedAt` as last seen, for the tasks assigned to this person. */
  seen: Record<string, string>;
  /** `id|deadline` of overdue notifications already shown. */
  overdue: string[];
  /**
   * Highest comment id already dealt with. Absent until the first comment poll,
   * which only takes the baseline — a person who has never had comment
   * notifications is not greeted with the whole history of the board.
   */
  lastCommentId?: number;
  /** The same cursor for the comments under mails (Poczta). */
  lastPocztaCommentId?: number;
  /**
   * The same cursor for the chat messages. Not `lastCzatId`, which up to 16.0.0
   * moved only with a tag: read on from it, days-old messages would be news.
   */
  lastCzatNowaId?: number;
  /**
   * Priority id → fingerprint of its note, as last seen. Absent until the first
   * Księgowania poll, which only takes the baseline.
   */
  priorytety?: Record<string, string>;
  /** Highest community-note id already dealt with; absent until the baseline. */
  lastUwagaId?: number;
  /**
   * `prio:<id>` / `uwaga:<id>` of the dashboard notes that tag me, as last seen —
   * a key that appears is a new tag, whether the note is new or edited. Absent
   * until the first poll that reads it, which only takes the baseline.
   */
  ksTagged?: string[];
  /**
   * Meeting id → `status|changedAt` of its materials, as last seen. Absent until
   * the first Kalendarz poll, which only takes the baseline.
   */
  materialy?: Record<string, string>;
  /**
   * `kind|meetingId|deadline` of the deadline notices already shown, pruned to
   * what is still true — like `overdue` for tasks.
   */
  terminy?: string[];
  /**
   * Meeting id → `terminZmienionyAt` as last seen. Absent until the first poll
   * that reads it, which only takes the baseline.
   */
  terminZmiany?: Record<string, string>;
  /**
   * Ids of the mails assigned to me by somebody else, as last seen — one that
   * appears is news. Absent until the first poll, which only takes the baseline.
   */
  poczta?: string[];
  /** The `restoredAt` this person's picture was last retaken for (see `markRestored`). */
  restoreSeen?: string;
}

interface StoreSchema {
  people: Record<string, PersonState>;
  /**
   * When a backup was last restored on this machine. Every row came back with a
   * new id, so a person whose `restoreSeen` differs gets one silent poll first.
   */
  restoredAt?: string;
}

/** Where a click on a notification goes. */
export type NotifierTarget = NotificationTarget;

/**
 * What the notifier reads. Every minute, on every machine, all day — so each
 * read is filtered in the database to what can still be news: the person's own
 * cards, the comments and notes after the last one seen, the priorities from
 * last month on, the meetings from a month back on. Never a whole table.
 */
interface Deps {
  getEmail: () => Promise<string | null>;
  /** The whole board — only for the on-demand test notification. */
  getZadania: () => Promise<Zadanie[]>;
  /** The cards assigned to this mailbox (archived ones included — see `diff`). */
  getZadaniaPrzypisane: (email: string) => Promise<Zadanie[]>;
  /** The cards with these ids — the ones fresh comments are on. */
  getZadaniaByIds: (ids: number[]) => Promise<Zadanie[]>;
  /** Comments with an id above `afterId`, oldest first. */
  getKomentarzeAfter: (afterId: number) => Promise<ZadanieKomentarz[]>;
  /** Id of the newest comment (0 for none) — the baseline of a first poll. */
  getLatestKomentarzId: () => Promise<number>;
  /** Comments under mails with an id above `afterId`, oldest first. */
  getPocztaKomentarzeAfter: (afterId: number) => Promise<PocztaKomentarz[]>;
  /** Id of the newest comment under a mail (0 for none) — the baseline of a first poll. */
  getLatestPocztaKomentarzId: () => Promise<number>;
  /** The mails with these ids — the ones fresh comments are under. */
  getPocztaByIds: (ids: number[]) => Promise<PocztaWiadomosc[]>;
  /** Chat messages with an id above `afterId` in this mailbox's conversations, oldest first, one's own included. */
  getCzatNowe: (email: string, afterId: number) => Promise<CzatNowa[]>;
  /** Id of the newest chat message the person can see (0 for none) — the baseline of a first poll. */
  getLatestCzatId: () => Promise<number>;
  /** Priorities of `fromMonthKey` and later. */
  getPriorytety: (fromMonthKey: string) => Promise<KsiegowaniePriorytet[]>;
  /** Community notes with an id above `afterId`. */
  getUwagiAfter: (afterId: number) => Promise<KsiegowanieUwaga[]>;
  /** Community notes that tag this mailbox. */
  getUwagiTagging: (email: string) => Promise<KsiegowanieUwaga[]>;
  /** Id of the newest community note (0 for none) — the baseline of a first poll. */
  getLatestUwagaId: () => Promise<number>;
  /** The mails assigned to this mailbox (open ones). */
  getPocztaPrzypisane: (email: string) => Promise<PocztaWiadomosc[]>;
  /** Meetings starting at `fromIso` or later. */
  getSpotkania: (fromIso: string) => Promise<Spotkanie[]>;
  /** Meeting kinds — they carry the notice period the deadline comes from. */
  getSpotkaniaTypy: () => Promise<SpotkanieTyp[]>;
  /** The person's own notification switches, from their account. */
  getNotificationPrefs: (email: string) => Promise<NotificationPrefs>;
  /** The accounts, for names — "Anna przypisała Ci…". Read once per poll, and only when a poll has news. */
  getAppUsers: () => Promise<AppUser[]>;
  getLanguage: () => 'pl' | 'en';
  /** Bring the window forward and open what the notification was about. */
  onOpen: (target: NotifierTarget) => void;
  /** The app's window is in front, so a chat message may be on screen right now. */
  isWindowFocused: () => boolean;
  /** The bell's list changed — tell the window. */
  onInboxChanged: () => void;
  /** A chat message was announced: the light on the app's icon should not lag behind it. */
  onCzatShown: () => void;
}

const TEXT = {
  pl: {
    pocztaTitle: 'Przypisano Ci wiadomość',
    pocztaBody: (who: string, subject: string) => `${who}: ${subject}`,
    pocztaNoSubject: '(bez tematu)',
    assignedTitle: 'Przypisano Ci zadanie',
    assignedBy: (who: string, title: string) => `${who}: ${title}`,
    changedTitle: 'Zadanie zostało zmienione',
    changedBy: (who: string, title: string) => `${who} zmienił(a): ${title}`,
    overdueTitle: 'Zadanie przeterminowane',
    overdueBody: (title: string, due: string) => `${title} (termin: ${due})`,
    mentionTitle: 'Oznaczono Cię w komentarzu',
    commentTitle: 'Nowy komentarz w Twoim zadaniu',
    pocztaCommentTitle: 'Nowy komentarz do Twojej wiadomości',
    commentBody: (who: string, title: string, text: string) => `${who} w „${title}”: ${text}`,
    priorytetTitle: 'Wspólnota oznaczona jako priorytet',
    priorytetBody: (who: string, name: string, month: string) =>
      `${who} oznaczył(a) „${name}” jako priorytet (${month})`,
    priorytetNotatkaTitle: 'Notatka w priorytecie',
    priorytetNotatkaBody: (who: string, name: string, text: string) =>
      `${who} – „${name}”: ${text}`,
    uwagaTitle: 'Nowa notatka do wspólnoty',
    uwagaBody: (who: string, name: string, text: string) => `${who} – „${name}”: ${text}`,
    ksMentionTitle: 'Oznaczono Cię na Pulpicie',
    czatMentionTitle: 'Oznaczono Cię na Czacie',
    czatTitle: 'Nowa wiadomość na Czacie',
    czatTitleMany: (n: number) => `Nowe wiadomości na Czacie (${n})`,
    czatSummaryTitle: 'Nowe wiadomości na Czacie',
    czatSummaryBody: (n: number) => `Rozmowy z nowymi wiadomościami: ${n}`,
    czatOgolny: 'Biuro INTER-EJ',
    materialyTitle: {
      do_przygotowania: 'Materiały gotowe do przygotowania',
      przygotowane: 'Materiały przygotowane',
      wyslane: 'Materiały wysłane',
    },
    materialyBody: (who: string, name: string, when: string) => `${who} – „${name}” (${when})`,
    materialySoonTitle: 'Zbliża się termin materiałów',
    materialyLateTitle: 'Materiały po terminie',
    deadlineBody: (name: string, when: string, due: string) =>
      `„${name}” (${when}) – termin wysyłki: ${due}`,
    terminZmienionyTitle: 'Zmiana terminu spotkania',
    terminZmienionyBody: (who: string, name: string, from: string, to: string) =>
      `${who} – „${name}”: ${from} → ${to}`,
    materialyTestBody: (name: string, when: string) =>
      `Test – kliknij, aby otworzyć spotkanie „${name}” (${when})`,
    materialyTestBodyEmpty: 'Test – kliknij, aby otworzyć Kalendarz (brak spotkań do pokazania).',
    testTitle: 'Powiadomienie testowe',
    testBody: (title: string) => `Kliknij, aby otworzyć podgląd zadania: ${title}`,
    testBodyEmpty: 'Kliknij, aby otworzyć tablicę zadań (brak zadań do pokazania).',
    summaryTitle: 'Powiadomienia',
    summaryBody: (n: number) => `Masz ${n} nowych powiadomień.`,
  },
  en: {
    pocztaTitle: 'A message was assigned to you',
    pocztaBody: (who: string, subject: string) => `${who}: ${subject}`,
    pocztaNoSubject: '(no subject)',
    assignedTitle: 'A task was assigned to you',
    assignedBy: (who: string, title: string) => `${who}: ${title}`,
    changedTitle: 'A task was changed',
    changedBy: (who: string, title: string) => `${who} changed: ${title}`,
    overdueTitle: 'Task overdue',
    overdueBody: (title: string, due: string) => `${title} (due: ${due})`,
    mentionTitle: 'You were tagged in a comment',
    commentTitle: 'New comment on your task',
    pocztaCommentTitle: 'New comment on your message',
    commentBody: (who: string, title: string, text: string) => `${who} on "${title}": ${text}`,
    priorytetTitle: 'Community flagged as a priority',
    priorytetBody: (who: string, name: string, month: string) =>
      `${who} flagged "${name}" as a priority (${month})`,
    priorytetNotatkaTitle: 'Note on a priority',
    priorytetNotatkaBody: (who: string, name: string, text: string) =>
      `${who} – "${name}": ${text}`,
    uwagaTitle: 'New note on a community',
    uwagaBody: (who: string, name: string, text: string) => `${who} – "${name}": ${text}`,
    ksMentionTitle: 'You were tagged on the dashboard',
    czatMentionTitle: 'You were tagged in the chat',
    czatTitle: 'New chat message',
    czatTitleMany: (n: number) => `New chat messages (${n})`,
    czatSummaryTitle: 'New chat messages',
    czatSummaryBody: (n: number) => `Conversations with new messages: ${n}`,
    czatOgolny: 'Biuro INTER-EJ',
    materialyTitle: {
      do_przygotowania: 'Materials ready to be prepared',
      przygotowane: 'Materials prepared',
      wyslane: 'Materials sent',
    },
    materialyBody: (who: string, name: string, when: string) => `${who} – "${name}" (${when})`,
    materialySoonTitle: 'Materials deadline approaching',
    materialyLateTitle: 'Materials overdue',
    deadlineBody: (name: string, when: string, due: string) =>
      `"${name}" (${when}) – sending deadline: ${due}`,
    terminZmienionyTitle: 'Meeting date changed',
    terminZmienionyBody: (who: string, name: string, from: string, to: string) =>
      `${who} – "${name}": ${from} → ${to}`,
    materialyTestBody: (name: string, when: string) =>
      `Test – click to open the meeting "${name}" (${when})`,
    materialyTestBodyEmpty: 'Test – click to open the Calendar (no meeting to show).',
    testTitle: 'Test notification',
    testBody: (title: string) => `Click to open the task preview: ${title}`,
    testBodyEmpty: 'Click to open the task board (there is no task to show).',
    summaryTitle: 'Notifications',
    summaryBody: (n: number) => `You have ${n} new notifications.`,
  },
} as const;

interface Event {
  id: NotificationId;
  title: string;
  body: string;
  target: NotifierTarget;
}

/** A comment or note as a one-line preview: whitespace collapsed, cut to fit a toast. */
function snippet(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Short stand-in for a note's text, so the store never keeps the notes themselves. */
function fingerprint(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}

const mailbox = (value: string | null | undefined): string => (value ?? '').trim().toLowerCase();

/** Each announced materials step, and the switch in Ustawienia that governs it. */
const MATERIALY_NOTIFICATION: Record<SpotkanieMaterialyKrok, NotificationId> = {
  do_przygotowania: 'spotkanieMaterialyDoPrzygotowania',
  przygotowane: 'spotkanieMaterialyPrzygotowane',
  wyslane: 'spotkanieMaterialyWyslane',
};

function isMaterialyKrok(value: string): value is SpotkanieMaterialyKrok {
  return value in MATERIALY_NOTIFICATION;
}

/** A deadline as the toast shows it — the day only. */
function deadlineDay(deadline: Date, lang: 'pl' | 'en'): string {
  return deadline.toLocaleDateString(lang === 'en' ? 'en-GB' : 'pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** A meeting's start as the toast shows it. */
function meetingWhen(startsAt: string, lang: 'pl' | 'en'): string {
  return new Date(startsAt).toLocaleString(lang === 'en' ? 'en-GB' : 'pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export class Notifier {
  // The store keeps its original name: it already holds what people have seen,
  // and renaming it would announce every task on the board again.
  private readonly store = new Store<StoreSchema>({
    name: 'zadania-notifier',
    defaults: { people: {} },
  });
  private timer: NodeJS.Timeout | null = null;
  private typyCache: { at: number; value: SpotkanieTyp[] } | null = null;
  private running = false;
  /** When the last whole poll started; between them only the chat is read. */
  private ostatniPelny = 0;
  /** Chat messages held back one round while the window is in front (see `czatDoPowiadomienia`). */
  private czatOdlozone: ReadonlySet<number> = new Set();
  /**
   * A restore is writing right now (see `beginRestore`): every poll meanwhile
   * only takes the picture, however long the restore runs.
   */
  private restoring = false;
  /** The accounts, read at most once per poll — and only if something needs a name. */
  private users: Promise<AppUser[]> | null = null;

  constructor(private readonly deps: Deps) {}

  /**
   * A backup was just restored: every card, comment, note and meeting is back
   * with a new id, and the next poll would announce them all as news. Instead
   * the next poll of each person takes a fresh picture and shows nothing. Called
   * before the restore and again after it, so a poll running meanwhile — over
   * half-restored tables — is silenced too.
   *
   * Only this machine knows: another computer polling the same database still
   * sees the new ids as news — and, past three of them, shows one summary
   * rather than a barrage.
   */
  markRestored(): void {
    this.store.set('restoredAt', new Date().toISOString());
  }

  /**
   * Around a restore: polls while it runs read half-restored tables (new ids next
   * to old ones) and must not announce anything; `endRestore` then marks the
   * restore so the first poll after it retakes the picture in silence too.
   */
  beginRestore(): void {
    this.restoring = true;
    this.markRestored();
  }

  endRestore(): void {
    this.restoring = false;
    this.markRestored();
  }

  /** Display name of a mailbox (typed name, else the mailbox). */
  private async resolveName(email: string): Promise<string> {
    if (!this.users) this.users = this.deps.getAppUsers().catch(() => []);
    return nameForMailbox(await this.users, email);
  }

  start(): void {
    if (this.timer) return;
    setTimeout(() => void this.poll(), FIRST_POLL_MS);
    this.timer = setInterval(() => {
      // A little slack: timers drift, and a whole poll must not slip by a round.
      if (Date.now() - this.ostatniPelny >= POLL_MS - CZAT_MS / 2) void this.poll();
      else void this.pollCzat();
    }, CZAT_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** The chat alone, between two whole polls. Never alongside one: both write the person's picture. */
  private async pollCzat(): Promise<void> {
    if (this.running || this.restoring) return;
    this.running = true;
    this.users = null;
    try {
      const email = mailbox(await this.deps.getEmail());
      if (!email) return;
      // After a restore the whole poll retakes the picture first (see `poll`).
      const restoredAt = this.store.get('restoredAt');
      if (restoredAt && this.store.get('people')[email]?.restoreSeen !== restoredAt) return;
      const events = await this.diffCzat(email);
      // A restore that started meanwhile: what was read is its doing, not news.
      if (this.restoring || this.store.get('restoredAt') !== restoredAt) return;
      await this.announce(events, email);
    } catch (error) {
      log.warn('[NOTIFIER] Czat check failed:', error instanceof Error ? error.message : error);
    } finally {
      this.running = false;
    }
  }

  private async poll(): Promise<void> {
    // A slow read must not stack a second one on top of it.
    if (this.running) return;
    this.running = true;
    this.ostatniPelny = Date.now();
    this.users = null;
    try {
      const email = mailbox(await this.deps.getEmail());
      if (!email) return;
      // After a restore the whole picture is retaken in silence (see markRestored).
      const restoredAt = this.store.get('restoredAt');
      const retake = !!restoredAt && this.store.get('people')[email]?.restoreSeen !== restoredAt;
      const mine = (await this.deps.getZadaniaPrzypisane(email)).filter(
        (z) => mailbox(z.przypisanyEmail) === email,
      );
      const events = await this.diff(email, mine);
      // Each source apart from the others: comments and Księgowania live in tables
      // of their own, and one that is missing (its SQL not run yet) must not
      // silence everything else.
      try {
        events.push(...(await this.diffComments(email)));
      } catch (error) {
        log.warn('[NOTIFIER] comment check failed:', error instanceof Error ? error.message : error);
      }
      try {
        events.push(...(await this.diffPocztaKomentarze(email)));
      } catch (error) {
        log.warn('[NOTIFIER] Poczta comment check failed:', error instanceof Error ? error.message : error);
      }
      try {
        events.push(...(await this.diffPoczta(email)));
      } catch (error) {
        log.warn('[NOTIFIER] Poczta check failed:', error instanceof Error ? error.message : error);
      }
      try {
        events.push(...(await this.diffCzat(email, retake)));
      } catch (error) {
        log.warn('[NOTIFIER] Czat check failed:', error instanceof Error ? error.message : error);
      }
      try {
        events.push(...(await this.diffKsiegowania(email)));
      } catch (error) {
        log.warn(
          '[NOTIFIER] Księgowania check failed:',
          error instanceof Error ? error.message : error,
        );
      }
      try {
        const spotkania = await this.deps.getSpotkania(new Date(Date.now() - SPOTKANIA_PAST_MS).toISOString());
        events.push(...(await this.diffMaterialy(email, spotkania)));
        // Apart from the steps: it reads the meeting kinds too, and that failing
        // must not silence the materials steps.
        try {
          events.push(...(await this.diffTerminy(email, spotkania, await this.typy())));
        } catch (error) {
          log.warn(
            '[NOTIFIER] Kalendarz deadline check failed:',
            error instanceof Error ? error.message : error,
          );
        }
      } catch (error) {
        log.warn(
          '[NOTIFIER] Kalendarz check failed:',
          error instanceof Error ? error.message : error,
        );
      }
      if (retake || this.restoring || this.store.get('restoredAt') !== restoredAt) {
        // The picture is taken; the news it holds is the restore itself. A restore
        // that started while this poll ran gets its own silent poll next time.
        if (retake) {
          const people = this.store.get('people');
          people[email] = { ...people[email], restoreSeen: restoredAt };
          this.store.set('people', people);
        }
        if (events.length > 0) log.info(`[NOTIFIER] ${events.length} change(s) after a restore taken in silence`);
        return;
      }
      await this.announce(events, email);
    } catch (error) {
      // Quiet on purpose: an offline machine or a dead session is not worth a
      // notification of its own, and the next poll tries again.
      log.warn('[NOTIFIER] poll failed:', error instanceof Error ? error.message : error);
    } finally {
      this.running = false;
    }
  }

  /** Shows what the person has switched on. */
  private async announce(events: Event[], email: string): Promise<void> {
    // Read after the diffs, and only when there is something to show. If the read
    // fails the defaults apply (the opt-in ones stay off) — a notification that
    // was meant to be off must never get through because the lookup broke.
    if (events.length === 0) return;
    let prefs: NotificationPrefs = {};
    try {
      prefs = await this.deps.getNotificationPrefs(email);
    } catch (error) {
      log.warn(
        '[NOTIFIER] switches not read, using defaults:',
        error instanceof Error ? error.message : error,
      );
    }
    const wlaczone = events.filter((e) => isNotificationEnabled(prefs, e.id));
    this.showCzat(wlaczone.filter((e) => e.target.view === 'czat'));
    this.show(wlaczone.filter((e) => e.target.view !== 'czat'), email);
  }

  private async diff(email: string, mine: Zadanie[]): Promise<Event[]> {
    const text = TEXT[this.deps.getLanguage()];
    const people = this.store.get('people');
    const previous = people[email];
    const events: Event[] = [];
    const today = dayKey();

    const seen: Record<string, string> = {};
    const overdueNotified = new Set(previous?.overdue ?? []);
    const overdueNow = new Set<string>();

    for (const z of mine) {
      seen[String(z.id)] = z.updatedAt;
      // Put away on purpose: no news about it, but it stays in `seen` so that
      // bringing it back is not announced as a card that was just assigned.
      if (z.zarchiwizowane) continue;
      const byMe = mailbox(z.updatedBy) === email;
      const target: NotifierTarget = { view: 'zadania', zadanieId: z.id };

      // The very first run for a person only takes the picture: announcing every
      // card already on their board would greet them with a wall of old news.
      if (previous && !byMe) {
        const before = previous.seen[String(z.id)];
        if (before === undefined) {
          const who = await this.resolveName(z.updatedBy || z.createdBy);
          events.push({
            id: 'zadanieAssigned',
            title: text.assignedTitle,
            body: text.assignedBy(who, z.tytul),
            target,
          });
        } else if (before !== z.updatedAt) {
          const who = await this.resolveName(z.updatedBy);
          events.push({
            id: 'zadanieChanged',
            title: text.changedTitle,
            body: text.changedBy(who, z.tytul),
            target,
          });
        }
      }

      if (z.termin && isOverdue(z, today)) {
        const key = `${z.id}|${z.termin}`;
        overdueNow.add(key);
        if (!overdueNotified.has(key)) {
          const [y, m, d] = z.termin.split('-');
          const due = this.deps.getLanguage() === 'en' ? `${d}/${m}/${y}` : `${d}.${m}.${y}`;
          events.push({
            id: 'zadanieOverdue',
            title: text.overdueTitle,
            body: text.overdueBody(z.tytul, due),
            target,
          });
        }
      }
    }

    // Pruned to what is overdue NOW: a task whose deadline moves, or that is done
    // and later reopened, is allowed to be announced again.
    people[email] = { ...previous, seen, overdue: [...overdueNow] };
    this.store.set('people', people);
    return events;
  }

  /**
   * New comments since the last poll that are worth a toast to this person.
   * Reads the state `diff` has just written, so it must run after it. Only the
   * cards those comments are on are read.
   */
  private async diffComments(email: string): Promise<Event[]> {
    const people = this.store.get('people');
    const state = people[email];
    if (!state) return [];

    if (state.lastCommentId === undefined) {
      people[email] = { ...state, lastCommentId: await this.deps.getLatestKomentarzId() };
      this.store.set('people', people);
      return [];
    }

    const fresh = await this.deps.getKomentarzeAfter(state.lastCommentId);
    if (fresh.length === 0) return [];

    const text = TEXT[this.deps.getLanguage()];
    const others = fresh.filter((c) => mailbox(c.autorEmail) !== email);
    const cards = others.length > 0 ? await this.deps.getZadaniaByIds(others.map((c) => c.zadanieId)) : [];
    const byId = new Map(cards.map((z) => [z.id, z] as const));
    const events: Event[] = [];
    for (const c of others) {
      const task = byId.get(c.zadanieId);
      if (!task) continue; // the card was deleted since

      const tagged = c.mentions.some((m) => mailbox(m) === email);
      const onMine = mailbox(task.przypisanyEmail) === email;
      if (!tagged && !onMine) continue;

      const who = await this.resolveName(c.autorEmail);
      events.push({
        id: tagged ? 'zadanieMention' : 'zadanieComment',
        title: tagged ? text.mentionTitle : text.commentTitle,
        body: text.commentBody(who, task.tytul, snippet(c.tresc)),
        target: { view: 'zadania', zadanieId: task.id },
      });
    }

    // Advanced past the comments that did not concern me too, or every poll
    // would fetch them again.
    people[email] = { ...state, lastCommentId: fresh[fresh.length - 1].id };
    this.store.set('people', people);
    return events;
  }

  /**
   * New comments under mails since the last poll that concern this person: they
   * are tagged in it, or the mail is assigned to them. Same cursor logic as the
   * task comments: the first poll only takes the baseline, and the cursor moves
   * past the comments that did not concern anyone here.
   */
  private async diffPocztaKomentarze(email: string): Promise<Event[]> {
    const people = this.store.get('people');
    const state = people[email];
    if (!state) return [];

    if (state.lastPocztaCommentId === undefined) {
      people[email] = { ...state, lastPocztaCommentId: await this.deps.getLatestPocztaKomentarzId() };
      this.store.set('people', people);
      return [];
    }

    const fresh = await this.deps.getPocztaKomentarzeAfter(state.lastPocztaCommentId);
    if (fresh.length === 0) return [];

    const text = TEXT[this.deps.getLanguage()];
    const others = fresh.filter((c) => mailbox(c.autorEmail) !== email);
    const mails = others.length > 0 ? await this.deps.getPocztaByIds(others.map((c) => c.wiadomoscId)) : [];
    const byId = new Map(mails.map((m) => [m.id, m] as const));
    const events: Event[] = [];
    for (const c of others) {
      const mail = byId.get(c.wiadomoscId);
      if (!mail) continue; // the mail is gone since

      const tagged = c.mentions.some((m) => mailbox(m) === email);
      const onMine = mailbox(mail.przypisanyEmail) === email;
      if (!tagged && !onMine) continue;

      events.push({
        id: tagged ? 'pocztaMention' : 'pocztaComment',
        title: tagged ? text.mentionTitle : text.pocztaCommentTitle,
        body: text.commentBody(
          await this.resolveName(c.autorEmail),
          mail.temat.trim() || text.pocztaNoSubject,
          snippet(c.tresc),
        ),
        target: { view: 'poczta' },
      });
    }

    const latest = this.store.get('people');
    latest[email] = { ...latest[email], lastPocztaCommentId: fresh[fresh.length - 1].id };
    this.store.set('people', latest);
    return events;
  }

  /**
   * Chat messages since the last read that are for this person: written to them
   * alone, or tagging them. One read meanwhile — in the open window, or on
   * another computer — is no news any more. One event per conversation.
   *
   * `wCiszy`: only the picture is taken (a restore), so nothing is held back for
   * the next round, which would announce it.
   */
  private async diffCzat(email: string, wCiszy = false): Promise<Event[]> {
    const state = this.store.get('people')[email];
    if (!state) return [];
    const remember = (lastCzatNowaId: number) => {
      const latest = this.store.get('people');
      latest[email] = { ...latest[email], lastCzatNowaId };
      this.store.set('people', latest);
    };
    if (state.lastCzatNowaId === undefined) {
      remember(await this.deps.getLatestCzatId());
      return [];
    }
    const fresh = await this.deps.getCzatNowe(email, state.lastCzatNowaId);
    const { powiadomienia, odlozone, doId } = czatDoPowiadomienia(
      fresh,
      email,
      !wCiszy && !this.restoring && this.deps.isWindowFocused(),
      this.czatOdlozone,
    );
    this.czatOdlozone = odlozone;

    const text = TEXT[this.deps.getLanguage()];
    const events: Event[] = [];
    for (const { ostatnia: w, ile, oznaczenie } of powiadomienia) {
      const who = await this.resolveName(w.autorEmail);
      const where = w.rodzaj === 'ogolny' ? text.czatOgolny : w.nazwa;
      // Files alone carry no text: the first one's name says what came.
      const what = snippet(w.tresc) || `📎 ${w.zalaczniki[0]?.nazwa ?? ''}`;
      events.push({
        id: oznaczenie ? 'czatMention' : 'czatWiadomosc',
        title: oznaczenie ? text.czatMentionTitle : ile > 1 ? text.czatTitleMany(ile) : text.czatTitle,
        body: where ? text.commentBody(who, where, what) : `${who}: ${what}`,
        target: { view: 'czat', rozmowaId: w.rozmowaId },
      });
    }
    if (doId !== null) remember(doId);
    return events;
  }

  /**
   * Mails of the shared mailbox that were assigned to me since the last poll.
   * The first poll only takes the picture of what is assigned already.
   */
  private async diffPoczta(email: string): Promise<Event[]> {
    const people = this.store.get('people');
    const state = people[email];
    if (!state) return [];
    const mine = (await this.deps.getPocztaPrzypisane(email)).filter(
      (m) => mailbox(m.przypisanyEmail) === email,
    );
    const ids = mine.map((m) => String(m.id));
    const before = state.poczta === undefined ? null : new Set(state.poczta);
    const events: Event[] = [];
    const text = TEXT[this.deps.getLanguage()];
    // The first poll only takes the picture; what I assigned to myself is not news.
    if (before) {
      for (const m of mine) {
        if (before.has(String(m.id)) || mailbox(m.przypisanaPrzez) === email) continue;
        events.push({
          id: 'pocztaAssigned',
          title: text.pocztaTitle,
          body: text.pocztaBody(
            await this.resolveName(m.przypisanaPrzez ?? ''),
            m.temat.trim() || text.pocztaNoSubject,
          ),
          target: { view: 'poczta' },
        });
      }
    }
    const latest = this.store.get('people');
    latest[email] = { ...latest[email], poczta: ids };
    this.store.set('people', latest);
    return events;
  }

  /**
   * What the team did on the month's list since the last poll: a community
   * flagged, a priority's note written or changed, a plain note added.
   * Every read happens before anything is saved, so a failure on one of them
   * leaves the baseline untouched and nothing is lost.
   *
   * Read narrowly: the priorities from last month on (older months are not
   * worked on), the notes after the last one seen, and the notes that tag me
   * (a tag may be added to an old note — notes have no edit time to go by).
   */
  private async diffKsiegowania(email: string): Promise<Event[]> {
    const people = this.store.get('people');
    const state = people[email];
    if (!state) return [];

    const [priorytety, fresh, taggingMe, newestUwaga] = await Promise.all([
      this.deps.getPriorytety(previousMonthKey()),
      state.lastUwagaId === undefined ? Promise.resolve([]) : this.deps.getUwagiAfter(state.lastUwagaId),
      this.deps.getUwagiTagging(email),
      state.lastUwagaId === undefined ? this.deps.getLatestUwagaId() : Promise.resolve(state.lastUwagaId),
    ]);
    const snapshot: Record<string, string> = {};
    for (const p of priorytety) snapshot[String(p.id)] = fingerprint(p.notatka ?? '');

    const tagsMe = (mentions: string[] | undefined) => (mentions ?? []).some((m) => mailbox(m) === email);
    const tagged = [
      ...priorytety.filter((p) => (p.notatka ?? '').trim() && tagsMe(p.mentions)).map((p) => `prio:${p.id}`),
      ...taggingMe.filter((u) => tagsMe(u.mentions)).map((u) => `uwaga:${u.id}`),
    ];
    // Tags that were not there last time. None on the first poll: that one only
    // takes the picture.
    const before = state.ksTagged === undefined ? null : new Set(state.ksTagged);
    const newlyTagged = new Set(before ? tagged.filter((k) => !before.has(k)) : []);

    const events: Event[] = [];
    const text = TEXT[this.deps.getLanguage()];
    const target: NotifierTarget = { view: 'ksiegowania' };
    for (const p of priorytety) {
      if (!newlyTagged.has(`prio:${p.id}`)) continue;
      events.push({
        id: 'ksiegowaniaMention',
        title: text.ksMentionTitle,
        body: text.priorytetNotatkaBody(
          await this.resolveName(p.notatkaBy || p.createdBy || ''),
          p.adresNazwa,
          snippet(p.notatka),
        ),
        target,
      });
    }
    for (const u of taggingMe) {
      if (!newlyTagged.has(`uwaga:${u.id}`)) continue;
      events.push({
        id: 'ksiegowaniaMention',
        title: text.ksMentionTitle,
        body: text.uwagaBody(await this.resolveName(u.createdBy), u.adresNazwa, snippet(u.tresc)),
        target,
      });
    }

    // The first run only takes the picture, like the board's: nobody wants a
    // notification for every priority already on the list.
    if (state.priorytety !== undefined && state.lastUwagaId !== undefined) {
      for (const p of priorytety) {
        // Already announced as the tag.
        if (newlyTagged.has(`prio:${p.id}`)) continue;
        const before = state.priorytety[String(p.id)];
        if (before === undefined) {
          if (mailbox(p.createdBy) === email) continue;
          const [y, m] = p.monthKey.split('-');
          events.push({
            id: 'ksiegowaniaPriorytet',
            title: text.priorytetTitle,
            body: text.priorytetBody(
              await this.resolveName(p.createdBy),
              p.adresNazwa,
              `${m}.${y}`,
            ),
            target,
          });
        } else if (before !== snapshot[String(p.id)]) {
          // A note that was cleared is not news; one written or reworded by
          // somebody else is.
          if (!(p.notatka ?? '').trim() || mailbox(p.notatkaBy) === email) continue;
          events.push({
            id: 'ksiegowaniaPriorytetNotatka',
            title: text.priorytetNotatkaTitle,
            body: text.priorytetNotatkaBody(
              await this.resolveName(p.notatkaBy || p.createdBy || ''),
              p.adresNazwa,
              snippet(p.notatka),
            ),
            target,
          });
        }
      }

      for (const u of fresh) {
        if (u.id <= state.lastUwagaId || mailbox(u.createdBy) === email) continue;
        if (newlyTagged.has(`uwaga:${u.id}`)) continue;
        events.push({
          id: 'ksiegowaniaUwaga',
          title: text.uwagaTitle,
          body: text.uwagaBody(
            await this.resolveName(u.createdBy),
            u.adresNazwa,
            snippet(u.tresc),
          ),
          target,
        });
      }
    }

    // Pruned to the priorities that exist now, so a removed one does not pile up.
    people[email] = {
      ...state,
      priorytety: snapshot,
      lastUwagaId: fresh.reduce((max, u) => Math.max(max, u.id), Math.max(state.lastUwagaId ?? 0, newestUwaga)),
      // Only what tags me now, so a removed note or tag does not pile up — and a
      // tag taken off and put back is news again.
      ksTagged: tagged,
    };
    this.store.set('people', people);
    return events;
  }

  /**
   * Materials of any meeting that somebody else marked as ready to be prepared,
   * prepared or sent since the last poll — the whole office prepares them, not
   * only the people in the room. "Not needed" and "needed" are not news.
   */
  private async diffMaterialy(email: string, mine: Spotkanie[]): Promise<Event[]> {
    const people = this.store.get('people');
    const state = people[email];
    if (!state) return [];

    const snapshot: Record<string, string> = {};
    for (const s of mine) {
      snapshot[String(s.id)] = `${s.materialyStatus}|${s.materialyZmienioneAt ?? ''}`;
    }

    const events: Event[] = [];
    // The first run only takes the picture, like the other sources.
    if (state.materialy !== undefined) {
      const text = TEXT[this.deps.getLanguage()];
      const lang = this.deps.getLanguage();
      for (const s of mine) {
        const before = state.materialy[String(s.id)];
        // A meeting created since the last poll arrives with whatever it already
        // had: only a status changed on a meeting already seen is announced.
        // Checked first — `before` is what the step comparison below reads.
        if (before === undefined) continue;
        if (before === snapshot[String(s.id)]) continue;
        const krok = s.materialyStatus;
        if (!isMaterialyKrok(krok)) continue;
        // Only a step forward is news. Going back ("Cofnij" on the card) lands on
        // a step that was already announced once, and says nothing new.
        const rank = (status: string) =>
          SPOTKANIE_MATERIALY_STATUSES.indexOf(status as (typeof SPOTKANIE_MATERIALY_STATUSES)[number]);
        if (rank(krok) <= rank(before.split('|')[0])) continue;
        if (mailbox(s.materialyZmienioneBy) === email) continue;
        events.push({
          id: MATERIALY_NOTIFICATION[krok],
          title: text.materialyTitle[krok],
          body: text.materialyBody(
            await this.resolveName(s.materialyZmienioneBy ?? ''),
            s.nazwa,
            meetingWhen(s.startsAt, lang),
          ),
          target: { view: 'kalendarz', spotkanieId: s.id },
        });
      }
    }

    // Pruned to the meetings that exist now, so deleted ones do not pile up.
    people[email] = { ...state, materialy: snapshot };
    this.store.set('people', people);
    return events;
  }

  /** The meeting kinds the deadline check needs — they carry the notice period. */
  private async typy(): Promise<SpotkanieTyp[]> {
    if (this.typyCache && Date.now() - this.typyCache.at < TERMINY_CONTEXT_MS) {
      return this.typyCache.value;
    }
    const value = await this.deps.getSpotkaniaTypy();
    this.typyCache = { at: Date.now(), value };
    return value;
  }

  /**
   * Deadlines and moved dates. A deadline notice is raised for a meeting still
   * ahead, once per `kind|meeting|deadline`; a moved date is announced when
   * `terminZmienionyAt` changed since the last poll and someone else moved it.
   * Like the others, the very first run only takes the picture of moved dates;
   * the deadline notices need no baseline — they are about what is true now.
   */
  private async diffTerminy(
    email: string,
    spotkania: Spotkanie[],
    typy: SpotkanieTyp[],
  ): Promise<Event[]> {
    const people = this.store.get('people');
    const state = people[email];
    if (!state) return [];

    const lang = this.deps.getLanguage();
    const text = TEXT[lang];
    const now = new Date();
    const announced = new Set(state.terminy ?? []);
    const active = new Set<string>();
    const zmiany: Record<string, string> = {};
    const events: Event[] = [];

    for (const s of spotkania) {
      const target: NotifierTarget = { view: 'kalendarz', spotkanieId: s.id };
      const when = meetingWhen(s.startsAt, lang);

      zmiany[String(s.id)] = s.terminZmienionyAt ?? '';
      const before = state.terminZmiany?.[String(s.id)];
      if (
        before !== undefined &&
        s.terminZmienionyAt &&
        before !== s.terminZmienionyAt &&
        mailbox(s.terminZmienionyBy) !== email
      ) {
        events.push({
          id: 'spotkanieTerminZmieniony',
          title: text.terminZmienionyTitle,
          body: text.terminZmienionyBody(
            await this.resolveName(s.terminZmienionyBy ?? ''),
            s.nazwa,
            s.terminZmienionyZ ? meetingWhen(s.terminZmienionyZ, lang) : '—',
            when,
          ),
          target,
        });
      }

      // A meeting that has started is past being sent anything.
      if (new Date(s.startsAt).getTime() <= now.getTime()) continue;
      const deadline = terminWysylkiDeadline(s, typy);
      if (!deadline) continue;
      const due = deadlineDay(deadline, lang);
      const raise = (kind: string, id: NotificationId, title: string) => {
        const key = `${kind}|${s.id}|${deadline.toISOString()}`;
        active.add(key);
        if (announced.has(key)) return;
        events.push({ id, title, body: text.deadlineBody(s.nazwa, when, due), target });
      };

      const left = deadline.getTime() - now.getTime();
      if (hasMaterialyOutstanding(s)) {
        if (left <= 0) raise('mat-late', 'spotkanieMaterialyPoTerminie', text.materialyLateTitle);
        else if (left <= SOON_MS) {
          raise('mat-soon', 'spotkanieMaterialyTerminBlisko', text.materialySoonTitle);
        }
      }
    }

    // Pruned to what is true now, so a deadline that moves, or materials that
    // go back from "sent", may be announced again.
    people[email] = { ...state, terminy: [...active], terminZmiany: zmiany };
    this.store.set('people', people);
    return events;
  }

  /** The chat's own notifications: on the desktop only, the icon beside the bell shows the rest. */
  private showCzat(events: Event[]): void {
    if (events.length > 0) this.deps.onCzatShown();
    if (events.length > MAX_INDIVIDUAL) {
      const text = TEXT[this.deps.getLanguage()];
      showSystemNotification({ title: text.czatSummaryTitle, body: text.czatSummaryBody(events.length) }, () =>
        this.deps.onOpen({ view: 'czat', rozmowaId: null }),
      );
      return;
    }
    for (const e of events) {
      showSystemNotification({ title: e.title, body: e.body }, () => this.deps.onOpen(e.target));
    }
  }

  private show(events: Event[], email: string): void {
    if (events.length === 0) return;
    const text = TEXT[this.deps.getLanguage()];
    // The bell keeps every event on its own, even when the desktop gets one summary.
    const stored = addToInbox(
      email,
      events.map((e) => ({ kind: e.id, title: e.title, body: e.body, target: e.target })),
    );
    this.deps.onInboxChanged();
    if (events.length > MAX_INDIVIDUAL) {
      showSystemNotification(
        { title: text.summaryTitle, body: text.summaryBody(events.length) },
        () => this.deps.onOpen(this.summaryTarget(events)),
      );
      return;
    }
    events.forEach((e, i) => {
      // `addToInbox` returns newest first, so the entry of event i is mirrored.
      const entry = stored[stored.length - 1 - i];
      showSystemNotification({ title: e.title, body: e.body }, () => {
        if (entry) {
          markInboxRead(email, [entry.id]);
          this.deps.onInboxChanged();
        }
        this.deps.onOpen(e.target);
      });
    });
  }

  /**
   * A notification on demand, to check that one arrives and that clicking it
   * opens the card. It points at the newest card assigned to this person, else
   * the newest on the board; with an empty board it opens the board itself.
   */
  async sendTest(): Promise<{ shown: boolean; withTask: boolean }> {
    const email = mailbox(await this.deps.getEmail());
    const all = await this.deps.getZadania();
    const newest = (list: Zadanie[]) =>
      [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const task =
      newest(all.filter((z) => !z.zarchiwizowane && mailbox(z.przypisanyEmail) === email)) ??
      newest(all.filter((z) => !z.zarchiwizowane));
    const text = TEXT[this.deps.getLanguage()];
    const target: NotifierTarget = task ? { view: 'zadania', zadanieId: task.id } : { view: 'zadania' };
    const title = text.testTitle;
    const body = task ? text.testBody(task.tytul) : text.testBodyEmpty;
    const [entry] = email ? addToInbox(email, [{ kind: 'test', title, body, target }]) : [];
    if (entry) this.deps.onInboxChanged();
    showSystemNotification({ title, body }, () => {
      if (entry) {
        markInboxRead(email, [entry.id]);
        this.deps.onInboxChanged();
      }
      this.deps.onOpen(target);
    });
    return { shown: true, withTask: !!task };
  }

  /**
   * One materials notification on demand, with its real title, about the
   * nearest upcoming meeting (else the latest one) — so a click can be checked
   * to open it. Shown whatever the switch says: it is a test of the toast.
   */
  async sendTestMaterialy(
    krok: SpotkanieMaterialyKrok,
  ): Promise<{ shown: boolean; withMeeting: boolean }> {
    if (!isMaterialyKrok(krok)) return { shown: false, withMeeting: false };
    const email = mailbox(await this.deps.getEmail());
    const lang = this.deps.getLanguage();
    const text = TEXT[lang];
    let meeting: Spotkanie | undefined;
    try {
      const all = await this.deps.getSpotkania(new Date(Date.now() - SPOTKANIA_PAST_MS).toISOString());
      const now = Date.now();
      const byStart = [...all].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      meeting =
        byStart.find((s) => new Date(s.startsAt).getTime() >= now) ?? byStart[byStart.length - 1];
    } catch (error) {
      log.warn('[NOTIFIER] test: meetings not read:', error instanceof Error ? error.message : error);
    }
    const title = text.materialyTitle[krok];
    const body = meeting
      ? text.materialyTestBody(meeting.nazwa, meetingWhen(meeting.startsAt, lang))
      : text.materialyTestBodyEmpty;
    // With no meeting there is nothing to land on; the calendar opens on today.
    const target: NotifierTarget = { view: 'kalendarz', spotkanieId: meeting?.id ?? 0 };
    const [entry] = email
      ? addToInbox(email, [{ kind: 'test', title, body, target }])
      : [];
    if (entry) this.deps.onInboxChanged();
    showSystemNotification({ title, body }, () => {
      if (entry) {
        markInboxRead(email, [entry.id]);
        this.deps.onInboxChanged();
      }
      this.deps.onOpen(target);
    });
    return { shown: true, withMeeting: !!meeting };
  }

  /** A summary opens the place all its events share, else the task board. */
  private summaryTarget(events: Event[]): NotifierTarget {
    if (events.every((e) => e.target.view === 'ksiegowania')) return { view: 'ksiegowania' };
    if (events.every((e) => e.target.view === 'poczta')) return { view: 'poczta' };
    const first = events[0]?.target;
    if (first?.view === 'kalendarz' && events.every((e) => e.target.view === 'kalendarz')) {
      return first;
    }
    return { view: 'zadania' };
  }
}

/** Resolve a mailbox to the name the app shows for it. */
export function nameForMailbox(
  users: { email: string; displayName?: string | null; firstName?: string | null; lastName?: string | null }[],
  email: string,
): string {
  const wanted = mailbox(email);
  const user = users.find((u) => mailbox(u.email) === wanted);
  return user ? personLabel(user) : email;
}
