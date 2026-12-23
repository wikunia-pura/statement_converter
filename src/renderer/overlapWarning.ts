import type { AddressBookingGroup, OverlapSide, StatementOverlap } from '../shared/bookings';
import { overlapsOfFiles } from '../shared/bookings';
import { formatPeriod } from './components/StatementScanModal';
import type { NotifyApi } from './components/Notifications';
import type { translations } from './translations';

type Trans = (typeof translations)['pl' | 'en'];

/** Overlaps named in the warning before it says "and N more". */
const OVERLAPS_IN_WARNING = 4;

/** "Eksploatacja …1234" — the account two overlapping statements share. */
export const overlapAccount = (o: StatementOverlap): string =>
  [o.accountType, o.account ? `…${o.account.slice(-4)}` : null].filter(Boolean).join(' ');

/** "„a.pdf” (01.11 – 18.11)". */
export const overlapSideText = (side: OverlapSide): string =>
  `„${side.fileName}” (${formatPeriod(side.from, side.to)})`;

/** Which files, which days, and what is in DOM already; null when none of these files overlaps another. */
function overlapWarning(
  t: Trans,
  groups: AddressBookingGroup[],
  files: { plikIds?: number[]; conversionIds?: number[] },
): string | null {
  const found = groups.flatMap((g) => overlapsOfFiles(g, files).map((o) => ({ nazwa: g.nazwa, o })));
  if (found.length === 0) return null;
  const sideLine = (side: OverlapSide) =>
    `• „${side.fileName}”\n\u00a0\u00a0\u00a0${formatPeriod(side.from, side.to)}${side.inDom ? ` — ${t.ksOverlapWarnInDom}` : ''}`;
  const blocks = found.slice(0, OVERLAPS_IN_WARNING).map(({ nazwa, o }) =>
    [
      [nazwa, overlapAccount(o)].filter(Boolean).join(' · '),
      t.ksOverlapWarnDays.replace('{days}', formatPeriod(o.from, o.to)),
      sideLine(o.first),
      sideLine(o.second),
    ].join('\n'),
  );
  const more = found.length - blocks.length;
  return [
    t.ksOverlapWarnIntro,
    ...blocks,
    ...(more > 0 ? [t.ksOverlapMore.replace('{n}', String(more))] : []),
    t.ksOverlapWarnAdvice,
  ].join('\n\n');
}

/**
 * Asked before a file is marked as posted in DOM when it shares days with
 * another statement of the same account. Resolves true at once when it does
 * not. It warns and never blocks: the overlap may be intended.
 */
export async function confirmOverlaps(
  notify: Pick<NotifyApi, 'confirm'>,
  t: Trans,
  groups: AddressBookingGroup[],
  files: { plikIds?: number[]; conversionIds?: number[] },
): Promise<boolean> {
  const message = overlapWarning(t, groups, files);
  if (!message) return true;
  return notify.confirm(message, { title: t.ksOverlapWarnTitle, confirmLabel: t.ksOverlapWarnBook, danger: true });
}

/**
 * The same question before converting: resolves to the files to convert — all
 * of them, none (cancelled), or, when only some overlap, those that do not.
 */
export async function chooseWithoutOverlaps(
  notify: Pick<NotifyApi, 'confirm' | 'unsaved'>,
  t: Trans,
  groups: AddressBookingGroup[],
  plikIds: number[],
): Promise<number[]> {
  const message = overlapWarning(t, groups, { plikIds });
  if (!message) return plikIds;
  const rest = plikIds.filter((id) => !groups.some((g) => overlapsOfFiles(g, { plikIds: [id] }).length > 0));
  const title = t.ksOverlapWarnTitle;
  if (rest.length === 0) {
    const ok = await notify.confirm(message, { title, confirmLabel: t.ksOverlapWarnConvert, danger: true });
    return ok ? plikIds : [];
  }
  const choice = await notify.unsaved(message, {
    title,
    saveLabel: t.ksOverlapWarnConvertRest.replace('{n}', String(rest.length)),
    saveIcon: 'zap',
    discardLabel: t.ksOverlapWarnConvertAll.replace('{n}', String(plikIds.length)),
  });
  if (choice === 'keep') return [];
  return choice === 'save' ? rest : plikIds;
}
