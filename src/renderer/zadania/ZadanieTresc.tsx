import React, { useMemo, useState } from 'react';
import type {
  AppUser,
  Spotkanie,
  Zadanie,
  ZadanieKomentarz,
  ZadaniePriorytet,
  ZadanieStatus,
  ZadanieZalacznik,
} from '../../shared/types';
import { formatBytes, formatDayKey, isImageAttachment } from '../../shared/zadania';
import { personLabel } from '../../shared/app-users';
import { toDayKey } from '../../shared/calendar';
import { translations, Language } from '../translations';
import Icon from '../components/Icon';
import { FormSection } from '../components/FormSection';
import ZadanieKomentarze from '../components/ZadanieKomentarze';
import { ImageLightbox, ImageStrip } from '../components/ZadanieImages';
import { ALL_ATTACHMENTS, useAttachmentDownload } from '../hooks/useAttachmentDownload';
import NumerZadania from './NumerZadania';

/**
 * A task to read: what its preview dialog and its floating window both show, and
 * the small pieces the board shares with them.
 */

type T = (typeof translations)['pl'];

/** Mailboxes compare case-insensitively; an empty one matches nothing. */
export function sameMailbox(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = (a ?? '').trim().toLowerCase();
  return left !== '' && left === (b ?? '').trim().toLowerCase();
}

/**
 * The meeting a task belongs to, as a link: its name and day. A meeting that is
 * not (or no longer) loaded shows nothing — the database nulls the link when the
 * meeting goes, so this is only ever a moment's gap.
 */
const SpotkanieLink: React.FC<{
  spotkanie: Spotkanie | undefined;
  t: T;
  locale: 'pl' | 'en';
  onOpen?: (spotkanie: Spotkanie) => void;
}> = ({ spotkanie, t, locale, onOpen }) => {
  if (!spotkanie) return null;
  const text = `${spotkanie.nazwa} · ${formatDayKey(toDayKey(spotkanie.startsAt), locale)}`;
  return (
    <button
      type="button"
      className="zad-meeting"
      onClick={(e) => {
        e.stopPropagation();
        onOpen?.(spotkanie);
      }}
      disabled={!onOpen}
      data-tip={onOpen ? t.zadMeetingPreview : text}
    >
      <Icon name="calendar" size={12} />
      <span className="zad-meeting__text">{text}</span>
    </button>
  );
};

/** The wording of the three priorities, in the order they are offered. */
export function priorityLabels(t: T): Record<ZadaniePriorytet, string> {
  return { high: t.zadPrioHigh, normal: t.zadPrioNormal, low: t.zadPrioLow };
}

/** "Pobierz wszystkie", offered wherever a card's files are listed and there are two or more. */
export const DownloadAllButton: React.FC<{
  zalaczniki: ZadanieZalacznik[];
  busyId: string | null;
  onClick: () => void;
  t: T;
}> = ({ zalaczniki, busyId, onClick, t }) =>
  zalaczniki.length < 2 ? null : (
    <button
      type="button"
      className="button button-small button-subtle"
      disabled={busyId !== null}
      onClick={onClick}
    >
      <Icon
        name={busyId === ALL_ATTACHMENTS ? 'loader' : 'download'}
        size={13}
        className={busyId === ALL_ATTACHMENTS ? 'icon-spin' : undefined}
      />{' '}
      {t.zadAttachDownloadAll}
    </button>
  );

export const PriorityMark: React.FC<{ priorytet: ZadaniePriorytet }> = ({ priorytet }) =>
  priorytet === 'normal' ? (
    <span className="zad-prio-dot zad-prio-dot--normal" aria-hidden="true" />
  ) : (
    <Icon name={priorytet === 'high' ? 'arrow-up' : 'arrow-down'} size={11} />
  );

/** The badges under a task's title: priority, column, archived. */
export const ZadanieZnaczki: React.FC<{ zadanie: Zadanie; t: T }> = ({ zadanie: z, t }) => {
  const statusLabels: Record<ZadanieStatus, string> = {
    todo: t.zadColTodo,
    in_progress: t.zadColInProgress,
    done: t.zadColDone,
  };
  return (
    <span className="modal-header__meta">
      <NumerZadania id={z.id} tip={t.zadNumer} />
      <span className={`zad-prio zad-prio--${z.priorytet}`}>
        <PriorityMark priorytet={z.priorytet} />
        {priorityLabels(t)[z.priorytet]}
      </span>
      <span className="form-section__badge is-neutral">{statusLabels[z.status]}</span>
      {z.zarchiwizowane && (
        <span className="form-section__badge is-neutral">
          <Icon name="archive" size={11} /> {t.zadArchivedBadge}
        </span>
      )}
    </span>
  );
};

interface TrescProps {
  language: Language;
  zadanie: Zadanie;
  spotkanie?: Spotkanie;
  onOpenSpotkanie?: (spotkanie: Spotkanie) => void;
  users: AppUser[];
  userEmail: string;
  onCommentsChange: (zadanieId: number, komentarze: ZadanieKomentarz[]) => void;
}

/** The details, the files and the live conversation, as section cards. */
export const ZadanieTresc: React.FC<TrescProps> = ({
  language,
  zadanie: z,
  spotkanie,
  onOpenSpotkanie,
  users,
  userEmail,
  onCommentsChange,
}) => {
  const t = translations[language];
  const locale = language === 'en' ? 'en' : 'pl';
  const { busyId, download, downloadAll } = useAttachmentDownload(t);
  const images = useMemo(() => z.zalaczniki.filter(isImageAttachment), [z.zalaczniki]);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const assignee = z.przypisanyEmail
    ? users.find((u) => sameMailbox(u.email, z.przypisanyEmail))
    : undefined;
  const assigneeText = z.przypisanyEmail
    ? assignee
      ? personLabel(assignee)
      : z.przypisanyEmail
    : t.zadUnassigned;

  return (
    <>
      <FormSection icon="clipboard" title={t.zadSectionDetails}>
        <dl className="facts">
          <dt>{t.zadFieldAssignee}</dt>
          <dd>{assigneeText}</dd>
          <dt>{t.zadFieldDue}</dt>
          <dd>{z.termin ? formatDayKey(z.termin, locale) : '—'}</dd>
          {spotkanie && (
            <>
              <dt>{t.zadFieldMeeting}</dt>
              <dd>
                <SpotkanieLink spotkanie={spotkanie} t={t} locale={locale} onOpen={onOpenSpotkanie} />
              </dd>
            </>
          )}
          <dt>{t.zadFieldDescription}</dt>
          <dd className="zad-preview__desc">{z.opis || t.zadPreviewNoDescription}</dd>
        </dl>
      </FormSection>
      {z.zalaczniki.length > 0 && (
        <FormSection
          icon="paperclip"
          title={t.zadSectionFiles}
          aside={
            <DownloadAllButton
              zalaczniki={z.zalaczniki}
              busyId={busyId}
              onClick={() => void downloadAll(z.zalaczniki)}
              t={t}
            />
          }
        >
          <ImageStrip images={images} t={t} size="md" onOpen={setViewerAt} />
          {viewerAt !== null && (
            <ImageLightbox
              images={images}
              startIndex={viewerAt}
              t={t}
              onClose={() => setViewerAt(null)}
              onDownload={(a) => void download(a)}
              downloading={busyId !== null}
            />
          )}
          <div className="file-list">
            {z.zalaczniki.map((a) => (
              <div key={a.id} className="file-list__row">
                <Icon name="paperclip" size={14} />
                <button
                  type="button"
                  className={`file-list__name file-list__name--link${busyId === a.id ? ' is-busy' : ''}`}
                  data-tip={t.zadAttachDownload}
                  disabled={busyId !== null}
                  onClick={() => void download(a)}
                >
                  {a.nazwa}
                </button>
                <span className="file-list__size">{formatBytes(a.rozmiar)}</span>
              </div>
            ))}
          </div>
        </FormSection>
      )}
      <FormSection icon="message-square" title={t.zadSectionComments} description={t.zadSectionCommentsDesc}>
        <ZadanieKomentarze
          language={language}
          zadanieId={z.id}
          users={users}
          userEmail={userEmail}
          bare
          onChange={onCommentsChange}
        />
      </FormSection>
    </>
  );
};
