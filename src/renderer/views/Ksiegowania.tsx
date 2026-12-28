import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Adres,
  AppUser,
  Bank,
  ConversionHistory,
  FileEntry,
  KontoTyp,
  KsiegowaniePlik,
  KsiegowaniePriorytet,
  KsiegowaniePrzypisanie,
  KsiegowanieNieksiegowalne,
  KsiegowanieUwaga,
} from '../../shared/types';
import { translations, Language } from '../translations';
import { useNotify } from '../components/Notifications';
import Loader from '../components/Loader';
import Icon from '../components/Icon';
import Select from '../components/Select';
import SearchableSelect from '../components/SearchableSelect';
import { comparePeople, personColor, personLabel } from '../../shared/app-users';
import MonthIllustration, { monthAccent } from '../components/MonthIllustration';
import OverflowMenu from '../components/OverflowMenu';
import { NoteEditor, uwagaMeta, uwagaResolvedMeta } from '../components/PostingNotes';
import { MentionText, mentionLabels } from '../components/MentionEditor';
import { resolveOutputFilePath } from '../../shared/outputPaths';
import { joinScanPath } from '../../shared/statement-scan';
import { generateId } from '../../shared/utils';
import StatementScanModal, { formatPeriod } from '../components/StatementScanModal';
import DropStatementGate from '../components/DropStatementGate';
import KontroleKsiegowan from '../components/KontroleKsiegowan';
import ConversionModal from '../components/ConversionModal';
import {
  AddressBookingGroup,
  BookingFilter,
  BookingRow,
  ConversionAccount,
  conversionAccount,
  conversionAccountLabel,
  conversionsByAccount,
  BookingSort,
  BookingTotals,
  BookingGrouping,
  BookingSection,
  CommunityBank,
  PlikStatus,
  StatusSection,
  arrangeBySection,
  attributeToStatementMonths,
  banksOnList,
  matchesBankFilter,
  sectionOf,
  currentMonthKey,
  groupByAddress,
  hasCommunityNotes,
  isBookingFinished,
  type StatementDays,
  type StatementCoverage,
  type OverlapSide,
  matchesBookingFilter,
  matchesBookingSearch,
  monthLabel,
  monthsWithData,
  pinPriorities,
  resolveBookingTileOrder,
  shiftMonthKey,
  sortGroups,
  toBookingRows,
} from '../../shared/bookings';
import { plural } from '../plural';
import { useAsystentEkran } from '../asystent/AsystentContext';
import { opisPulpitu } from '../../shared/asystent/ekran-pulpitu';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { useStableCallback } from '../hooks/useStableCallback';
import { ipcErrorMessage } from '../ipcError';
import { chooseWithoutOverlaps, confirmOverlaps, overlapAccount, overlapSideText } from '../overlapWarning';
import { formatGr } from '../../shared/pozwy';

/** The "Kto" filter: everyone, the signed-in person, nobody, or one person. */
type WhoFilter = { kind: 'all' } | { kind: 'mine' } | { kind: 'none' } | { kind: 'person'; email: string };

const WHO_FILTER_KEY = 'ksiegowania.whoFilter';
/** The list's grouping, bank filter and folded sections — kept on this computer, like "Kto". */
const GROUPING_KEY = 'ksiegowania.grouping';
const BANK_FILTER_KEY = 'ksiegowania.bankFilter';
const NOTES_FILTER_KEY = 'ksiegowania.notesOnly';
const PARTIAL_FILTER_KEY = 'ksiegowania.partialOnly';
const OVERLAP_FILTER_KEY = 'ksiegowania.overlapOnly';
const EXPANDED_SECTIONS_KEY = 'ksiegowania.expandedSections';

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // a convenience only
  }
}

function parseGrouping(value: string | null): BookingGrouping {
  return value === 'bank' || value === 'status' ? value : 'none';
}

function parseSectionKeys(value: string | null): Set<string> {
  try {
    const keys: unknown = JSON.parse(value ?? '[]');
    return new Set(Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

function whoFilterValue(f: WhoFilter): string {
  return f.kind === 'person' ? `p:${f.email}` : f.kind;
}

function parseWhoFilter(value: string): WhoFilter {
  if (value.startsWith('p:')) return { kind: 'person', email: value.slice(2) };
  if (value === 'mine' || value === 'none') return { kind: value };
  return { kind: 'all' };
}

/** The pickers' "Przypisz do mnie" entry — resolved to the signed-in mailbox on pick. */
const ASSIGN_TO_ME = '__me__';

/** How long the search waits for typing to pause before it filters (and unfolds) the rows. */
const SEARCH_DEBOUNCE_MS = 200;

/** Handed to every row whose files are not being saved — one set, so those rows do not re-render. */
const NO_SAVING: ReadonlySet<number> = new Set();
/** The batch picker's "Nieprzypisane" entry. */
const UNASSIGN = '__none__';

const sameMailbox = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

interface Props {
  language: Language;
  /** Month being viewed (`YYYY-MM`); lifted so switching views keeps the place. */
  monthKey: string;
  setMonthKey: (key: string) => void;
  filter: BookingFilter;
  setFilter: (filter: BookingFilter) => void;
  /** E-mail of the signed-in user, shown next to the ticks they set. */
  userEmail?: string;
  /** Jump to the Converter's Historia tab with this text already searched. */
  onShowInHistory?: (query: string) => void;
  /** The filter tiles' saved order (filter ids, set in Ustawienia); null = the default. */
  tileOrder?: string[] | null;
  /**
   * Give each community's row a button that opens the conversion dialog on an
   * empty list: the user drops a statement there and it is converted for that
   * community. Only the Księgowania module wants it — the dashboard converts
   * what the folder scan pinned.
   */
  allowDropStatement?: boolean;
  /**
   * A community name to land on: puts it in the search box (e.g. "Otwórz na
   * Pulpicie" from a mail). `nonce` tells a repeated request for the same name
   * from the one already applied; the host clears it through `onSearchSeedUsed`.
   */
  searchSeed?: { query: string; nonce: number } | null;
  onSearchSeedUsed?: () => void;
  /**
   * Single-community mode (the Pulpit's window): shows only the community with
   * this name — its row opened, with notes, files, convert and assignee — and
   * none of the month's chrome (banner, tiles, toolbar, selection bar).
   */
  focusNazwa?: string;
  /**
   * Several-communities mode (the Pulpit's window for a month-bar segment): the
   * rows of these communities, in this order, each opening as in the full view,
   * and none of the month's chrome.
   */
  focusNazwy?: string[];
}

/** The community a hand-dropped statement is for ("wrzuć wyciąg"). */
interface DropTarget {
  key: string;
  adresId: number;
  nazwa: string;
}

/** Last path segment, both separators — what the user recognises as "the file". */
function baseName(filePath: string): string {
  const cut = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return cut < 0 ? filePath : filePath.slice(cut + 1);
}

type Trans = (typeof translations)['pl' | 'en'];

/** Explicit rather than a lookup, so both language objects stay type-checked. */
function stateLabel(state: AddressBookingGroup['state'], t: Trans): string {
  if (state === 'done') return t.ksStateDone;
  if (state === 'partial') return t.ksStatePartial;
  if (state === 'todo') return t.ksStateTodo;
  return t.ksStateMissing;
}

const STATE_ICON: Record<AddressBookingGroup['state'], React.ComponentProps<typeof Icon>['name']> = {
  done: 'check-circle',
  partial: 'clipboard',
  todo: 'clipboard',
  missing: 'file-text',
};

/**
 * "Księgowania" — the app's dashboard, and the Converter's third tab.
 *
 * The same conversions the Historia tab lists, pivoted onto the communities and
 * one month at a time. A booking is defined by its artifact: a conversion that
 * produced an accounting file. Whether that file has then been entered in the
 * external DOM program is something the app cannot know, so every file carries a
 * tick the user sets here — per file, or for a whole community at once.
 */
/* ========================= Kalendarz, from the dashboard ==================== */

const Ksiegowania: React.FC<Props> = ({
  language,
  monthKey,
  setMonthKey,
  filter,
  setFilter,
  userEmail,
  onShowInHistory,
  tileOrder = null,
  allowDropStatement = false,
  searchSeed = null,
  onSearchSeedUsed,
  focusNazwa,
  focusNazwy,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const locale = language === 'en' ? 'en-GB' : 'pl-PL';

  const [history, setHistory] = useState<ConversionHistory[]>([]);
  const [adresy, setAdresy] = useState<Adres[]>([]);
  // The month's queue and the notes on communities — see `groupByAddress`.
  const [priorities, setPriorities] = useState<KsiegowaniePriorytet[]>([]);
  const [uwagi, setUwagi] = useState<KsiegowanieUwaga[]>([]);
  // Files pinned by "Znajdź pliki księgowe", and what is needed to open them:
  // this machine's statements folder and the account types (for the Converter).
  const [pliki, setPliki] = useState<KsiegowaniePlik[]>([]);
  const [kontoTypy, setKontoTypy] = useState<KontoTyp[]>([]);
  // The banks table: a community's own bank (`Adres.bankId`) and today's names.
  const [banks, setBanks] = useState<Bank[]>([]);
  const [statementsFolder, setStatementsFolder] = useState('');
  const [showScan, setShowScan] = useState(false);
  // "Wrzuć wyciąg" runs the folder scan first (`dropScan`), then says what it
  // left for the community (`dropGate`) before the drop opens — see `dropStatementFor`.
  const [dropScan, setDropScan] = useState<DropTarget | null>(null);
  const [dropGate, setDropGate] = useState<{
    target: DropTarget;
    skipped: boolean;
    unrecognized: number;
  } | null>(null);
  // The conversion dialog's files, and the communities ticked for converting together.
  // `dropFor`: the list starts empty, with a drop zone, and whatever is dropped
  // is converted for this community (and its bank, when it has one) — only a
  // statement of the month on screen; one of another month is refused.
  const [conversion, setConversion] = useState<{
    title: string;
    entries: FileEntry[];
    dropFor?: { adresId: number; bankId: number | null; monthKey: string };
  } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** The queue row being dragged, and the one it is over (group keys). */
  const [prioDrag, setPrioDrag] = useState<{ from: string; over: string | null } | null>(null);
  const [orderSaving, setOrderSaving] = useState(false);
  const tiles = resolveBookingTileOrder(tileOrder);
  // Rows (by group key) with a priority / note write in flight.
  const [noteBusy, setNoteBusy] = useState<Set<string>>(new Set());
  // Who posts which community, every month; the view picks its own month.
  const [przypisania, setPrzypisania] = useState<KsiegowaniePrzypisanie[]>([]);
  // Communities marked "nieksięgowalna", every month; `groupByAddress` picks the month.
  const [nieksiegowalne, setNieksiegowalne] = useState<KsiegowanieNieksiegowalne[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  // Remembered on this computer — the filter one person uses every day.
  const [whoFilter, setWhoFilterState] = useState<WhoFilter>(() => {
    try {
      return parseWhoFilter(localStorage.getItem(WHO_FILTER_KEY) ?? 'all');
    } catch {
      return { kind: 'all' };
    }
  });
  const setWhoFilter = (f: WhoFilter) => {
    setWhoFilterState(f);
    try {
      localStorage.setItem(WHO_FILTER_KEY, whoFilterValue(f));
    } catch {
      // a convenience only
    }
  };
  // The list cut into sections — per bank or per status — a view mode.
  const [grouping, setGroupingState] = useState<BookingGrouping>(() => parseGrouping(readLocal(GROUPING_KEY)));
  const setGrouping = (value: BookingGrouping) => {
    setGroupingState(value);
    writeLocal(GROUPING_KEY, value);
  };
  // Only one bank's communities: `all`, `multi`, `none` or `bank:<name>`.
  const [bankFilter, setBankFilterState] = useState<string>(() => readLocal(BANK_FILTER_KEY) ?? 'all');
  const setBankFilter = (value: string) => {
    setBankFilterState(value);
    writeLocal(BANK_FILTER_KEY, value);
  };
  // Only communities with a note (an open note, or a note on the priority).
  const [notesOnly, setNotesOnlyState] = useState<boolean>(() => readLocal(NOTES_FILTER_KEY) === '1');
  const setNotesOnly = (value: boolean) => {
    setNotesOnlyState(value);
    writeLocal(NOTES_FILTER_KEY, value ? '1' : '0');
  };
  // Only communities posted for part of the month (see `AddressBookingGroup.partial`).
  const [partialOnly, setPartialOnlyState] = useState<boolean>(() => readLocal(PARTIAL_FILTER_KEY) === '1');
  const setPartialOnly = (value: boolean) => {
    setPartialOnlyState(value);
    writeLocal(PARTIAL_FILTER_KEY, value ? '1' : '0');
  };
  // Only communities with statements of one account that share days (`AddressBookingGroup.overlaps`).
  const [overlapOnly, setOverlapOnlyState] = useState<boolean>(() => readLocal(OVERLAP_FILTER_KEY) === '1');
  const setOverlapOnly = (value: boolean) => {
    setOverlapOnlyState(value);
    writeLocal(OVERLAP_FILTER_KEY, value ? '1' : '0');
  };
  // Sections start folded — the grouped list is an overview, one line per bank
  // or status — so what is kept is the ones opened, by section key
  // (`bank:ing`, `status:done`…).
  const [expandedSections, setExpandedSections] = useState<Set<string>>(() =>
    parseSectionKeys(readLocal(EXPANDED_SECTIONS_KEY)),
  );
  const toggleSection = (key: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeLocal(EXPANDED_SECTIONS_KEY, JSON.stringify([...next]));
      return next;
    });
  };
  const [isLoading, setIsLoading] = useState(true);
  // A refresh must not blank the dashboard — only the first load shows a loader.
  const [isRefreshing, setIsRefreshing] = useState(false);
  // What is typed, and — a moment later — what the list is filtered by: every
  // hit opens its row, so filtering on each key unfolded and re-folded rows
  // under the user's fingers.
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (searchInput === search) return;
    const timer = setTimeout(() => setSearch(searchInput), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);
  // A community asked for from outside (a mail's "open in the Pulpit"): searched at once, not after the debounce.
  useEffect(() => {
    if (!searchSeed) return;
    setSearchInput(searchSeed.query);
    setSearch(searchSeed.query);
    onSearchSeedUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchSeed?.nonce]);
  const [sort, setSort] = useState<BookingSort>('todo-first');
  // Bumped to re-settle the list order on demand — see `orderKey` below.
  const [settleId, setSettleId] = useState(0);
  // Explicit user overrides only; untouched rows follow the default below.
  const [rowOverrides, setRowOverrides] = useState<Record<string, boolean>>({});
  // Rows with a tick in flight — their control is disabled until it lands.
  const [saving, setSaving] = useState<Set<number>>(new Set());

  useEffect(() => {
    void load();
  }, []);

  /** Overlapping reloads (a tick that failed, a refresh): only the newest answer lands. */
  const loadSeq = useRequestSeq();
  const load = async (silent = false) => {
    const ticket = loadSeq.next();
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      const [
        historyData,
        adresyData,
        priorityData,
        uwagiData,
        plikiData,
        kontoTypyData,
        settings,
        przypisaniaData,
        usersData,
        banksData,
        nieksiegowalneData,
      ] = await Promise.all([
          // The dashboard's own records — the history log may be cleared.
          window.electronAPI.getKsiegowaniaKonwersje(),
          window.electronAPI.getAdresy(),
          // Priorities and notes are extras: a table that is not there yet (the
          // migration not run) must not take the whole dashboard down with it.
          window.electronAPI.getKsiegowaniaPriorytety().catch(() => [] as KsiegowaniePriorytet[]),
          window.electronAPI.getKsiegowaniaUwagi().catch(() => [] as KsiegowanieUwaga[]),
          window.electronAPI.getKsiegowaniaPliki().catch(() => [] as KsiegowaniePlik[]),
          window.electronAPI.getKontoTypy().catch(() => [] as KontoTyp[]),
          window.electronAPI.getSettings().catch(() => null),
          window.electronAPI.getKsiegowaniaPrzypisania().catch(() => [] as KsiegowaniePrzypisanie[]),
          window.electronAPI.getAppUsers().catch(() => [] as AppUser[]),
          // Only names the rows' bank — the dashboard works without it.
          window.electronAPI.getBanks().catch(() => [] as Bank[]),
          // An extra like the priorities: no table yet (migration not run) = no marks.
          window.electronAPI.getKsiegowaniaNieksiegowalne().catch(() => [] as KsiegowanieNieksiegowalne[]),
        ]);
      if (!loadSeq.isLatest(ticket)) return;
      setHistory(historyData);
      setAdresy(adresyData);
      setPriorities(priorityData);
      setUwagi(uwagiData);
      setPliki(plikiData);
      setKontoTypy(kontoTypyData);
      setStatementsFolder(settings?.statementsFolder ?? '');
      setPrzypisania(przypisaniaData);
      setUsers(usersData);
      setBanks(banksData);
      setNieksiegowalne(nieksiegowalneData);
    } catch (err: unknown) {
      // Said out loud: a dashboard quietly showing stale numbers is worse than none.
      if (loadSeq.isLatest(ticket)) {
        notify.error(`${t.ksLoadError}\n${ipcErrorMessage(err, t.errorUnexpected)}`);
      }
    } finally {
      // An older load ending must not end the newer one's loader.
      if (loadSeq.isLatest(ticket)) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  };

  /** Reload and re-sort — the one gesture that re-settles the frozen order. */
  const refresh = async () => {
    setSettleId((id) => id + 1);
    await load(true);
  };

  const [openingSciagawka, setOpeningSciagawka] = useState(false);
  const openSciagawka = async () => {
    setOpeningSciagawka(true);
    try {
      if (!(await window.electronAPI.previewKsiegowaniaSciagawka())) notify.error(t.ksSciagawkaError);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.ksSciagawkaError));
    } finally {
      setOpeningSciagawka(false);
    }
  };

  // A conversion of a statement the folder scan pinned counts in that
  // statement's month, not in the month it happened to be converted in.
  const rows = useMemo(
    () => attributeToStatementMonths(toBookingRows(history, adresy), pliki),
    [history, adresy, pliki],
  );
  const months = useMemo(() => monthsWithData(rows), [rows]);
  const { groups, totals } = useMemo(
    () => groupByAddress(rows, adresy, monthKey, priorities, uwagi, pliki, banks, nieksiegowalne),
    [rows, adresy, monthKey, priorities, uwagi, pliki, banks, nieksiegowalne],
  );
  /** The month's flagged communities, in queue order — the order dialog's list. */
  const priorityGroups = useMemo(
    () =>
      groups
        .filter((g) => g.priorityRank !== null)
        .sort((a, b) => a.priorityRank! - b.priorityRank!),
    [groups],
  );

  /**
   * Sorting plans the work; it must not happen *while* the work is being done.
   * Ticking a file changes its community's state, so a live re-sort would move
   * the row that was just clicked — under "Do zrobienia najpierw" it lands at
   * the bottom of the list, and under a filter it disappears altogether, which
   * reads as "my click did nothing". So the order AND the set of rows are
   * settled once per month/filter/search/sort and then held: the row stays put
   * and turns green in place. The list re-settles only when the user asks for
   * it — another filter, another sort, "Przesortuj", or "Odśwież dane".
   */
  /** This month's assignee of each community, by its name (as the table keys it). */
  const assigneeByName = useMemo(() => {
    const map = new Map<string, KsiegowaniePrzypisanie>();
    for (const p of przypisania) {
      if (p.monthKey === monthKey) map.set(p.adresNazwa.trim().toLowerCase(), p);
    }
    return map;
  }, [przypisania, monthKey]);
  const assigneeOf = (g: AddressBookingGroup): string | null =>
    g.unassigned ? null : assigneeByName.get(g.nazwa.trim().toLowerCase())?.email ?? null;
  const matchesWho = (g: AddressBookingGroup): boolean => {
    if (whoFilter.kind === 'all') return true;
    const email = assigneeOf(g);
    if (whoFilter.kind === 'none') return !email && !g.unassigned;
    if (whoFilter.kind === 'mine') return sameMailbox(email, userEmail);
    return sameMailbox(email, whoFilter.email);
  };

  const orderKey = `${monthKey}|${filter}|${sort}|${search.trim().toLowerCase()}|${whoFilterValue(whoFilter)}|${grouping}|${bankFilter}|${notesOnly}|${partialOnly}|${overlapOnly}|${settleId}`;
  const settled = useRef<{ key: string; keys: string[] }>({ key: '', keys: [] });

  const { visible, orderStale } = useMemo(() => {
    const matching = groups.filter(
      (g) =>
        matchesBookingFilter(g, filter) &&
        matchesBookingSearch(g, search) &&
        matchesWho(g) &&
        matchesBankFilter(g, bankFilter) &&
        (!notesOnly || hasCommunityNotes(g)) &&
        (!partialOnly || g.partial) &&
        (!overlapOnly || g.overlaps.length > 0),
    );
    // The chosen sort decides the order; the priority queue is stuck on top of it
    // afterwards (`pinPriorities`) rather than being a sort of its own.
    // Grouped: the sections in their order, the chosen sort inside each.
    const sectionNow = (g: AddressBookingGroup) => sectionOf(g, grouping === 'status' ? 'status' : 'bank');
    const sortedPlain =
      grouping === 'none'
        ? sortGroups(matching, sort, locale)
        : arrangeBySection(sortGroups(matching, sort, locale), locale, sectionNow);
    const sorted = pinPriorities(sortedPlain);
    // A different key means the user asked for a new order — settle it afresh.
    const sameOrder = settled.current.key === orderKey;
    const remembered = sameOrder ? settled.current.keys : [];
    const byKey = new Map(groups.map((g) => [g.key, g]));
    // Held in their settled places, filter or no filter — a row the user has
    // just worked on must not vanish from under the cursor.
    const held = remembered
      .map((key) => byKey.get(key))
      .filter((g): g is AddressBookingGroup => g !== undefined);
    const heldKeys = new Set(held.map((g) => g.key));
    // Rows that were not on screen yet: the whole list on the first load, or
    // whatever a later load added. They take their sorted places at the end.
    const fresh = sortedPlain.filter((g) => !heldKeys.has(g.key));
    // Grouped, the sections are live: a row whose status (or bank) changes —
    // ticked in DOM, converted — moves to its new section at once, which is the
    // point of grouping by it. Only the order INSIDE a section is held, and a
    // row new to the list joins the end of its own section.
    const heldOrder =
      grouping === 'none' ? [...held, ...fresh] : arrangeBySection([...held, ...fresh], locale, sectionNow);
    // Remember what is actually on screen, every time — remembering only at
    // settle time would freeze the empty list of the very first render, and the
    // list would go on re-sorting itself under every tick. The order is kept
    // WITHOUT the queue on top, so a priority that is taken off drops back to the
    // place the list was holding it in, and a flag pulls a row up without
    // re-sorting everything under it.
    settled.current = { key: orderKey, keys: heldOrder.map((g) => g.key) };
    const list = pinPriorities(heldOrder);
    const stale = list.length !== sorted.length || list.some((g, i) => g.key !== sorted[i]?.key);
    return { visible: list, orderStale: stale };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, filter, search, sort, locale, orderKey, assigneeByName]);

  /** How many of the rows on screen are the queue (they are pinned to the top). */
  const queueLength = visible.filter((g) => g.priorityRank !== null).length;
  const searchActive = search.trim().length > 0;

  // The assistant reads what is on screen when asked (its `biezacy_ekran` tool) — built only then, never on render.
  useAsystentEkran(() => {
    const filtry = [
      filter !== 'all' ? `kafelek „${bookingTileLooks(t)[filter].label}”` : null,
      search.trim() ? `szukaj: „${search.trim()}”` : null,
      whoFilter.kind === 'mine'
        ? 'kto księguje: moje'
        : whoFilter.kind === 'none'
          ? 'kto księguje: nieprzypisane'
          : whoFilter.kind === 'person'
            ? `kto księguje: ${whoFilter.email}`
            : null,
      bankFilter !== 'all' ? `bank: ${bankFilter}` : null,
      notesOnly ? 'tylko z notatkami' : null,
      partialOnly ? 'tylko niepełny miesiąc' : null,
      overlapOnly ? 'tylko nakładające się wyciągi' : null,
    ].filter((f): f is string => f !== null);
    return {
      tytul: `Księgowania — ${monthLabel(monthKey, locale)}`,
      dane: opisPulpitu({
        miesiac: monthLabel(monthKey, locale),
        filtry,
        widoczne: visible,
        wszystkich: groups.length,
        ktoKsieguje: assigneeOf,
        zaznaczone: selected.size,
      }),
    };
  });
  /**
   * Grouped: the rows under the queue cut into their sections, in list order.
   * The queue stays one block above them — it is the month's order of work,
   * across banks and states, and is reordered by dragging within itself.
   */
  const sections = useMemo(() => {
    const out: { section: BookingSection; groups: AddressBookingGroup[]; start: number }[] = [];
    if (grouping === 'none') return out;
    visible.forEach((g, index) => {
      if (index < queueLength) return;
      const section = sectionOf(g, grouping);
      const last = out[out.length - 1];
      if (last && last.section.key === section.key) last.groups.push(g);
      else out.push({ section, groups: [g], start: index });
    });
    return out;
  }, [grouping, visible, queueLength]);
  /** A folded section's rows are off screen — a search shows every hit regardless. */
  const isSectionCollapsed = (key: string) => !searchActive && !expandedSections.has(key);
  const hiddenKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const s of sections) {
      if (!isSectionCollapsed(s.section.key)) continue;
      for (const g of s.groups) keys.add(g.key);
    }
    return keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, expandedSections, searchActive]);
  /** The month's communities with a note — the toggle's count (like the tiles, whatever else is filtered). */
  const notesCount = useMemo(() => groups.filter(hasCommunityNotes).length, [groups]);
  /** The month's communities posted in part — the toggle's count. */
  const partialCount = useMemo(() => groups.filter((g) => g.partial).length, [groups]);
  /** The month's communities with overlapping statements — the toggle's count. */
  const overlapCount = useMemo(() => groups.filter((g) => g.overlaps.length > 0).length, [groups]);
  /** The bank filter's choices: the banks of the month's communities. */
  const bankChoices = useMemo(() => banksOnList(groups, locale), [groups, locale]);
  /** A lone result needs no second click; searching surfaces every hit. */
  const openByDefault = visible.length === 1;

  const isOpen = (key: string): boolean => {
    if (searchActive) return true;
    if (key in rowOverrides) return rowOverrides[key];
    return openByDefault;
  };

  const toggleRow = (key: string) => {
    setRowOverrides((prev) => {
      const currentlyOpen = key in prev ? prev[key] : openByDefault;
      return { ...prev, [key]: !currentlyOpen };
    });
  };

  const monthOptions = useMemo(() => {
    const keys = new Set(months);
    keys.add(monthKey);
    keys.add(currentMonthKey());
    return [...keys]
      .sort((a, b) => b.localeCompare(a))
      .map((key) => ({ value: key, label: monthLabel(key, locale) }));
  }, [months, monthKey, locale]);

  const formatDateTime = useCallback(
    (iso: string): string =>
      new Date(iso).toLocaleString(locale, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [locale],
  );

  /* ------------------------------- Actions ------------------------------- */

  const setBooked = async (ids: number[], booked: boolean, announce: boolean) => {
    if (ids.length === 0) return;
    if (booked && !(await confirmOverlaps(notify, t, groups, { conversionIds: ids }))) return;
    const idSet = new Set(ids);
    setSaving((prev) => new Set([...prev, ...ids]));
    // Optimistic: the tick is a user statement, not a computation — it should
    // feel instant. A failed write reloads the authoritative rows.
    const stamp = booked ? new Date().toISOString() : null;
    setHistory((prev) =>
      prev.map((h) =>
        idSet.has(h.id)
          ? {
              ...h,
              bookedInDom: booked,
              bookedInDomAt: stamp,
              bookedInDomBy: booked ? userEmail ?? null : null,
            }
          : h,
      ),
    );
    try {
      const result = await window.electronAPI.setKsiegowanieBookedInDom(ids, booked);
      if (!result.success) {
        notify.error(`${t.ksMarkError}: ${ipcErrorMessage(result.error, '')}`.trim());
        await load(true);
        return;
      }
      if (announce) {
        const message = booked ? t.ksMarkSuccess : t.ksUnmarkSuccess;
        notify.success(message.replace('{count}', String(ids.length)));
      }
    } catch (error) {
      notify.error(t.ksMarkError);
      await load(true);
    } finally {
      setSaving((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }
  };

  /* ----------------------- Priorities and notes ------------------------- */

  /** Re-read the small tables of a row's extras; the lists are short and the team shares them. */
  const loadNotes = async () => {
    const [priorityData, uwagiData, nieksiegowalneData] = await Promise.all([
      window.electronAPI.getKsiegowaniaPriorytety().catch(() => null),
      window.electronAPI.getKsiegowaniaUwagi().catch(() => null),
      window.electronAPI.getKsiegowaniaNieksiegowalne().catch(() => null),
    ]);
    if (priorityData) setPriorities(priorityData);
    if (uwagiData) setUwagi(uwagiData);
    if (nieksiegowalneData) setNieksiegowalne(nieksiegowalneData);
  };

  /**
   * One write to the priority / note tables for one row, then a re-read. Not
   * optimistic like the DOM tick: these are shared with the team, and what the
   * row should show next (the rank, who wrote it) is only known to the table.
   */
  const runNoteAction = async (
    key: string,
    action: () => Promise<unknown>,
    errorMessage: string,
  ): Promise<boolean> => {
    setNoteBusy((prev) => new Set(prev).add(key));
    try {
      await action();
      await loadNotes();
      return true;
    } catch {
      notify.error(errorMessage);
      await loadNotes();
      return false;
    } finally {
      setNoteBusy((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const noteActionsImpl: NoteActionsFor = {
    togglePriority: async (group) => {
      const current = group.priority;
      if (current) {
        // A note is somebody's explanation — do not drop it on a stray click.
        if (current.notatka.trim()) {
          const ok = await notify.confirm(t.ksPrioRemoveConfirm.replace('{name}', group.nazwa), {
            confirmLabel: t.ksPrioRemoveConfirmLabel,
            danger: true,
          });
          if (!ok) return;
        }
        await runNoteAction(
          group.key,
          () => window.electronAPI.removeKsiegowaniePriorytet(current.id),
          t.ksPrioError,
        );
      } else {
        await runNoteAction(
          group.key,
          () => window.electronAPI.addKsiegowaniePriorytet(monthKey, group.adresId, group.nazwa, ''),
          t.ksPrioError,
        );
      }
    },
    savePriorityNote: (group, text, mentions) =>
      group.priority
        ? runNoteAction(
            group.key,
            () => window.electronAPI.setKsiegowaniePriorytetNotatka(group.priority!.id, text, mentions),
            t.ksPrioNoteError,
          )
        : Promise.resolve(false),
    clearPriorityNote: async (group) => {
      if (!group.priority) return false;
      const id = group.priority.id;
      const ok = await notify.confirm(t.ksPrioNoteDeleteConfirm, {
        confirmLabel: t.ksPrioNoteDeleteConfirmLabel,
        danger: true,
      });
      if (!ok) return false;
      return runNoteAction(
        group.key,
        () => window.electronAPI.setKsiegowaniePriorytetNotatka(id, '', []),
        t.ksPrioNoteError,
      );
    },
    addUwaga: (group, text, mentions) =>
      runNoteAction(
        group.key,
        () => window.electronAPI.addKsiegowanieUwaga(group.adresId, group.nazwa, text, mentions),
        t.ksUwagaError,
      ),
    updateUwaga: (group, id, text, mentions) =>
      runNoteAction(
        group.key,
        () => window.electronAPI.updateKsiegowanieUwaga(id, text, mentions),
        t.ksUwagaError,
      ),
    setUwagaResolved: (group, id, resolved) =>
      runNoteAction(
        group.key,
        () => window.electronAPI.setKsiegowanieUwagaResolved(id, resolved),
        t.ksUwagaError,
      ),
    deleteUwaga: async (group, id) => {
      const ok = await notify.confirm(t.ksUwagaDeleteConfirm, {
        confirmLabel: t.ksUwagaDeleteConfirmLabel,
        danger: true,
      });
      if (!ok) return false;
      return runNoteAction(group.key, () => window.electronAPI.deleteKsiegowanieUwaga(id), t.ksUwagaError);
    },
    // No confirmation either way, like the DOM tick: the slot that marks it is
    // the slot that takes the mark off. Why goes in an ordinary posting note.
    markExcluded: (group) =>
      runNoteAction(
        group.key,
        () => window.electronAPI.addKsiegowanieNieksiegowalne(monthKey, group.adresId, group.nazwa),
        t.ksExclError,
      ),
    unmarkExcluded: async (group) => {
      const current = group.nieksiegowalne;
      if (!current) return false;
      // By the name it was stored under — the community may have been renamed since.
      return runNoteAction(
        group.key,
        () => window.electronAPI.removeKsiegowanieNieksiegowalne(current.monthKey, current.adresNazwa),
        t.ksExclError,
      );
    },
  };
  // One object for the view's life: each method runs the latest render's code.
  const notePriority = useStableCallback(noteActionsImpl.togglePriority);
  const noteSavePrio = useStableCallback(noteActionsImpl.savePriorityNote);
  const noteClearPrio = useStableCallback(noteActionsImpl.clearPriorityNote);
  const noteAdd = useStableCallback(noteActionsImpl.addUwaga);
  const noteUpdate = useStableCallback(noteActionsImpl.updateUwaga);
  const noteResolve = useStableCallback(noteActionsImpl.setUwagaResolved);
  const noteDelete = useStableCallback(noteActionsImpl.deleteUwaga);
  const noteMarkExcluded = useStableCallback(noteActionsImpl.markExcluded);
  const noteUnmarkExcluded = useStableCallback(noteActionsImpl.unmarkExcluded);
  const noteActions = useMemo<NoteActionsFor>(
    () => ({
      togglePriority: notePriority,
      savePriorityNote: noteSavePrio,
      clearPriorityNote: noteClearPrio,
      addUwaga: noteAdd,
      updateUwaga: noteUpdate,
      setUwagaResolved: noteResolve,
      deleteUwaga: noteDelete,
      markExcluded: noteMarkExcluded,
      unmarkExcluded: noteUnmarkExcluded,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /**
   * A priority comes off by itself once its community is finished — every file
   * ticked in DOM and nothing more to post (see `isBookingFinished`). Only on the
   * change to finished, seen here: a row that was already finished when it came
   * on screen keeps a flag somebody put on it on purpose. Held while a tick is
   * still being saved, so a write that fails and is rolled back takes nothing off.
   */
  const finishedSeen = useRef<Map<string, boolean>>(new Map());
  useEffect(() => {
    if (isLoading || saving.size > 0) return;
    const released: AddressBookingGroup[] = [];
    for (const g of groups) {
      if (g.unassigned) continue;
      const key = `${monthKey}|${g.key}`;
      const finished = isBookingFinished(g);
      const before = finishedSeen.current.get(key);
      finishedSeen.current.set(key, finished);
      if (before === false && finished && g.priority) released.push(g);
    }
    if (released.length === 0) return;
    void (async () => {
      const done: string[] = [];
      for (const g of released) {
        try {
          await window.electronAPI.removeKsiegowaniePriorytet(g.priority!.id);
          done.push(g.nazwa);
        } catch {
          notify.error(t.ksPrioError);
        }
      }
      await loadNotes();
      if (done.length > 0) notify.info(t.ksPrioAutoRemoved.replace('{names}', done.join(', ')));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, isLoading, saving, monthKey]);

  const saveOrder = async (orderedPriorityIds: number[]) => {
    setOrderSaving(true);
    try {
      await window.electronAPI.reorderKsiegowaniaPriorytety(monthKey, orderedPriorityIds);
      await loadNotes();
      notify.success(t.ksPrioOrderSaved);
    } catch {
      notify.error(t.ksPrioError);
      await loadNotes();
    } finally {
      setOrderSaving(false);
    }
  };

  /**
   * A queue row dropped on another: it takes that row's place in the WHOLE
   * month's queue (a filter may be hiding some of it), saved at once.
   */
  const dropPriority = (fromKey: string, toKey: string) => {
    if (fromKey === toKey || orderSaving) return;
    const order = [...priorityGroups];
    const from = order.findIndex((g) => g.key === fromKey);
    const to = order.findIndex((g) => g.key === toKey);
    if (from < 0 || to < 0) return;
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    void saveOrder(order.map((g) => g.priority!.id));
  };

  const openFile = async (filePath: string) => {
    const ok = await window.electronAPI.openFile(filePath);
    if (!ok) notify.error(t.fileNotFound);
  };

  /* -------------------- Files pinned by the folder scan ------------------ */

  const loadPliki = async () => {
    const [data, settings] = await Promise.all([
      window.electronAPI.getKsiegowaniaPliki().catch(() => null),
      window.electronAPI.getSettings().catch(() => null),
    ]);
    if (data) setPliki(data);
    if (settings) setStatementsFolder(settings.statementsFolder ?? '');
  };

  const plikActionsImpl: PlikActions = {
    open: (plik) => {
      if (!statementsFolder) {
        notify.warning(t.ksConvertNoFolder);
        return;
      }
      void openFile(joinScanPath(statementsFolder, plik.relPath));
    },
    unpin: async (plik) => {
      const ok = await notify.confirm(t.ksFileUnpinConfirm.replace('{name}', plik.fileName), {
        confirmLabel: t.ksFileUnpin,
        danger: true,
      });
      if (!ok) return;
      try {
        await window.electronAPI.deleteKsiegowaniePlik(plik.id);
      } catch {
        notify.error(t.ksFileUnpinError);
      }
      await loadPliki();
    },
    // The fallback when a statement went into DOM some other way: a record with
    // no accounting file, already ticked — the community counts it as posted.
    markBooked: async ({ plik }) => {
      const ok = await notify.confirm(t.ksFileMarkBookedConfirm.replace('{name}', plik.fileName), {
        title: t.ksFileMarkBooked,
        confirmLabel: t.ksFileMarkBooked,
      });
      if (!ok) return;
      if (!(await confirmOverlaps(notify, t, groups, { plikIds: [plik.id] }))) return;
      const result = await window.electronAPI.markKsiegowaniePlikBooked(plik.id);
      if (!result.success) notify.error(`${t.ksFileMarkBookedError}${result.error ? `\n${ipcErrorMessage(result.error, '')}` : ''}`);
      else notify.success(t.ksFileMarkBookedDone);
      await load(true);
    },
    undoManual: async (row) => {
      const ok = await notify.confirm(t.ksManualUndoConfirm.replace('{name}', row.entry.fileName), {
        confirmLabel: t.ksManualUndo,
        danger: true,
      });
      if (!ok) return;
      const result = await window.electronAPI.undoKsiegowanieManual(row.entry.id);
      if (!result.success) notify.error(`${t.ksManualUndoError}${result.error ? `\n${ipcErrorMessage(result.error, '')}` : ''}`);
      await load(true);
    },
    discard: async (row, discarded) => {
      if (discarded) {
        const ok = await notify.confirm(t.ksDiscardConfirm.replace('{name}', baseName(row.entry.outputPath)), {
          title: t.ksDiscard,
          confirmLabel: t.ksDiscard,
          danger: true,
        });
        if (!ok) return;
      }
      const result = await window.electronAPI.setKsiegowanieDiscarded(row.entry.id, discarded);
      if (!result.success) notify.error(`${t.ksDiscardError}${result.error ? `\n${ipcErrorMessage(result.error, '')}` : ''}`);
      await load(true);
    },
  };
  const plikOpen = useStableCallback(plikActionsImpl.open);
  const plikUnpin = useStableCallback(plikActionsImpl.unpin);
  const plikMarkBooked = useStableCallback(plikActionsImpl.markBooked);
  const plikUndoManual = useStableCallback(plikActionsImpl.undoManual);
  const plikDiscard = useStableCallback(plikActionsImpl.discard);
  const plikActions = useMemo<PlikActions>(
    () => ({
      open: plikOpen,
      unpin: plikUnpin,
      markBooked: plikMarkBooked,
      undoManual: plikUndoManual,
      discard: plikDiscard,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /**
   * A pinned statement as the Converter's list takes it: the community, bank
   * and account type already set and its PDF attached — exactly as if it had
   * been dropped in and recognised.
   */
  const entryFor = ({ plik, pdf }: PlikStatus): FileEntry => {
    const adres = adresy.find((a) => a.id === plik.adresId) ?? null;
    const defaultTypeId = kontoTypy.find((k) => k.isDefault)?.id ?? kontoTypy[0]?.id ?? null;
    const account = plik.accountNumber;
    return {
      id: generateId(),
      fileName: plik.fileName,
      filePath: joinScanPath(statementsFolder, plik.relPath),
      bankId: plik.bankId,
      bankName: plik.bankName,
      adresId: adres?.id ?? plik.adresId,
      status: 'pending',
      ...(pdf ? { pdfPath: joinScanPath(statementsFolder, pdf.relPath) } : {}),
      adresAutoMatched: true,
      ...(account ? { detectedAccounts: [account] } : {}),
      accountTypeId: (account ? adres?.accountTypes?.[account] : undefined) ?? defaultTypeId,
    };
  };

  /** Open the conversion dialog over the dashboard with these statements. */
  const openConversion = async (statuses: PlikStatus[], titleOf: (converted: PlikStatus[]) => string) => {
    if (statuses.length === 0) return;
    if (!statementsFolder) {
      notify.warning(t.ksConvertNoFolder);
      return;
    }
    const chosen = await chooseWithoutOverlaps(notify, t, groups, statuses.map((s) => s.plik.id));
    const converted = statuses.filter((s) => chosen.includes(s.plik.id));
    if (converted.length === 0) return;
    setConversion({ title: titleOf(converted), entries: converted.map(entryFor) });
  };

  /**
   * The row's "wrzuć wyciąg": the folder scan runs first — the statement is
   * likely in the folder already — and `DropStatementGate` then shows what the
   * community still has to book, or warns that nothing was found, before the
   * empty conversion dialog opens.
   */
  const dropStatementFor = (group: AddressBookingGroup) => {
    if (group.adresId == null) return;
    setDropScan({ key: group.key, adresId: group.adresId, nazwa: group.nazwa });
  };

  /** The conversion dialog on an empty list, for a statement the folder scan has not found. */
  const openDropFor = (target: DropTarget) => {
    const adres = adresy.find((a) => a.id === target.adresId);
    setConversion({
      title: target.nazwa,
      entries: [],
      dropFor: { adresId: target.adresId, bankId: adres?.bankId ?? null, monthKey },
    });
  };

  const waitingOf = (group: AddressBookingGroup) => group.statements.filter((s) => !s.conversion);

  const convertGroup = (group: AddressBookingGroup) => void openConversion(waitingOf(group), () => group.nazwa);

  const convertOne = (group: AddressBookingGroup, status: PlikStatus) =>
    void openConversion([status], () => `${group.nazwa} · ${status.plik.fileName}`);

  /** The ticked communities that still have something to convert. */
  /** Every ticked community — what "Przypisz" acts on. */
  const tickedGroups = groups.filter((g) => selected.has(g.key) && !g.unassigned);
  /** …of which those with something to convert — what "Konwertuj zaznaczone" acts on. */
  const selectedGroups = tickedGroups.filter((g) => g.ready > 0);
  const selectedFiles = selectedGroups.reduce((n, g) => n + g.ready, 0);

  // What can be ticked: every community on screen — under the current filter and
  // search. A tick serves both batch actions: converting and assigning.
  // A folded section's rows are not on screen, so they are not ticked with the rest.
  const selectable = visible.filter((g) => !g.unassigned && !hiddenKeys.has(g.key));
  const selectedVisible = selectable.filter((g) => selected.has(g.key)).length;
  const allVisibleSelected = selectable.length > 0 && selectedVisible === selectable.length;

  /** The row ticked last — the start of a Shift+click range. */
  const lastTickedRef = useRef<string | null>(null);

  const toggleSelected = (key: string, range = false) => {
    const turnOn = !selected.has(key);
    const from = range && lastTickedRef.current ? selectable.findIndex((g) => g.key === lastTickedRef.current) : -1;
    const to = selectable.findIndex((g) => g.key === key);
    setSelected((prev) => {
      const next = new Set(prev);
      // Shift+click: every row between the last tick and this one takes this
      // row's new state, as in any file list.
      const keys =
        from >= 0 && to >= 0
          ? selectable.slice(Math.min(from, to), Math.max(from, to) + 1).map((g) => g.key)
          : [key];
      for (const k of keys) {
        if (turnOn) next.add(k);
        else next.delete(k);
      }
      return next;
    });
    lastTickedRef.current = key;
  };

  /** The head checkbox: all rows on screen, or none of them. */
  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const g of selectable) {
        if (allVisibleSelected) next.delete(g.key);
        else next.add(g.key);
      }
      return next;
    });
    lastTickedRef.current = null;
  };

  const convertSelected = () => {
    if (selectedGroups.length === 0) return;
    void openConversion(selectedGroups.flatMap(waitingOf), (converted) => {
      const from = selectedGroups.filter((g) => g.statements.some((s) => converted.includes(s)));
      return from.length === 1 ? from[0].nazwa : t.ksConvModalTitleMany.replace('{n}', String(from.length));
    });
  };

  /**
   * Assign the community's month to a person (or nobody). Optimistic, like a
   * DOM tick: the row changes at once; a failed write reloads what is stored.
   */
  const assign = async (group: AddressBookingGroup, email: string | null) => {
    const nazwa = group.nazwa.trim();
    const key = nazwa.toLowerCase();
    setPrzypisania((prev) => {
      const rest = prev.filter((p) => !(p.monthKey === monthKey && p.adresNazwa.trim().toLowerCase() === key));
      if (!email) return rest;
      return [
        ...rest,
        {
          id: -Date.now(),
          monthKey,
          adresId: group.adresId,
          adresNazwa: nazwa,
          email,
          assignedBy: userEmail ?? '',
          assignedAt: new Date().toISOString(),
        },
      ];
    });
    try {
      await window.electronAPI.setKsiegowaniePrzypisanie(monthKey, group.adresId, nazwa, email);
    } catch (err: unknown) {
      notify.error(`${t.ksAssignError}\n${ipcErrorMessage(err, t.errorUnexpected)}`);
    }
    try {
      setPrzypisania(await window.electronAPI.getKsiegowaniaPrzypisania());
    } catch {
      // the optimistic state stays; the next load corrects it
    }
  };

  /** "Przypisz" on the batch bar: one person (or nobody) for every ticked community. */
  const assignTicked = async (email: string | null) => {
    const targets = tickedGroups;
    if (targets.length === 0) return;
    const keys = new Set(targets.map((g) => g.nazwa.trim().toLowerCase()));
    setPrzypisania((prev) => {
      const rest = prev.filter((p) => !(p.monthKey === monthKey && keys.has(p.adresNazwa.trim().toLowerCase())));
      if (!email) return rest;
      const stamp = new Date().toISOString();
      return [
        ...rest,
        ...targets.map((g, i) => ({
          id: -Date.now() - i,
          monthKey,
          adresId: g.adresId,
          adresNazwa: g.nazwa.trim(),
          email,
          assignedBy: userEmail ?? '',
          assignedAt: stamp,
        })),
      ];
    });
    const results = await Promise.allSettled(
      targets.map((g) => window.electronAPI.setKsiegowaniePrzypisanie(monthKey, g.adresId, g.nazwa.trim(), email)),
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed > 0) notify.error(t.ksAssignManyError.replace('{n}', String(failed)));
    else
      notify.success(
        (email ? t.ksAssignManyDone : t.ksUnassignManyDone).replace('{n}', String(targets.length)),
      );
    try {
      setPrzypisania(await window.electronAPI.getKsiegowaniaPrzypisania());
    } catch {
      // the optimistic state stays; the next load corrects it
    }
  };

  const peopleOptions = useMemo(
    () => [...users].sort(comparePeople).map((u) => ({ value: u.email, label: personLabel(u), hint: u.email })),
    [users],
  );

  // What the memoized rows are handed: one identity each for the view's life,
  // taking the row's group or key instead of being a closure per row.
  const rowToggle = useStableCallback(toggleRow);
  const rowSetBooked = useStableCallback(setBooked);
  const rowOpenFile = useStableCallback(openFile);
  const rowShowInHistory = useStableCallback((query: string) => onShowInHistory?.(query));
  const rowConvert = useStableCallback(convertGroup);
  const rowConvertOne = useStableCallback(convertOne);
  const rowDropStatement = useStableCallback(dropStatementFor);
  const rowToggleSelected = useStableCallback(toggleSelected);
  const rowAssign = useStableCallback((group: AddressBookingGroup, email: string | null) => void assign(group, email));
  const reorderActions = useMemo<ReorderActions>(
    () => ({
      onStart: (key) => setPrioDrag({ from: key, over: null }),
      onOver: (key) => setPrioDrag((d) => (d && d.over !== key ? { ...d, over: key } : d)),
      onEnd: () => setPrioDrag(null),
    }),
    [],
  );
  const reorderDrop = useStableCallback((key: string) => {
    if (prioDrag) dropPriority(prioDrag.from, key);
    setPrioDrag(null);
  });

  /* ------------------------------- Rendering ----------------------------- */

  if (isLoading) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  const monthNumber = Number(monthKey.split('-')[1]) || 1;
  const monthName = monthLabel(monthKey, locale).replace(/\s*\d{4}$/, '');
  const year = monthKey.split('-')[0];

  /**
   * How much of the month is left, on exactly the measure the progress bar
   * uses: every community in the book, minus the ones whose files are all
   * ticked in DOM. So it counts a community with nothing generated yet the same
   * as one whose files are waiting — both are still to do — and it hits zero at
   * the same moment the bar hits 100%.
   *
   * Not `todo` (files of the conversions that happened to run), which is what
   * this used to say: in a month where half the communities had no file at all,
   * "zostało plików: 37" made the remaining work look like a fraction of what
   * it was.
   */
  const remaining = Math.max(0, totals.addresses - totals.dom);

  /**
   * Bookings, counted by community rather than by file: how many communities
   * produced at least one accounting file this month. `unbooked` is the ones
   * that produced none, so this is its complement.
   *
   * A community's month is usually several files (one per account type), so the
   * file count answered a question nobody asks — thirty-seven files across how
   * many communities? — while every other number on this screen is a community.
   */
  const withBooking = Math.max(0, totals.addresses - totals.unbooked);

  /**
   * What this month holds. It used to open with `totals.rows` — the whole
   * address book plus the "bez przypisanej wspólnoty" row — so a header reading
   * "Wrzesień 2026" said "63 wspólnoty" whether September had work for sixty of
   * them or for four, and counted a row that is not a community at all.
   *
   * The two figures can land on the same number (32 with a booking, 31 of them
   * ticked, so 32 of 63 still to mark) — hence labels that say plainly which is
   * which rather than leaving two identical numbers side by side.
   */
  const facts = [
    `${plural(
      withBooking,
      language,
      ['wspólnota', 'wspólnoty', 'wspólnot'],
      ['community', 'communities'],
    )} ${t.ksFactsWithBooking}`,
    `${remaining} ${t.ksFactsLeft}`,
  ];
  // The unit is the community, exactly as in the "Błędy" tile below: that tile
  // counts communities with a failed conversion (2), while `totals.errors` counts
  // the failed FILES behind them (5) — and a banner that said "5 błędy" over a
  // tile that said 2 contradicted it. Only when every failure sits in the row
  // with no community (so the tile reads 0) does the banner fall back to files,
  // and then it says so.
  const errorsOnlyInFiles = totals.withErrors === 0 && totals.errors > 0;
  if (totals.withErrors > 0) facts.push(`${totals.withErrors} ${t.ksFactsErrors}`);
  else if (errorsOnlyInFiles) facts.push(`${totals.errors} ${t.ksFactsErrorFiles}`);
  // Said, because they are out of the progress bar's "{done} z {total}".
  if (totals.excluded > 0) facts.push(t.ksFactsExcluded.replace('{n}', String(totals.excluded)));

  /**
   * The banner's last line is about priorities and nothing else: which
   * communities are flagged this month, in queue order. The month's other
   * numbers are the facts line above and the tiles below, and the old "what to do
   * next" sentence repeated them — so it gave way to the one thing the banner has
   * that the rest of the screen does not summarise.
   */
  const PRIORITY_SHOWN = 4;
  const shownPriorities = priorityGroups.slice(0, PRIORITY_SHOWN);
  const hiddenPriorities = priorityGroups.length - shownPriorities.length;

  const noopToggle = () => undefined;
  const renderRow = (group: AddressBookingGroup, index: number) => (
    <CommunityRow
      key={group.key}
      group={group}
      language={language}
      locale={locale}
      open={focusNazwa ? true : isOpen(group.key)}
      onToggle={focusNazwa ? noopToggle : rowToggle}
      saving={group.rows.some((r) => saving.has(r.entry.id)) ? saving : NO_SAVING}
      formatDateTime={formatDateTime}
      kontoTypy={kontoTypy}
      onSetBooked={rowSetBooked}
      onOpenFile={rowOpenFile}
      onShowInHistory={onShowInHistory ? rowShowInHistory : undefined}
      noteActions={noteActions}
      noteBusy={noteBusy.has(group.key)}
      plikActions={plikActions}
      onConvert={rowConvert}
      onConvertOne={rowConvertOne}
      onDropStatement={allowDropStatement ? rowDropStatement : undefined}
      selected={selected.has(group.key)}
      onToggleSelected={rowToggleSelected}
      hideSelect={focusNazwa !== undefined || focusNazwy !== undefined}
      assignee={assigneeOf(group)}
      users={users}
      peopleOptions={peopleOptions}
      onAssign={rowAssign}
      userEmail={userEmail}
      reorderable={index < queueLength && !!group.priority}
      reorderBusy={orderSaving}
      reorderDragging={prioDrag?.from === group.key}
      reorderOver={prioDrag !== null && prioDrag.over === group.key && prioDrag.from !== group.key}
      reorderActions={reorderActions}
      onReorderDrop={reorderDrop}
    />
  );

  if (focusNazwa !== undefined || focusNazwy !== undefined) {
    const byName = new Map(groups.map((g) => [g.nazwa.trim().toLowerCase(), g]));
    const focused = (focusNazwy ?? [focusNazwa ?? ''])
      .map((n) => byName.get(n.trim().toLowerCase()))
      .filter((g): g is AddressBookingGroup => !!g);
    return (
      <div className="ksieg-focus">
        {isLoading ? (
          <Loader label={t.loading} />
        ) : focused.length === 0 ? (
          <div className="ksieg-empty">
            <Icon name="search" size={34} />
            <span>{t.ksNoResults}</span>
          </div>
        ) : (
          <div className="ksieg-rows">{focused.map((g) => renderRow(g, queueLength))}</div>
        )}
        {conversion && (
          <ConversionModal
            language={language}
            title={conversion.title}
            entries={conversion.entries}
            dropFor={conversion.dropFor}
            onClose={(converted) => {
              setConversion(null);
              if (converted) {
                setSelected(new Set());
                void load(true);
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    // `--fill` so the lower band reaches the bottom of the window on a short
    // month; the page still scrolls once the list outgrows it.
    <div className="content-body content-body--fill">
      <div className="ksieg">
        {/* -------------------- Area two: the month's bookings -------------- */}
        <section
          className="ks-area ks-area--ksieg ks-area--ksieg-solo"
          // On the section, not the banner: the band's ground takes the month's
          // colour too, and the banner inherits it from here.
          style={{ ['--month-accent' as string]: monthAccent(monthNumber) }}
        >
        {/* ---------------------------- Month bar --------------------------- */}
        {/* The month's colour is the ground of the banner only; the content below
            stands on the bookings' usual ground. */}
        <div className="ksieg-banner-band">
        <header className="ksieg-hero">
          <div className="ksieg-hero__art">
            <MonthIllustration month={monthNumber} />
          </div>

          <div className="ksieg-hero__id">
            <span className="ksieg-hero__eyebrow">
              <Icon name="book" size={13} /> {t.ksTitle}
            </span>
            <h1 className="ksieg-hero__month">
              {monthName}
              <span>{year}</span>
            </h1>
            <p className="ksieg-hero__facts">{facts.join(' · ')}</p>
            {/* The month's priority queue — order and communities, nothing else. */}
            <p
              className={`ksieg-hero__nudge ksieg-hero__prio${
                priorityGroups.length === 0 ? ' is-empty' : ''
              }`}
            >
              <Icon name="flag" size={14} />
              {priorityGroups.length === 0 ? (
                t.ksPrioNone
              ) : (
                <>
                  <span className="ksieg-hero__prio-label">{t.ksPrioLine}</span>
                  {shownPriorities.map((g) => (
                    <span key={g.key} className="ksieg-hero__prio-item">
                      <b>{g.priorityRank}</b> {g.nazwa}
                    </span>
                  ))}
                  {hiddenPriorities > 0 && (
                    <span className="ksieg-hero__prio-more">
                      {t.ksPrioMore.replace('{n}', String(hiddenPriorities))}
                    </span>
                  )}
                </>
              )}
            </p>
          </div>

          <div className="ksieg-hero__nav">
            <button
              type="button"
              className="ksieg-nav-today ksieg-nav-cheat"
              onClick={() => void openSciagawka()}
              disabled={openingSciagawka}
              data-tip={t.ksSciagawkaHint}
            >
              <Icon name="file-text" size={15} />
              {t.ksSciagawka}
            </button>
            <button
              type="button"
              className="ksieg-nav-arrow"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
              data-tip={t.ksMonthPrev}
              aria-label={t.ksMonthPrev}
            >
              <Icon name="chevron-left" size={17} />
            </button>
            <Select
              overlay
              value={monthKey}
              options={monthOptions}
              onChange={setMonthKey}
              ariaLabel={t.ksMonthPick}
              className="ksieg-nav-select"
            />
            <button
              type="button"
              className="ksieg-nav-arrow"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
              data-tip={t.ksMonthNext}
              aria-label={t.ksMonthNext}
            >
              <Icon name="chevron-right" size={17} />
            </button>
            <button
              type="button"
              className="ksieg-nav-today"
              onClick={() => setMonthKey(currentMonthKey())}
              disabled={monthKey === currentMonthKey()}
            >
              {t.ksThisMonth}
            </button>
            <button
              type="button"
              className="ksieg-scan-btn"
              onClick={() => setShowScan(true)}
              data-tip={t.ksScanButtonHint}
            >
              <Icon name="search" size={15} />
              <span>{t.ksScanButton}</span>
            </button>
            <button
              type="button"
              className="ksieg-nav-arrow"
              onClick={() => void refresh()}
              disabled={isRefreshing}
              data-tip={t.ksRefresh}
              aria-label={t.ksRefresh}
            >
              <Icon name="refresh" size={16} />
            </button>
          </div>

          <div className="ksieg-hero__progress">
            <div className="ksieg-progress__head">
              <span className="ksieg-progress__label">{t.ksProgressLabel}</span>
              <span className="ksieg-progress__value">
                {t.ksProgressDone
                  .replace('{done}', String(totals.dom))
                  .replace('{total}', String(totals.addresses))}
                <strong>{totals.domPercent}%</strong>
              </span>
            </div>
            <div className="ksieg-progress__track">
              <div className="ksieg-progress__fill" style={{ width: `${totals.domPercent}%` }} />
            </div>
          </div>
        </header>
        </div>

        <div className="ksieg-content">
        <KontroleKsiegowan
          language={language}
          userEmail={userEmail}
          users={users}
          formatDateTime={formatDateTime}
          reloadKey={settleId}
        />

        {/* ------------------------ Categories / filters -------------------- */}
        <BookingTiles totals={totals} language={language} filter={filter} onFilter={setFilter} order={tiles} />

        {/* ----------------------------- Toolbar ---------------------------- */}
        <div className="ksieg-toolbars">
          {/* The list itself: find a community, and how the result is ordered and cut. */}
          <div className="ksieg-toolbar">
            <div className="ksieg-search">
              <Icon name="search" size={15} />
              <input
                type="text"
                placeholder={t.ksSearch}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              {(searchActive || searchInput.trim().length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                  }}
                  data-tip={t.close}
                  aria-label={t.close}
                >
                  <Icon name="x" size={14} />
                </button>
              )}
            </div>
            <span className="ksieg-toolbar__count">
              {plural(visible.length, language, ['wspólnota', 'wspólnoty', 'wspólnot'], ['community', 'communities'])}
            </span>
            <Select
              value={sort}
              size="sm"
              options={[
                { value: 'todo-first', label: t.ksSortTodo },
                { value: 'name', label: t.ksSortName },
                { value: 'recent', label: t.ksSortRecent },
                { value: 'bank', label: t.ksSortBank },
              ]}
              onChange={(value) => setSort(value as BookingSort)}
              className="ksieg-toolbar__sort"
            />
            {/* A view, not a filter: every community stays, cut into sections. */}
            <Select
              size="sm"
              className={`ksieg-toolbar__group${grouping === 'none' ? '' : ' is-active'}`}
              value={grouping}
              options={[
                { value: 'none', label: t.ksGroupNone },
                { value: 'bank', label: t.ksGroupBank },
                { value: 'status', label: t.ksGroupStatus },
              ]}
              onChange={(value) => setGrouping(value as BookingGrouping)}
              ariaLabel={t.ksGroupLabel}
              title={t.ksGroupLabel}
            />
            {orderStale && (
              <button
                type="button"
                className="ksieg-resort"
                onClick={() => setSettleId((id) => id + 1)}
                data-tip={t.ksResortHint}
              >
                <Icon name="refresh" size={13} />
                <span>{t.ksResort}</span>
              </button>
            )}
          </div>
          {/* What narrows the list: each control marks itself while it does. */}
          <div className="ksieg-toolbar ksieg-toolbar--filters">
            <span className="ksieg-toolbar__label">{t.ksFiltersLabel}</span>
            {/* Kto: whose communities this month — like the Zadania board's filter. */}
            <SearchableSelect
              size="sm"
              overlay
              className={`ksieg-toolbar__who${whoFilter.kind === 'all' ? '' : ' is-active'}`}
              menuMinWidth={240}
              value={whoFilterValue(whoFilter)}
              options={[
                { value: 'all', label: t.ksWhoAll },
                { value: 'mine', label: t.ksWhoMine },
                { value: 'none', label: t.ksWhoNone },
                ...peopleOptions.map((o) => ({ ...o, value: `p:${o.value}` })),
              ]}
              onChange={(value) => setWhoFilter(parseWhoFilter(value))}
              searchPlaceholder={t.zadSearchPerson}
              emptyText={t.zadNoPersonFound}
              ariaLabel={t.ksWhoLabel}
              title={t.ksWhoLabel}
            />
            {/* Bank: only one bank's communities — a filter like "Kto". */}
            <Select
              size="sm"
              className={`ksieg-toolbar__bank${bankFilter === 'all' ? '' : ' is-active'}`}
              value={bankFilter}
              options={[
                { value: 'all', label: t.ksBankFilterAll },
                ...bankChoices.banks.map((b) => ({ value: b.key, label: b.name })),
                ...(bankChoices.multi || bankFilter === 'multi' ? [{ value: 'multi', label: t.ksBankMulti }] : []),
                ...(bankChoices.none || bankFilter === 'none' ? [{ value: 'none', label: t.ksBankNone }] : []),
                // A remembered bank no longer on the list stays choosable, so the
                // picker never shows an empty value while it still filters.
                ...(bankFilter.startsWith('bank:') && !bankChoices.banks.some((b) => b.key === bankFilter)
                  ? [{ value: bankFilter, label: bankFilter.slice('bank:'.length) }]
                  : []),
              ]}
              onChange={setBankFilter}
              ariaLabel={t.ksBankFilterLabel}
              title={t.ksBankFilterLabel}
            />
            {/* Only communities with a note — a toggle, counted like the tiles. */}
            <button
              type="button"
              className={`ksieg-toolbar__notes${notesOnly ? ' is-active' : ''}`}
              aria-pressed={notesOnly}
              onClick={() => setNotesOnly(!notesOnly)}
              data-tip={t.ksNotesFilterHint}
            >
              <Icon name="message-square" size={14} />
              <span>{t.ksNotesFilter}</span>
              <span className="ksieg-toolbar__notes-count">{notesCount}</span>
            </button>
            {/* Only communities whose posted statement stops short of the month. */}
            <button
              type="button"
              className={`ksieg-toolbar__notes${partialOnly ? ' is-active' : ''}`}
              aria-pressed={partialOnly}
              onClick={() => setPartialOnly(!partialOnly)}
              data-tip={t.ksPartialFilterHint}
            >
              <Icon name="calendar" size={14} />
              <span>{t.ksPartialFilter}</span>
              <span className="ksieg-toolbar__notes-count">{partialCount}</span>
            </button>
            {/* Only communities with overlapping statements. Rare, so the toggle is there only when it has something to show. */}
            {(overlapCount > 0 || overlapOnly) && (
              <button
                type="button"
                className={`ksieg-toolbar__notes${overlapOnly ? ' is-active' : ''}`}
                aria-pressed={overlapOnly}
                onClick={() => setOverlapOnly(!overlapOnly)}
                data-tip={t.ksOverlapFilterHint}
              >
                <Icon name="alert-triangle" size={14} />
                <span>{t.ksOverlapBadge}</span>
                <span className="ksieg-toolbar__notes-count">{overlapCount}</span>
              </button>
            )}
            {(whoFilter.kind !== 'all' || bankFilter !== 'all' || notesOnly || partialOnly || overlapOnly) && (
              <button
                type="button"
                className="ksieg-toolbar__clear"
                onClick={() => {
                  setWhoFilter({ kind: 'all' });
                  setBankFilter('all');
                  setNotesOnly(false);
                  setPartialOnly(false);
                  setOverlapOnly(false);
                }}
              >
                <Icon name="x" size={13} />
                <span>{t.ksFiltersClear}</span>
              </button>
            )}
          </div>
        </div>

        {/* -------------------------- The communities ------------------------ */}
        {visible.length === 0 ? (
          <div className="ksieg-empty">
            <Icon name={totals.rows === 0 ? 'calendar' : 'search'} size={34} />
            <span>{totals.rows === 0 ? t.ksMonthEmpty : t.ksNoResults}</span>
          </div>
        ) : (
          <div className="ksieg-rows">
            {/* Ticks every community the filter shows that has something to
                convert — aligned over the rows' own ticks. */}
            {selectable.length > 0 && (
              <div className="ksieg-selall">
                <span className="ksieg-row__select">
                  <label
                    className={`ks-check${allVisibleSelected ? ' is-on' : ''}${
                      selectedVisible > 0 && !allVisibleSelected ? ' is-mixed' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="ks-check__input"
                      checked={allVisibleSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = selectedVisible > 0 && !allVisibleSelected;
                      }}
                      onChange={toggleAllVisible}
                      aria-label={t.ksSelectAll}
                    />
                    <span className="ks-check__box" aria-hidden="true">
                      <Icon name={selectedVisible > 0 && !allVisibleSelected ? 'minus' : 'check'} size={12} strokeWidth={3} />
                    </span>
                  </label>
                </span>
                <button type="button" className="ksieg-selall__label" onClick={toggleAllVisible}>
                  {allVisibleSelected ? t.ksSelectNone : t.ksSelectAll}
                </button>
                <span className="ksieg-selall__hint">{t.ksSelectRangeHint}</span>
              </div>
            )}
            {(() => {
              const rest = visible.slice(queueLength);
              return (
                <>
                  {/* The queue is set apart from the rest by a heading above it
                      and a divider (or the sections) under it — the numbers on
                      the rows say WHICH order, these say WHERE the queue ends. */}
                  {queueLength > 0 && (
                    <div className="ksieg-queue-head">
                      <Icon name="flag" size={14} />
                      <b>{t.ksPrioQueueTitle}</b>
                      <span>{t.ksPrioQueueSub}</span>
                    </div>
                  )}
                  {visible.slice(0, queueLength).map((group, i) => renderRow(group, i))}
                  {grouping === 'none' ? (
                    <>
                      {queueLength > 0 && rest.length > 0 && (
                        <div className="ksieg-queue-divider">
                          <span>{t.ksPrioRest}</span>
                        </div>
                      )}
                      {rest.map((group, i) => renderRow(group, queueLength + i))}
                    </>
                  ) : (
                    // One framed, tinted block per bank or status; its head folds it.
                    sections.map(({ section, groups: sectionGroups, start }) => {
                      const collapsed = isSectionCollapsed(section.key);
                      const hint = sectionHint(section, t);
                      return (
                        <section
                          key={section.key}
                          className={`ksieg-section${collapsed ? ' is-collapsed' : ''}`}
                          style={{ ['--section-color' as string]: sectionColor(section) }}
                        >
                          <button
                            type="button"
                            className="ksieg-section__head"
                            onClick={() => toggleSection(section.key)}
                            aria-expanded={!collapsed}
                            data-tip={collapsed ? t.ksSectionExpand : t.ksSectionCollapse}
                          >
                            <Icon
                              name={collapsed ? 'chevron-right' : 'chevron-down'}
                              size={16}
                              className="ksieg-section__chevron"
                            />
                            <span className="ksieg-section__icon">
                              <Icon name={sectionIcon(section)} size={14} />
                            </span>
                            <b>{sectionLabel(section, t)}</b>
                            <span className="ksieg-section__count">
                              {plural(
                                sectionGroups.length,
                                language,
                                ['wspólnota', 'wspólnoty', 'wspólnot'],
                                ['community', 'communities'],
                              )}
                            </span>
                            {hint && <span className="ksieg-section__hint">{hint}</span>}
                          </button>
                          {!collapsed && sectionGroups.map((group, i) => renderRow(group, start + i))}
                        </section>
                      );
                    })
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* ------- Ticked communities, converted together: floats at the bottom ------- */}
        {tickedGroups.length > 0 && (
          <div className="ksieg-selbar">
            <Icon name="check-circle" size={16} />
            <span className="ksieg-selbar__text">
              {t.ksSelectionBar
                .replace('{k}', String(tickedGroups.length))
                .replace('{n}', String(selectedFiles))}
            </span>
            <button type="button" className="ksieg-selbar__clear" onClick={() => setSelected(new Set())}>
              {t.ksSelectClear}
            </button>
            {/* Assign every ticked community to one person — a picker that acts on
                pick, dressed as a button beside "Konwertuj zaznaczone". */}
            <span className="ksieg-selbar__assign-wrap">
            <Icon name="user-plus" size={15} className="ksieg-selbar__assign-icon" />
            <SearchableSelect
              className="ksieg-selbar__assign"
              overlay
              menuMinWidth={260}
              value=""
              options={[
                ...(userEmail ? [{ value: ASSIGN_TO_ME, label: t.ksAssignToMe, hint: '' }] : []),
                // Not '': the picker's own value is empty, so that would show as chosen.
                { value: UNASSIGN, label: t.ksAssignNobody, hint: '' },
                ...peopleOptions,
              ]}
              onChange={(v) =>
                void assignTicked(v === ASSIGN_TO_ME ? userEmail ?? null : v === UNASSIGN ? null : v || null)
              }
              placeholder={t.ksAssignTicked}
              searchPlaceholder={t.zadSearchPerson}
              emptyText={t.zadNoPersonFound}
              ariaLabel={t.ksAssignTicked}
            />
            </span>
            {selectedFiles > 0 && (
              <button type="button" className="ksieg-convert" onClick={convertSelected}>
                <Icon name="zap" size={16} />
                <span>{t.ksConvertSelected.replace('{n}', String(selectedFiles))}</span>
              </button>
            )}
          </div>
        )}
        </div>
        </section>
      </div>

      {conversion && (
        <ConversionModal
          language={language}
          title={conversion.title}
          entries={conversion.entries}
          dropFor={conversion.dropFor}
          onClose={(converted) => {
            setConversion(null);
            if (converted) {
              setSelected(new Set());
              void load(true);
            }
          }}
        />
      )}

      {dropScan && (
        <StatementScanModal
          language={language}
          monthKey={monthKey}
          monthLabel={monthLabel(monthKey, locale)}
          locale={locale}
          beforeDrop={{ nazwa: dropScan.nazwa }}
          onClose={(changed, outcome) => {
            const target = dropScan;
            setDropScan(null);
            void (async () => {
              // The gate reads the community's row from the reloaded files.
              if (changed) await loadPliki();
              if (outcome) setDropGate({ target, skipped: outcome.skipped, unrecognized: outcome.skipped ? 0 : outcome.unrecognized });
            })();
          }}
        />
      )}

      {dropGate &&
        (() => {
          const group = groups.find((g) => g.key === dropGate.target.key);
          return (
            <DropStatementGate
              language={language}
              nazwa={dropGate.target.nazwa}
              monthLabel={monthLabel(monthKey, locale)}
              group={group}
              skipped={dropGate.skipped}
              unrecognized={dropGate.unrecognized}
              statementsFolder={statementsFolder}
              onCancel={() => setDropGate(null)}
              onConvert={() => {
                setDropGate(null);
                if (group) convertGroup(group);
              }}
              onDrop={() => {
                setDropGate(null);
                openDropFor(dropGate.target);
              }}
            />
          );
        })()}

      {showScan && (
        <StatementScanModal
          language={language}
          monthKey={monthKey}
          monthLabel={monthLabel(monthKey, locale)}
          locale={locale}
          onClose={(changed) => {
            setShowScan(false);
            if (changed) void loadPliki();
          }}
        />
      )}

    </div>
  );
};

/* ---------------------------- Banks and sections ---------------------------- */

/**
 * A section's colour: grey for every bank — a bank is not a state, and a colour
 * per bank turned the list into a rainbow — and its status's as the rows show it.
 */
function sectionColor(section: BookingSection): string {
  if (section.grouping === 'bank') return 'var(--text-tertiary)';
  const colors: Record<StatusSection, string> = {
    todo: 'var(--warning)',
    ready: 'var(--info)',
    missing: 'var(--text-tertiary)',
    done: 'var(--success)',
    excluded: 'var(--text-secondary)',
  };
  return colors[section.status];
}

const STATUS_SECTION_ICON: Record<StatusSection, React.ComponentProps<typeof Icon>['name']> = {
  todo: 'clipboard',
  ready: 'zap',
  missing: 'file-text',
  done: 'check-circle',
  excluded: 'ban',
};

function sectionIcon(section: BookingSection): React.ComponentProps<typeof Icon>['name'] {
  return section.grouping === 'bank' ? 'landmark' : STATUS_SECTION_ICON[section.status];
}

/** A section's heading: the bank (or what stands for one), or the status. */
function sectionLabel(section: BookingSection, t: Trans): string {
  if (section.grouping === 'status') {
    if (section.status === 'todo') return t.ksStatusTodo;
    if (section.status === 'ready') return t.ksStatusReady;
    if (section.status === 'missing') return t.ksStatusMissing;
    if (section.status === 'excluded') return t.ksStatusExcluded;
    return t.ksStatusDone;
  }
  if (section.bank.kind === 'multi') return t.ksBankMulti;
  if (section.bank.kind === 'none') return t.ksBankNone;
  return section.bank.names[0];
}

/** What a status section holds, in a few words; banks need none. */
function sectionHint(section: BookingSection, t: Trans): string | null {
  if (section.grouping !== 'status') return null;
  if (section.status === 'todo') return t.ksStatusTodoHint;
  if (section.status === 'ready') return t.ksStatusReadyHint;
  if (section.status === 'missing') return t.ksStatusMissingHint;
  if (section.status === 'excluded') return t.ksStatusExcludedHint;
  return t.ksStatusDoneHint;
}

/** The chip's hint: which bank, and where the app knows it from. */
function bankTip(bank: CommunityBank, t: Trans): string {
  if (bank.kind === 'none') return t.ksBankNoneHint;
  if (bank.kind === 'multi') return t.ksBankMultiHint.replace('{banks}', bank.names.join(', '));
  return bank.source === 'adres' ? t.ksBankFromAdresHint : t.ksBankFromFilesHint;
}

/* ---------------------------- Category tiles ------------------------------ */

interface TileProps {
  icon: React.ComponentProps<typeof Icon>['name'];
  value: number;
  label: string;
  hint: string;
  tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
  active: boolean;
  onClick: () => void;
}

/**
 * A tile is a filter, and every tile counts the same unit — communities. Mixing
 * files and communities in one row of numbers is what made this unreadable; the
 * file counts live in the month bar and the progress bar instead.
 */
const Tile: React.FC<TileProps> = ({ icon, value, label, hint, tone, active, onClick }) => (
  <button
    type="button"
    className={`ksieg-tile ksieg-tile--${tone} ${active ? 'is-active' : ''}`}
    onClick={onClick}
    aria-pressed={active}
  >
    <span className="ksieg-tile__icon">
      <Icon name={icon} size={16} />
    </span>
    <span className="ksieg-tile__value">{value}</span>
    <span className="ksieg-tile__label">{label}</span>
    <span className="ksieg-tile__hint">{hint}</span>
  </button>
);

/** Each filter tile's icon, tone and words — everything but its count. */
function bookingTileLooks(
  t: (typeof translations)[Language],
): Record<BookingFilter, Pick<TileProps, 'icon' | 'tone' | 'label' | 'hint'>> {
  return {
    all: { icon: 'map-pin', tone: 'neutral', label: t.ksTileAll, hint: t.ksTileAllHint },
    unbooked: { icon: 'file-text', tone: 'accent', label: t.ksTileUnbooked, hint: t.ksTileUnbookedHint },
    // The files "Znajdź pliki księgowe" pinned — same unit, communities.
    ready: { icon: 'file-check', tone: 'accent', label: t.ksTileReady, hint: t.ksTileReadyHint },
    waiting: { icon: 'clipboard', tone: 'warning', label: t.ksTileWaiting, hint: t.ksTileWaitingHint },
    dom: { icon: 'check-circle', tone: 'success', label: t.ksTileDom, hint: t.ksTileDomHint },
    nofiles: { icon: 'folder', tone: 'neutral', label: t.ksTileNoFiles, hint: t.ksTileNoFilesHint },
    nopdf: { icon: 'file-text', tone: 'warning', label: t.ksTileNoPdf, hint: t.ksTileNoPdfHint },
    errors: { icon: 'alert-triangle', tone: 'danger', label: t.ksTileErrors, hint: t.ksTileErrorsHint },
    // Marked by hand: nothing to post this month (no statement from the bank…).
    excluded: { icon: 'ban', tone: 'neutral', label: t.ksTileExcluded, hint: t.ksTileExcludedHint },
  };
}

/** The tiles as the order dialog (Ustawienia → Kolejność filtrów) lists them. */
export function bookingTileOrderItems(
  language: Language,
  order: BookingFilter[],
): { id: string; label: string; icon: React.ComponentProps<typeof Icon>['name'] }[] {
  const looks = bookingTileLooks(translations[language]);
  return order.map((id) => ({ id, label: looks[id].label, icon: looks[id].icon }));
}

function tileCount(totals: BookingTotals, id: BookingFilter): number {
  return {
    all: totals.rows,
    unbooked: totals.unbooked,
    ready: totals.ready,
    waiting: totals.waiting,
    dom: totals.dom,
    nofiles: totals.noFiles,
    nopdf: totals.noPdf,
    errors: totals.withErrors,
    excluded: totals.excluded,
  }[id];
}

const BookingTiles: React.FC<{
  totals: BookingTotals;
  language: Language;
  filter: BookingFilter;
  onFilter: (filter: BookingFilter) => void;
  /** Left to right, as the person arranged them. */
  order: BookingFilter[];
}> = ({ totals, language, filter, onFilter, order }) => {
  const looks = bookingTileLooks(translations[language]);
  return (
    <div className="ksieg-tiles">
      {order.map((id) => (
        <Tile
          key={id}
          {...looks[id]}
          value={tileCount(totals, id)}
          active={filter === id}
          onClick={() => onFilter(id)}
        />
      ))}
    </div>
  );
};

/* --------------------------- One community row ---------------------------- */

type MetricTone = 'ok' | 'wait' | 'err';

/**
 * A row's counts as ONE coloured dot, the avatar's shape: the most pressing
 * number inside — errors (red), then files to convert / waiting for DOM (amber),
 * then what is in DOM (green), else a neutral count of files — and the full
 * list (files · in DOM · waiting · to convert · errors) on hover, under the
 * row's progress bar (share of its files already in DOM).
 */
const Metrics: React.FC<{
  items: { value: number; label: string; tone?: MetricTone }[];
  /** Share of the files in DOM, 0–100; `null` when there are no files yet. */
  progress: number | null;
  progressLabel: string;
}> = ({ items, progress, progressLabel }) => {
  const urgency: Record<MetricTone, number> = { err: 0, wait: 1, ok: 2 };
  // Reversed first, so of two amber counts the later one ("do konwersji", the
  // earlier step of the work) wins the stable sort.
  const lead =
    [...items]
      .reverse()
      .filter((m) => m.tone && m.value > 0)
      .sort((a, b) => urgency[a.tone!] - urgency[b.tone!])[0] ?? items[0];
  return (
    <span className="ksieg-stats" aria-label={items.map((m) => `${m.label}: ${m.value}`).join(', ')}>
      <span className={`ksieg-stats__dot ksieg-stats__dot--${lead.value > 0 && lead.tone ? lead.tone : 'none'}`}>
        {lead.value}
      </span>
      <span className="ksieg-stats__pop" role="tooltip">
        <span className="ksieg-stats__progress">
          <span className="ksieg-stats__seg">
            <i>{progressLabel}</i>
            <b>{progress === null ? '—' : `${progress}%`}</b>
          </span>
          <span className="ksieg-stats__bar">
            <span style={{ width: `${progress ?? 0}%` }} />
          </span>
        </span>
        {items.map((m) => (
          <span
            key={m.label}
            className={`ksieg-stats__seg${m.tone ? ` ksieg-stats__seg--${m.tone}` : ''}${m.value === 0 ? ' is-zero' : ''}`}
          >
            <i>{m.label}</i>
            <b>{m.value}</b>
          </span>
        ))}
      </span>
    </span>
  );
};

/**
 * What a row can do to its own priority and notes. Built per row by the view —
 * which owns the data and the writes — so the row stays a presentation of one
 * community and never learns about the month, the lists or the IPC.
 */
/**
 * The same actions as the view hands them to every row: one object for all
 * rows, each method told which row's group it is for — so a memoized row is
 * not re-rendered just because its closures were rebuilt.
 */
interface NoteActionsFor {
  togglePriority: (group: AddressBookingGroup) => Promise<void>;
  savePriorityNote: (group: AddressBookingGroup, text: string, mentions: string[]) => Promise<boolean>;
  clearPriorityNote: (group: AddressBookingGroup) => Promise<boolean>;
  addUwaga: (group: AddressBookingGroup, text: string, mentions: string[]) => Promise<boolean>;
  updateUwaga: (group: AddressBookingGroup, id: number, text: string, mentions: string[]) => Promise<boolean>;
  setUwagaResolved: (group: AddressBookingGroup, id: number, resolved: boolean) => Promise<boolean>;
  deleteUwaga: (group: AddressBookingGroup, id: number) => Promise<boolean>;
  /** Mark the community "nieksięgowalna" this month. */
  markExcluded: (group: AddressBookingGroup) => Promise<boolean>;
  /** Take the mark off — the community is posted as usual this month again. */
  unmarkExcluded: (group: AddressBookingGroup) => Promise<boolean>;
}

/** Dragging a queue row onto another — keyed by the rows' group keys. */
interface ReorderActions {
  onStart: (key: string) => void;
  onOver: (key: string) => void;
  onEnd: () => void;
}

interface NoteActions {
  /** A write for this row is in flight; its controls wait for it to land. */
  busy: boolean;
  /** Flag the community (end of the queue) or take the flag off. */
  togglePriority: () => Promise<void>;
  savePriorityNote: (text: string, mentions: string[]) => Promise<boolean>;
  /** Empty the priority's note (asks first); the flag itself stays. */
  clearPriorityNote: () => Promise<boolean>;
  addUwaga: (text: string, mentions: string[]) => Promise<boolean>;
  updateUwaga: (id: number, text: string, mentions: string[]) => Promise<boolean>;
  setUwagaResolved: (id: number, resolved: boolean) => Promise<boolean>;
  deleteUwaga: (id: number) => Promise<boolean>;
  markExcluded: () => Promise<boolean>;
  unmarkExcluded: () => Promise<boolean>;
}

/**
 * One community of the month. Memoized: the dashboard re-renders on every tick,
 * dialog and key typed, and a month holds a hundred communities. The view hands
 * it only stable actions (taking this row's group or key) and per-row values.
 */
const CommunityRow = React.memo(function CommunityRow({
  group,
  language,
  locale,
  open,
  onToggle,
  saving,
  formatDateTime,
  kontoTypy,
  onSetBooked,
  onOpenFile,
  onShowInHistory,
  noteActions,
  noteBusy,
  plikActions,
  onConvert,
  onConvertOne,
  onDropStatement,
  selected,
  onToggleSelected,
  hideSelect,
  assignee,
  users,
  peopleOptions,
  onAssign,
  userEmail,
  reorderable,
  reorderBusy,
  reorderDragging,
  reorderOver,
  reorderActions,
  onReorderDrop,
}: {
  group: AddressBookingGroup;
  language: Language;
  locale: string;
  open: boolean;
  onToggle: (key: string) => void;
  /** Files with a tick in flight — only handed in when one of them is this row's. */
  saving: ReadonlySet<number>;
  formatDateTime: (iso: string) => string;
  /** The account types, to say which account each conversion posted to. */
  kontoTypy: KontoTyp[];
  onSetBooked: (ids: number[], booked: boolean, announce: boolean) => Promise<void>;
  onOpenFile: (filePath: string) => void;
  onShowInHistory?: (query: string) => void;
  noteActions: NoteActionsFor;
  /** A priority / note write for this row is in flight. */
  noteBusy: boolean;
  plikActions: PlikActions;
  /** Convert the community's waiting statements, in the dialog over the dashboard. */
  onConvert: (group: AddressBookingGroup) => void;
  /** Convert one of them. */
  onConvertOne: (group: AddressBookingGroup, status: PlikStatus) => void;
  /** Open the conversion dialog for a statement of this community that the user brings by hand. */
  onDropStatement?: (group: AddressBookingGroup) => void;
  /** Ticked for converting together with other communities. */
  selected: boolean;
  /** `range`: Shift was held — tick everything since the last tick. */
  onToggleSelected: (key: string, range: boolean) => void;
  /** No batch tick — the row stands alone (the Pulpit's window). */
  hideSelect?: boolean;
  /** Who posts this community this month (a mailbox), or nobody. */
  assignee: string | null;
  users: AppUser[];
  peopleOptions: { value: string; label: string; hint: string }[];
  onAssign: (group: AddressBookingGroup, email: string | null) => void;
  /** The signed-in mailbox, for "Przypisz do mnie". */
  userEmail?: string;
  /** A priority queue row: grab the head and drop it on another queue row. */
  reorderable: boolean;
  reorderBusy: boolean;
  reorderDragging: boolean;
  reorderOver: boolean;
  reorderActions: ReorderActions;
  onReorderDrop: (key: string) => void;
}) {
  const t = translations[language];
  /** This row's view of the shared actions — what the body below works with. */
  const notes = useMemo<NoteActions>(
    () => ({
      busy: noteBusy,
      togglePriority: () => noteActions.togglePriority(group),
      savePriorityNote: (text, mentions) => noteActions.savePriorityNote(group, text, mentions),
      clearPriorityNote: () => noteActions.clearPriorityNote(group),
      addUwaga: (text, mentions) => noteActions.addUwaga(group, text, mentions),
      updateUwaga: (id, text, mentions) => noteActions.updateUwaga(group, id, text, mentions),
      setUwagaResolved: (id, resolved) => noteActions.setUwagaResolved(group, id, resolved),
      deleteUwaga: (id) => noteActions.deleteUwaga(group, id),
      markExcluded: () => noteActions.markExcluded(group),
      unmarkExcluded: () => noteActions.unmarkExcluded(group),
    }),
    [noteActions, group, noteBusy],
  );
  const reorder = reorderable
    ? {
        busy: reorderBusy,
        dragging: reorderDragging,
        over: reorderOver,
        onStart: () => reorderActions.onStart(group.key),
        onOver: () => reorderActions.onOver(group.key),
        onDrop: () => onReorderDrop(group.key),
        onEnd: reorderActions.onEnd,
      }
    : undefined;
  // Draggable only while the head is held: the row's pickers, notes and
  // buttons must keep their own clicks and text selection.
  const [dragArmed, setDragArmed] = useState(false);
  const assigneeUser = assignee ? users.find((u) => sameMailbox(u.email, assignee)) : undefined;
  // The tip on the name cut short with an ellipsis: the full name and mailbox.
  const whoTip = assignee
    ? assigneeUser
      ? `${personLabel(assigneeUser)} (${assignee})`
      : assignee
    : t.ksAssignHint;
  // Which editor is open on this row. Local on purpose: it is a draft, and the
  // row below the one being typed in must not care.
  const [editingPrioNote, setEditingPrioNote] = useState(false);
  const [composing, setComposing] = useState(false);
  const [editingUwagaId, setEditingUwagaId] = useState<number | null>(null);
  const excluded = group.nieksiegowalne;
  const openUwagi = group.uwagi.filter((u) => !u.resolvedAt);
  const resolvedUwagi = group.uwagi.filter((u) => u.resolvedAt);
  const canNote = !group.unassigned;
  // The priority's note box only when there is something to read or write: a
  // note, or the editor open. A bare flag already says "priority" in its badge —
  // an empty box adds nothing, expanded row or not.
  const showPrioNote =
    group.priority !== null && (group.priority.notatka.trim() !== '' || editingPrioNote);
  const showExtras = canNote && (showPrioNote || openUwagi.length > 0 || composing);
  // Who marked it and when — the chip's hint.
  const excludedMeta = excluded
    ? excluded.createdBy
      ? t.ksExclMeta.replace('{date}', formatDateTime(excluded.createdAt)).replace('{who}', excluded.createdBy)
      : t.ksExclMetaNoWho.replace('{date}', formatDateTime(excluded.createdAt))
    : '';
  const bookings = group.rows.filter((r) => r.isBooking);
  const pendingIds = bookings.filter((r) => !r.bookedInDom).map((r) => r.entry.id);
  // "Cofnij wszystko" unticks real conversions only: a manual mark is taken back
  // on its own row, where undoing it removes it.
  const bookedIds = bookings.filter((r) => r.bookedInDom && !r.manual).map((r) => r.entry.id);
  const pct = group.generated === 0 ? 0 : Math.round((group.booked / group.generated) * 100);
  const busy = group.rows.some((r) => saving.has(r.entry.id));
  // The month's conversions under the folder's file they were made from — the
  // conversions linked to it, and a failed one of the same content — and the
  // rest on their own.
  const rowsOfPlik = useMemo(() => {
    const plikOfRow = new Map<number, number>();
    for (const s of group.statements) for (const r of s.conversions) plikOfRow.set(r.entry.id, s.plik.id);
    const plikOfHash = new Map(group.statements.map((s) => [s.plik.fileHash, s.plik.id]));
    const byPlik = new Map<number, BookingRow[]>();
    const other: BookingRow[] = [];
    for (const r of group.rows) {
      const plikId =
        plikOfRow.get(r.entry.id) ?? (r.entry.inputHash ? plikOfHash.get(r.entry.inputHash) : undefined);
      if (plikId == null) {
        other.push(r);
        continue;
      }
      const bucket = byPlik.get(plikId);
      if (bucket) bucket.push(r);
      else byPlik.set(plikId, [r]);
    }
    return { byPlik, other };
  }, [group]);
  const fileRow = (row: BookingRow) => (
    <FileRow
      key={row.entry.id}
      row={row}
      pdf={group.pdfByConversionId.get(row.entry.id) ?? null}
      period={group.periodByConversionId.get(row.entry.id) ?? null}
      partial={group.partialConversionIds.has(row.entry.id)}
      // Under its pinned file the chip is on the file's own card.
      overlap={
        rowsOfPlik.other.includes(row) ? overlapChip(group, t, (side) => side.conversionIds.includes(row.entry.id)) : null
      }
      onOpenPlik={plikActions.open}
      language={language}
      saving={saving.has(row.entry.id)}
      formatDateTime={formatDateTime}
      account={conversionAccount(row, kontoTypy)}
      onSetBooked={onSetBooked}
      onOpenFile={onOpenFile}
      onShowInHistory={onShowInHistory}
      onUndoManual={(r) => void plikActions.undoManual(r)}
      onDiscard={(r, discarded) => void plikActions.discard(r, discarded)}
    />
  );

  // The bank is the chip beside the name — not repeated here.
  const subtitle = [
    group.lastAt
      ? `${t.ksLastActivity} ${formatDateTime(group.lastAt)}`
      : group.lastBookingEverAt
        ? `${t.ksLastBooking} ${new Date(group.lastBookingEverAt).toLocaleDateString(locale, {
            month: 'long',
            year: 'numeric',
          })}`
        : t.ksLastBookingNever,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <article
      className={`ksieg-row ksieg-row--${group.state} ${open ? 'is-open' : ''}${
        group.priorityRank !== null ? ' ksieg-row--priority' : ''
      }${excluded ? ' ksieg-row--excluded' : ''}${reorder ? ' is-reorderable' : ''}${reorder?.dragging ? ' is-dragging' : ''}${reorder?.over ? ' is-drop-target' : ''}`}
      draggable={reorder !== undefined && dragArmed && !reorder.busy}
      onDragStart={
        reorder
          ? (e) => {
              e.dataTransfer.effectAllowed = 'move';
              // Some engines refuse a drag that carries no payload.
              e.dataTransfer.setData('text/plain', group.key);
              reorder.onStart();
            }
          : undefined
      }
      onDragOver={
        reorder
          ? (e) => {
              e.preventDefault();
              reorder.onOver();
            }
          : undefined
      }
      onDrop={
        reorder
          ? (e) => {
              e.preventDefault();
              reorder.onDrop();
            }
          : undefined
      }
      onDragEnd={
        reorder
          ? () => {
              setDragArmed(false);
              reorder.onEnd();
            }
          : undefined
      }
    >
      {/* The tick for batch actions (convert, assign) sits left of the head —
          outside it, as the head is a button and cannot hold a control of its
          own. The whole head opens the row; there is no chevron to aim at. */}
      <div className={`ksieg-row__headwrap${canNote && !hideSelect ? '' : ' is-plain'}`}>
      {canNote && !hideSelect && (
        <span className="ksieg-row__select">
          <label
            className={`ks-check${selected ? ' is-on' : ''}`}
            data-tip={t.ksSelectForConvert}
            // Shift+click selects a range; without this it also selects text.
            onMouseDown={(e) => {
              if (e.shiftKey) e.preventDefault();
            }}
          >
            <input
              type="checkbox"
              className="ks-check__input"
              checked={selected}
              // React fires a checkbox's change on its click, so the click's Shift is here.
              onChange={(e) => onToggleSelected(group.key, (e.nativeEvent as MouseEvent).shiftKey === true)}
              aria-label={`${t.ksSelectForConvert}: ${group.nazwa}`}
            />
            <span className="ks-check__box" aria-hidden="true">
              <Icon name="check" size={12} strokeWidth={3} />
            </span>
        </label>
        </span>
      )}
      <button
        type="button"
        className="ksieg-row__head"
        onClick={() => onToggle(group.key)}
        onMouseDown={reorder ? () => setDragArmed(true) : undefined}
        onMouseUp={reorder ? () => setDragArmed(false) : undefined}
        aria-expanded={open}
        data-tip={reorder ? `${open ? t.ksCollapseRow : t.ksExpandRow} · ${t.ksPrioDragHint}` : open ? t.ksCollapseRow : t.ksExpandRow}
      >
        <span className="ksieg-row__glyph">
          <Icon name={excluded ? 'ban' : STATE_ICON[group.state]} size={17} className="ksieg-row__glyph-state" />
          {/* A queue row shows it can be grabbed when the pointer is on it. */}
          {reorder && <Icon name="grip" size={17} className="ksieg-row__glyph-grip" />}
        </span>
        <span className="ksieg-row__id">
          <span className="ksieg-row__name">
            <span className="ksieg-row__name-text">
              {group.unassigned ? t.ksUnassigned : group.nazwa}
            </span>
            {/* The bank right beside the name — the catch-all bucket is no community and has none. */}
            {!group.unassigned && (
              <span
                className={`ksieg-bank-badge ksieg-bank-badge--${group.bank.kind}`}
                data-tip={bankTip(group.bank, t)}
              >
                <Icon name="landmark" size={11} />
                <span className="ksieg-bank-badge__text">
                  {group.bank.kind === 'none' ? t.ksBankNone : group.bank.names.join(' · ')}
                </span>
              </span>
            )}
            {group.partial && (
              <span
                className="ksieg-partial-badge"
                data-tip={partialBadgeTip(group, t)}
              >
                {t.ksPartialBadge}
                {partialRange(group, group.partialConversionIds) && (
                  <span className="ksieg-partial-badge__range">{partialRange(group, group.partialConversionIds)}</span>
                )}
              </span>
            )}
            {group.overlaps.length > 0 && (
              <span className="ksieg-partial-badge ksieg-partial-badge--overlap" data-tip={overlapBadgeTip(group, t)}>
                <Icon name="alert-triangle" size={11} />
                {t.ksOverlapBadge}
                <span className="ksieg-partial-badge__range">{firstAndMore(group.overlaps)}</span>
              </span>
            )}
            {/* Days missing only by the operations' dates — no statement file to tell: neutral, not "Niepełny miesiąc". */}
            {group.unconfirmed && (
              <span className="ksieg-partial-badge ksieg-partial-badge--unconfirmed" data-tip={unconfirmedBadgeTip(group, t)}>
                {t.ksUnconfirmedBadge}
                {partialRange(group, group.unconfirmedConversionIds) && (
                  <span className="ksieg-partial-badge__range">{partialRange(group, group.unconfirmedConversionIds)}</span>
                )}
              </span>
            )}
            {/* "Brak pliku" means no booking file yet — but a statement found in
                the folder is that file's way in, so say what is next instead. */}
            {/* The mark wins over the files, as in the tiles: the row says it
                has nothing to post, and the hint says who said so and when. */}
            {excluded ? (
              <span
                className="ksieg-excl-badge"
                data-tip={`${t.ksExclBadgeHint}\n${excludedMeta}`}
              >
                <Icon name="ban" size={11} />
                {t.ksExclBadge}
              </span>
            ) : group.state === 'missing' && group.statements.length > 0 ? (
              <span className="status-badge ksieg-state ksieg-state--ready">{t.ksStateReady}</span>
            ) : (
              <span className={`status-badge ksieg-state ksieg-state--${group.state}`}>
                {stateLabel(group.state, t)}
              </span>
            )}
            {group.priorityRank !== null && (
              <span
                className="ksieg-prio-badge"
                data-tip={t.ksPrioBadgeHint.replace('{n}', String(group.priorityRank))}
              >
                <Icon name="flag" size={11} />
                {t.ksPrioBadge.replace('{n}', String(group.priorityRank))}
              </span>
            )}
            {/* Only what needs attention: the folder's files themselves are in
                the count dot and the "Do konwersji" label. */}
            {group.noPdf > 0 && (
              <span
                className="ksieg-files-badge is-missing-pdf"
                data-tip={t.ksFilesBadgeHint
                  .replace('{n}', String(group.statements.length))
                  .replace('{pdf}', String(group.statements.length - group.noPdf))
                  .replace('{ready}', String(group.ready))}
              >
                {t.ksFileNoPdf}
              </span>
            )}
            {group.openUwagi > 0 && (
              <span className="ksieg-uwaga-badge" data-tip={t.ksUwagaTitle}>
                <Icon name="message-square" size={11} />
                {group.openUwagi > 1 ? `${t.ksUwagaBadge} ${group.openUwagi}` : t.ksUwagaBadge}
              </span>
            )}
          </span>
          <span className="ksieg-row__sub">{subtitle}</span>
        </span>
      </button>
      </div>

      {/* The one action this view exists for — same place in every row. */}
      <div className="ksieg-row__cta">
        {canNote && (
          <span className="ksieg-row__tools">
            {/* Who posts it this month: the person IS the control, as on a task card. */}
            <span className="ksieg-who" data-tip={whoTip}>
              <span
                className={`zad-avatar${assignee ? '' : ' zad-avatar--none'}`}
                style={
                  assignee
                    ? { ['--avatar' as string]: personColor(assigneeUser ?? { email: assignee }) }
                    : undefined
                }
                aria-hidden="true"
              />
              <SearchableSelect
                className="zad-who-select ksieg-who__select"
                size="sm"
                overlay
                menuMinWidth={240}
                value={assignee ?? ''}
                options={[
                  ...(userEmail && !sameMailbox(assignee, userEmail)
                    ? [{ value: ASSIGN_TO_ME, label: t.ksAssignToMe, hint: '' }]
                    : []),
                  { value: '', label: t.ksAssignNobody, hint: '' },
                  ...peopleOptions,
                  ...(assignee && !assigneeUser ? [{ value: assignee, label: assignee, hint: '' }] : []),
                ]}
                onChange={(email) => onAssign(group, email === ASSIGN_TO_ME ? userEmail ?? null : email || null)}
                placeholder={t.ksAssignNobody}
                searchPlaceholder={t.zadSearchPerson}
                emptyText={t.zadNoPersonFound}
                ariaLabel={`${t.ksAssignLabel}: ${group.nazwa}`}
                title={whoTip}
              />
            </span>
            <button
              type="button"
              className={`ksieg-tool ksieg-tool--flag${group.priority ? ' is-on' : ''}`}
              disabled={notes.busy}
              onClick={() => {
                // A fresh flag opens its note at once: the reason is best written now.
                const flagging = group.priority === null;
                void notes.togglePriority().then(() => setEditingPrioNote(flagging));
              }}
              data-tip={group.priority ? t.ksPrioUnflag : t.ksPrioFlag}
              aria-label={group.priority ? t.ksPrioUnflag : t.ksPrioFlag}
              aria-pressed={group.priority !== null}
            >
              <Icon name="flag" size={16} />
            </button>
            <button
              type="button"
              className={`ksieg-tool ksieg-tool--note${openUwagi.length > 0 ? ' is-on' : ''}`}
              disabled={notes.busy}
              onClick={() => setComposing(true)}
              data-tip={
                openUwagi.length > 0
                  ? t.ksUwagaButtonOpen.replace('{n}', String(openUwagi.length))
                  : t.ksUwagaButton
              }
              aria-label={t.ksUwagaButton}
            >
              <Icon name="message-square" size={16} />
            </button>
            {onDropStatement && (
              <button
                type="button"
                className="ksieg-tool"
                onClick={() => onDropStatement(group)}
                data-tip={t.ksDropStatementTip}
                aria-label={`${t.ksDropStatementTip}: ${group.nazwa}`}
              >
                <Icon name="upload" size={16} />
              </button>
            )}
          </span>
        )}
        {/* One small square in the slot, a monogram for the step it stands for,
            in the order the work is done: K = convert what the scan pinned (how many: the dot beside it) —
            its file then goes to DOM in the same sitting as the rest — Z = post
            in DOM, ✓ = done (a click takes the mark off; hovering shows the undo
            glyph first). A row never shows K beside ✓: that row is not done.
            With nothing at all — no file, no statement — the slot offers to mark
            the month "nieksięgowalna"; a marked row shows that mark here, whatever
            its files (the mark wins), and a click takes it off. */}
        <span className="ksieg-row__count">
          <Metrics
            items={[
              { value: group.generated, label: t.ksMetricFiles },
              { value: group.booked, label: t.ksMetricDom, tone: 'ok' },
              { value: group.todo, label: t.ksMetricWaiting, tone: 'wait' },
              ...(group.ready > 0 ? [{ value: group.ready, label: t.ksMetricReady, tone: 'wait' as const }] : []),
              ...(group.errors > 0 ? [{ value: group.errors, label: t.ksMetricErrors, tone: 'err' as const }] : []),
            ]}
            progress={group.generated === 0 ? null : pct}
            progressLabel={t.ksProgressLabel}
          />
        </span>
        {excluded ? (
          <button
            type="button"
            className="ksieg-act ksieg-act--excl"
            disabled={notes.busy}
            onClick={() => void notes.unmarkExcluded()}
            data-tip={`${t.ksExclBadge} — ${t.ksActUndoHint}`}
            aria-label={`${t.ksExclUnmark}: ${group.nazwa}`}
          >
            <Icon name="ban" size={16} className="ksieg-act__done" />
            <Icon name="undo" size={15} className="ksieg-act__undo" />
          </button>
        ) : group.ready > 0 ? (
          <button
            type="button"
            className="ksieg-act ksieg-act--convert"
            onClick={() => onConvert(group)}
            data-tip={`${t.ksConvertReady.replace('{n}', String(group.ready))} — ${t.ksConvertReadyHint}`}
            aria-label={t.ksConvertReady.replace('{n}', String(group.ready))}
          >
            <span className="ksieg-act__mono" aria-hidden="true">{t.ksActMonoConvert}</span>
          </button>
        ) : pendingIds.length > 0 ? (
          <button
            type="button"
            className="ksieg-act ksieg-act--book"
            disabled={busy}
            onClick={() => void onSetBooked(pendingIds, true, true)}
            data-tip={t.ksBookInDom}
            aria-label={`${t.ksBookInDom}: ${group.nazwa}`}
          >
            <span className="ksieg-act__mono" aria-hidden="true">{t.ksActMonoBook}</span>
          </button>
        ) : group.generated > 0 ? (
          bookedIds.length > 0 ? (
            <button
              type="button"
              className="ksieg-act ksieg-act--done"
              disabled={busy}
              onClick={() => void onSetBooked(bookedIds, false, true)}
              data-tip={`${t.ksAllInDom} — ${t.ksActUndoHint}`}
              aria-label={`${t.ksAllInDom}. ${t.ksUnmarkAll}: ${group.nazwa}`}
            >
              <Icon name="check" size={16} className="ksieg-act__done" />
              <Icon name="undo" size={15} className="ksieg-act__undo" />
            </button>
          ) : (
            <span className="ksieg-act ksieg-act--done is-static" data-tip={t.ksAllInDom} aria-label={t.ksAllInDom}>
              <Icon name="check" size={16} />
            </span>
          )
        ) : canNote ? (
          <button
            type="button"
            className="ksieg-act ksieg-act--excl-mark"
            disabled={notes.busy}
            onClick={() => void notes.markExcluded()}
            data-tip={`${t.ksNoFileYet}. ${t.ksExclMark}`}
            aria-label={`${t.ksExclMark}: ${group.nazwa}`}
          >
            <Icon name="ban" size={16} />
          </button>
        ) : (
          <span className="ksieg-act ksieg-act--none" data-tip={t.ksNoFileYet} aria-label={t.ksNoFileYet}>
            –
          </span>
        )}
      </div>

      {showExtras && (
        <div className="ksieg-row__extras">
          {/* The reason this community is in the queue, written for whoever does
              the posting — in its own field so it is read without a click. */}
          {group.priority && showPrioNote && (
            <div className={`ksieg-prionote${editingPrioNote ? ' is-editing' : ''}`}>
              <span className="ksieg-prionote__label">
                <Icon name="flag" size={13} />
                {t.ksPrioNoteLabel}
              </span>
              {editingPrioNote ? (
                <NoteEditor
                  initial={group.priority.notatka}
                  initialMentions={group.priority.mentions}
                  users={users}
                  userEmail={userEmail}
                  placeholder={t.ksPrioNotePlaceholder}
                  saveLabel={t.save}
                  cancelLabel={t.cancel}
                  noMatchLabel={t.zadNoPersonFound}
                  busy={notes.busy}
                  allowEmpty
                  onSave={async (text, mentions) => {
                    if (await notes.savePriorityNote(text, mentions)) setEditingPrioNote(false);
                  }}
                  onCancel={() => setEditingPrioNote(false)}
                />
              ) : (
                <>
                  <p className={`ksieg-prionote__text${group.priority.notatka ? '' : ' is-empty'}`}>
                    {group.priority.notatka ? (
                      <MentionText
                        text={group.priority.notatka}
                        labels={mentionLabels(group.priority.mentions, users, userEmail)}
                      />
                    ) : (
                      t.ksPrioNoteEmpty
                    )}
                  </p>
                  {/* The same two controls a posting note has. */}
                  <div className="ksieg-uwaga__actions">
                    <button
                      type="button"
                      className="button button-small button-ghost"
                      disabled={notes.busy}
                      onClick={() => setEditingPrioNote(true)}
                      data-tip={group.priority.notatka ? t.edit : t.ksPrioNoteAdd}
                      aria-label={group.priority.notatka ? t.edit : t.ksPrioNoteAdd}
                    >
                      <Icon name="edit" size={13} />
                    </button>
                    {group.priority.notatka && (
                      <button
                        type="button"
                        className="button button-small button-danger"
                        disabled={notes.busy}
                        onClick={() => void notes.clearPriorityNote()}
                        data-tip={t.delete}
                        aria-label={t.delete}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Remarks about posting this community. Independent of the queue. */}
          {openUwagi.map((uwaga) => (
            <div
              key={uwaga.id}
              className={`ksieg-uwaga${editingUwagaId === uwaga.id ? ' is-editing' : ''}`}
            >
              <span className="ksieg-uwaga__icon">
                <Icon name="message-square" size={15} />
              </span>
              {editingUwagaId === uwaga.id ? (
                <NoteEditor
                  initial={uwaga.tresc}
                  initialMentions={uwaga.mentions}
                  users={users}
                  userEmail={userEmail}
                  placeholder={t.ksUwagaPlaceholder}
                  saveLabel={t.save}
                  cancelLabel={t.cancel}
                  noMatchLabel={t.zadNoPersonFound}
                  busy={notes.busy}
                  onSave={async (text, mentions) => {
                    if (await notes.updateUwaga(uwaga.id, text, mentions)) setEditingUwagaId(null);
                  }}
                  onCancel={() => setEditingUwagaId(null)}
                />
              ) : (
                <>
                  <div className="ksieg-uwaga__main">
                    <p className="ksieg-uwaga__text">
                      <MentionText text={uwaga.tresc} labels={mentionLabels(uwaga.mentions, users, userEmail)} />
                    </p>
                    <span className="ksieg-uwaga__meta">{uwagaMeta(uwaga, language, formatDateTime)}</span>
                    {group.state === 'done' && (
                      <span className="ksieg-uwaga__hint">{t.ksUwagaResolveHint}</span>
                    )}
                  </div>
                  <div className="ksieg-uwaga__actions">
                    <button
                      type="button"
                      className="button button-small button-success"
                      disabled={notes.busy}
                      data-tip={t.ksUwagaResolveTip}
                      onClick={() => void notes.setUwagaResolved(uwaga.id, true)}
                    >
                      <Icon name="check-circle" size={13} /> {t.ksUwagaResolve}
                    </button>
                    <button
                      type="button"
                      className="button button-small button-ghost"
                      disabled={notes.busy}
                      onClick={() => setEditingUwagaId(uwaga.id)}
                      data-tip={t.edit}
                      aria-label={t.edit}
                    >
                      <Icon name="edit" size={13} />
                    </button>
                    <button
                      type="button"
                      className="button button-small button-danger"
                      disabled={notes.busy}
                      onClick={() => void notes.deleteUwaga(uwaga.id)}
                      data-tip={t.delete}
                      aria-label={t.delete}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}

          {composing && (
            <div className="ksieg-uwaga ksieg-uwaga--new is-editing">
              <span className="ksieg-uwaga__icon">
                <Icon name="message-square" size={15} />
              </span>
              <NoteEditor
                users={users}
                userEmail={userEmail}
                placeholder={t.ksUwagaPlaceholder}
                saveLabel={t.ksUwagaAddSave}
                cancelLabel={t.cancel}
                noMatchLabel={t.zadNoPersonFound}
                busy={notes.busy}
                onSave={async (text, mentions) => {
                  if (await notes.addUwaga(text, mentions)) setComposing(false);
                }}
                onCancel={() => setComposing(false)}
              />
            </div>
          )}
        </div>
      )}

      {open && (
        <div className="ksieg-row__body">
          {group.unassigned && <p className="ksieg-row__note">{t.ksUnassignedHint}</p>}
          {resolvedUwagi.length > 0 && (
            <details className="ksieg-resolved">
              <summary>{t.ksUwagaResolvedHeading.replace('{n}', String(resolvedUwagi.length))}</summary>
              {resolvedUwagi.map((uwaga) => (
                <div key={uwaga.id} className="ksieg-resolved__item">
                  <div className="ksieg-resolved__main">
                    <p>{uwaga.tresc}</p>
                    <span>
                      {uwagaMeta(uwaga, language, formatDateTime)} · {uwagaResolvedMeta(uwaga, language, formatDateTime)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="button button-small button-ghost"
                    disabled={notes.busy}
                    onClick={() => void notes.setUwagaResolved(uwaga.id, false)}
                  >
                    <Icon name="refresh" size={13} /> {t.ksUwagaReopen}
                  </button>
                </div>
              ))}
            </details>
          )}
          <PlikiSection
            group={group}
            language={language}
            locale={locale}
            formatDateTime={formatDateTime}
            kontoTypy={kontoTypy}
            actions={plikActions}
            onConvertOne={(status) => onConvertOne(group, status)}
            renderConversions={(status) => {
              const own = rowsOfPlik.byPlik.get(status.plik.id) ?? [];
              return own.length > 0 ? <div className="ksieg-files ksieg-files--nested">{own.map(fileRow)}</div> : null;
            }}
          />
          {group.rows.length === 0 ? (
            <div className="ksieg-files-empty">
              <Icon name="calendar" size={16} /> {t.ksNothingThisMonth}
            </div>
          ) : (
            rowsOfPlik.other.length > 0 && (
              <>
                {/* Under the folder's files: what was converted from anything else. */}
                {group.statements.length > 0 && (
                  <div className="ksieg-pliki__head" data-tip={t.ksOtherConversionsHint}>
                    <Icon name="file-text" size={14} /> {t.ksOtherConversions}
                  </div>
                )}
                <div className="ksieg-files">
                  <div className="ksieg-files__head">
                    <span>{t.ksColWhen}</span>
                    <span>{t.ksColFiles}</span>
                    <span>{t.ksColActions}</span>
                    <span>{t.ksColDom}</span>
                  </div>
                  {rowsOfPlik.other.map(fileRow)}
                </div>
              </>
            )
          )}
        </div>
      )}
    </article>
  );
});

/* ---------------------- Files pinned by the folder scan --------------------- */

/** "01.12 – 15.12": the days a booking covers, without the year — the Pulpit already shows one month. */
function formatDaysShort(days: StatementDays): string {
  const short = (iso: string) => {
    const [, m, d] = iso.slice(0, 10).split('-');
    return `${d}.${m}`;
  };
  return days.from === days.to ? short(days.from) : `${short(days.from)} – ${short(days.to)}`;
}

/** Why the days of a statement are what they are, when it is not the file's own word — one line of a tooltip. */
function coverageNoteText(coverage: StatementCoverage, t: Trans): string | null {
  const { note } = coverage;
  if (!note) return null;
  if (note.kind === 'chain-broken') {
    // The previous statement ends after this one starts: the balances differ
    // because the two overlap, not because operations are missing.
    return (note.previousTo >= coverage.from ? t.ksPartialChainOverlap : t.ksPartialChainBroken)
      .replace('{opening}', formatGr(note.opening))
      .replace('{closing}', formatGr(note.previousClosing))
      .replace('{date}', formatPeriod(note.previousTo, note.previousTo));
  }
  if (note.kind === 'end-from-transactions') return t.ksPartialEndFromTransactions;
  return t.ksPartialFromTransactions;
}

const uniqueTexts = (texts: (string | null)[]) => texts.filter((x, i, all): x is string => !!x && all.indexOf(x) === i);

function coveragesOf(group: AddressBookingGroup, ids: Set<number>): StatementCoverage[] {
  return [...ids].map((id) => group.periodByConversionId.get(id)).filter((p): p is StatementCoverage => !!p);
}

/** The "Niepełny miesiąc" badge's hint: the days posted, then why, once per reason. */
function partialBadgeTip(group: AddressBookingGroup, t: Trans): string {
  const coverages = coveragesOf(group, group.partialConversionIds);
  const periods = uniqueTexts(coverages.map((p) => formatPeriod(p.from, p.to))).join(', ');
  return [t.ksPartialBadgeHint.replace('{periods}', periods), ...uniqueTexts(coverages.map((p) => coverageNoteText(p, t)))].join(
    '\n',
  );
}

/** The "Okres niepotwierdzony" badge's hint: the operations' days, and why nobody can tell more. */
function unconfirmedBadgeTip(group: AddressBookingGroup, t: Trans): string {
  const coverages = coveragesOf(group, group.unconfirmedConversionIds);
  const periods = uniqueTexts(coverages.map((p) => formatPeriod(p.from, p.to))).join(', ');
  return [t.ksUnconfirmedBadgeHint.replace('{periods}', periods), ...uniqueTexts(coverages.map((p) => coverageNoteText(p, t)))].join(
    '\n',
  );
}

/**
 * What a month badge says beside its name: the days of the files `ids`, or —
 * when several accounts differ — the first and how many more.
 */
function partialRange(group: AddressBookingGroup, ids: Set<number>): string {
  return firstAndMore(coveragesOf(group, ids));
}

/** "02.11 – 03.11 +2": the earliest range, and how many other ones there are. */
function firstAndMore(ranges: StatementDays[]): string {
  const texts = uniqueTexts([...ranges].sort((a, b) => a.from.localeCompare(b.from)).map(formatDaysShort));
  if (texts.length === 0) return '';
  return texts.length === 1 ? texts[0] : `${texts[0]} +${texts.length - 1}`;
}

/** Overlaps named in a badge's hint before it says "and N more". */
const OVERLAPS_IN_TIP = 4;

/** The "Nakładające się wyciągi" badge's hint: which two files of which account share which days, then what to do. */
function overlapBadgeTip(group: AddressBookingGroup, t: Trans): string {
  const lines = group.overlaps.slice(0, OVERLAPS_IN_TIP).map((o) =>
    t.ksOverlapLine
      .replace('{account}', () => overlapAccount(o))
      .replace('{first}', () => overlapSideText(o.first))
      .replace('{second}', () => overlapSideText(o.second))
      .replace('{days}', formatPeriod(o.from, o.to)),
  );
  const more = group.overlaps.length - lines.length;
  return [...lines, more > 0 ? t.ksOverlapMore.replace('{n}', String(more)) : null, t.ksOverlapAdvice].filter(Boolean).join('\n');
}

/** "Nakłada się 15.11 – 18.11" on the file that is one side of an overlap, naming the other side; null when it is none. */
function overlapChip(group: AddressBookingGroup, t: Trans, isSide: (side: OverlapSide) => boolean): React.ReactNode {
  const own = group.overlaps.flatMap((o) => {
    if (isSide(o.first)) return [{ days: o, other: o.second }];
    return isSide(o.second) ? [{ days: o, other: o.first }] : [];
  });
  if (own.length === 0) return null;
  const tip = own.map(({ days, other }) =>
    t.ksOverlapChipHint
      .replace('{file}', () => other.fileName)
      .replace('{period}', formatPeriod(other.from, other.to))
      .replace('{days}', formatPeriod(days.from, days.to)),
  );
  return (
    <span className="ksieg-plik-chip ksieg-plik-chip--warn" data-tip={[...tip, t.ksOverlapAdvice].join('\n')}>
      {t.ksOverlapChip.replace('{days}', firstAndMore(own.map((o) => o.days)))}
    </span>
  );
}

/**
 * Where a conversion stands, the same words for a pinned statement and for an
 * accounting file: "W DOM na …" once posted, otherwise "Skonwertowany …" and
 * "Na konto …".
 */
function conversionChips(
  t: Trans,
  formatDateTime: (iso: string) => string,
  row: BookingRow,
  account: ConversionAccount | null,
  /** Off under "Pliki z folderu": the file's own line sums its conversions up, each row below has its date. */
  withDate: boolean,
): React.ReactNode {
  const label = account ? conversionAccountLabel(account) : null;
  const converted = (
    <span key="converted" className="ksieg-plik-chip ksieg-plik-chip--ok">
      {t.ksFileConverted.replace('{date}', formatDateTime(row.entry.convertedAt))}
    </span>
  );
  if (row.bookedInDom) {
    return (
      <>
        {withDate && converted}
        <span
          key="dom"
          className="ksieg-plik-chip ksieg-plik-chip--dom"
          data-tip={
            row.entry.bookedInDomAt
              ? t.ksFileInDomOnHint
                  .replace('{date}', formatDateTime(row.entry.bookedInDomAt))
                  .replace('{account}', label ?? '—')
              : undefined
          }
        >
          {label ? t.ksFileInDomOn.replace('{account}', label) : t.ksFileInDom}
        </span>
      </>
    );
  }
  return (
    <>
      {withDate && converted}
      {label && (
        <span key="account" className="ksieg-plik-chip ksieg-plik-chip--account" data-tip={t.ksAccountChipHint}>
          {t.ksAccountChip.replace('{account}', label)}
        </span>
      )}
    </>
  );
}

/** What a row can do with a pinned file; the view owns the IPC. */
interface PlikActions {
  open: (plik: KsiegowaniePlik) => void;
  unpin: (plik: KsiegowaniePlik) => Promise<void>;
  /** Posted without converting: a DOM-ticked record with no accounting file. */
  markBooked: (status: PlikStatus) => Promise<void>;
  /** Take such a mark back — the statement is waiting again. */
  undoManual: (row: BookingRow) => Promise<void>;
  /** "Odrzuć": a conversion that must not be posted stops counting; false restores it. */
  discard: (row: BookingRow, discarded: boolean) => Promise<void>;
}

/**
 * "Pliki z folderu" inside an open row: each pinned statement with its period,
 * where it stands (waiting / converted / in DOM) and its PDF; then the
 * unreadable ones, then PDFs that match no statement.
 */
const PlikiSection: React.FC<{
  group: AddressBookingGroup;
  language: Language;
  locale: string;
  formatDateTime: (iso: string) => string;
  kontoTypy: KontoTyp[];
  actions: PlikActions;
  onConvertOne: (status: PlikStatus) => void;
  /** The statement's conversions, shown under it. */
  renderConversions: (status: PlikStatus) => React.ReactNode;
}> = ({ group, language, locale, formatDateTime, kontoTypy, actions, onConvertOne, renderConversions }) => {
  const t = translations[language];
  // PDFs already shown beside a statement or an accounting file are not "alone".
  const pairedPdfIds = new Set([
    ...group.statements.map((s) => s.pdf?.id).filter((id): id is number => id != null),
    ...[...group.pdfByConversionId.values()].map((p) => p.id),
  ]);
  const lonePdfs = group.pdfs.filter((p) => !pairedPdfIds.has(p.id));
  if (group.statements.length === 0 && group.fileErrors.length === 0 && lonePdfs.length === 0) return null;

  const fileButton = (plik: KsiegowaniePlik, icon: React.ComponentProps<typeof Icon>['name'], extraClass = '') => (
    <button
      type="button"
      className={`ksieg-node ${extraClass}`}
      data-tip={`${t.ksFileOpen}: ${plik.relPath}`}
      onClick={() => actions.open(plik)}
    >
      <Icon name={icon} size={icon === 'file-pdf' ? 16 : 13} />
      <span className="ksieg-node__label">{plik.fileName}</span>
    </button>
  );

  // Said in words: an unlabelled × read as "close", not "unpin from the community".
  const unpin = (plik: KsiegowaniePlik) => (
    <button
      type="button"
      className="button button-small button-secondary"
      onClick={() => void actions.unpin(plik)}
      data-tip={t.ksFileUnpinHint}
    >
      <Icon name="x" size={13} /> {t.ksFileUnpin}
    </button>
  );

  // One chip per account the statement was converted to: in DOM on it, or
  // converted to it and waiting — so a statement converted again to another
  // account says both where it was posted and what is still to post.
  const statusChips = (s: PlikStatus) => {
    if (!s.conversion) return <span className="ksieg-plik-chip ksieg-plik-chip--wait">{t.ksFileWaiting}</span>;
    if (s.conversion.manual) {
      return (
        <span className="ksieg-plik-chip ksieg-plik-chip--dom" data-tip={t.ksManualHint}>
          {t.ksFileInDomManual}
        </span>
      );
    }
    // How many times and over which days — not just the newest one, which read
    // as "converted only then". Every time is in the tooltip and in the rows below.
    const converted = s.conversions.filter((r) => !r.manual);
    const dayOf = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
    const first = converted[converted.length - 1];
    const last = converted[0];
    const range = first && last ? [dayOf(first.entry.convertedAt), dayOf(last.entry.convertedAt)] : [];
    return (
      <>
        {converted.length === 1 ? (
          <span className="ksieg-plik-chip ksieg-plik-chip--ok">
            {t.ksFileConverted.replace('{date}', formatDateTime(last.entry.convertedAt))}
          </span>
        ) : (
          converted.length > 1 && (
            <span
              className="ksieg-plik-chip ksieg-plik-chip--ok"
              data-tip={[...converted]
                .reverse()
                .map((r) => formatDateTime(r.entry.convertedAt))
                .join(' · ')}
            >
              {t.ksFileConvertedTimes
                .replace('{n}', String(converted.length))
                .replace('{range}', range[0] === range[1] ? range[0] : `${range[0]} – ${range[1]}`)}
            </span>
          )
        )}
        {conversionsByAccount(s.conversions, kontoTypy).map(({ account, row }) => (
          <React.Fragment key={account ? conversionAccountLabel(account) : ''}>
            {conversionChips(t, formatDateTime, row, account, false)}
          </React.Fragment>
        ))}
      </>
    );
  };

  return (
    <div className="ksieg-pliki">
      <div className="ksieg-pliki__head">
        <Icon name="folder" size={14} /> {t.ksFilesHeading}
      </div>
      {group.statements.map((s) => (
        <div key={s.plik.id} className="ksieg-plik-group">
        <div className="ksieg-plik">
          <div className="ksieg-plik__main">
            {/* The statement and its PDF side by side, read left to right. */}
            <div className="ksieg-plik__files">
              {fileButton(s.plik, 'file-text')}
              <span className="ksieg-plik__plus" aria-hidden="true">+</span>
              {s.pdf ? (
                fileButton(s.pdf, 'file-pdf', 'ksieg-node--pdf')
              ) : (
                <span className="ksieg-plik-chip ksieg-plik-chip--warn">{t.ksFileNoPdf}</span>
              )}
            </div>
            {/* What the file is and where it stands, under its name. */}
            <div className="ksieg-plik__chips">
              {statusChips(s)}
              {overlapChip(group, t, (side) => side.plikIds.includes(s.plik.id))}
            </div>
            <span className="ksieg-plik__meta">
              {s.plik.accountTypeName && <span>{s.plik.accountTypeName}</span>}
              <span>{formatPeriod(s.plik.periodFrom, s.plik.periodTo)}</span>
              {s.plik.bankName && <span>{s.plik.bankName}</span>}
            </span>
          </div>
          <div className="ksieg-plik__actions">
            {!s.conversion && (
              // The single-file twin of the row's "Konwertuj pliki", the way a
              // file has its own "Zaksięguj w DOM".
              <button
                type="button"
                className="ksieg-convert ksieg-convert--sm"
                onClick={() => onConvertOne(s)}
                data-tip={t.ksFileConvertHint}
              >
                <Icon name="zap" size={13} />
                <span>{t.ksFileConvert}</span>
              </button>
            )}
            {/* The rare ones behind "⋯": posting without converting (the
                fallback), taking that back, unpinning. */}
            <OverflowMenu
              label={t.convMoreActions}
              items={[
                ...(!s.conversion
                  ? [
                      {
                        icon: 'check-circle' as const,
                        label: t.ksFileMarkBooked,
                        title: t.ksFileMarkBookedHint,
                        onClick: () => void actions.markBooked(s),
                      },
                    ]
                  : []),
                ...(s.conversion?.manual
                  ? [
                      {
                        icon: 'undo' as const,
                        label: t.ksManualUndo,
                        onClick: () => void actions.undoManual(s.conversion!),
                      },
                    ]
                  : []),
                {
                  icon: 'x' as const,
                  label: t.ksFileUnpin,
                  title: t.ksFileUnpinHint,
                  onClick: () => void actions.unpin(s.plik),
                  danger: true,
                },
              ]}
            />
          </div>
        </div>
        {renderConversions(s)}
        </div>
      ))}
      {group.fileErrors.map((plik) => (
        <div key={plik.id} className="ksieg-plik ksieg-plik--error">
          <div className="ksieg-plik__main">
            <div className="ksieg-plik__files">
              {fileButton(plik, 'alert-triangle')}
              <span className="ksieg-plik-chip ksieg-plik-chip--err">{t.ksFileUnreadable}</span>
            </div>
            <span className="ksieg-plik__meta">
              {plik.accountTypeName && <span>{plik.accountTypeName}</span>}
              <span className="ksieg-plik__error">{plik.errorMessage && ipcErrorMessage(plik.errorMessage, '')}</span>
            </span>
          </div>
          <div className="ksieg-plik__actions">{unpin(plik)}</div>
        </div>
      ))}
      {lonePdfs.map((plik) => (
        <div key={plik.id} className="ksieg-plik">
          <div className="ksieg-plik__main">
            <div className="ksieg-plik__files">
              {fileButton(plik, 'file-pdf', 'ksieg-node--pdf')}
              <span className="ksieg-plik-chip ksieg-plik-chip--warn" data-tip={t.ksFilePdfAloneHint}>
                {t.ksFilePdfAlone}
              </span>
            </div>
            <span className="ksieg-plik__meta">
              {plik.accountTypeName && <span>{plik.accountTypeName}</span>}
              <span>{formatPeriod(plik.periodFrom, plik.periodTo)}</span>
            </span>
          </div>
          <div className="ksieg-plik__actions">{unpin(plik)}</div>
        </div>
      ))}
    </div>
  );
};

/* ------------------------- One booking (one file) ------------------------- */

const FileRow: React.FC<{
  row: BookingRow;
  /** The statement's PDF found by the folder scan, when there is one. */
  pdf: KsiegowaniePlik | null;
  /** The days the statement covers, when known, and why they are what they are. */
  period: StatementCoverage | null;
  /** The month is posted in part and this file is one of the accounts that fall short. */
  partial: boolean;
  /** The "nakłada się" chip, when this file shares days with another statement of its account. */
  overlap: React.ReactNode;
  onOpenPlik: (plik: KsiegowaniePlik) => void;
  language: Language;
  saving: boolean;
  formatDateTime: (iso: string) => string;
  /** The account this conversion posted to, when its file name tells. */
  account: ConversionAccount | null;
  onSetBooked: (ids: number[], booked: boolean, announce: boolean) => Promise<void>;
  onOpenFile: (filePath: string) => void;
  onShowInHistory?: (query: string) => void;
  /** Take back a "posted without converting" mark. */
  onUndoManual: (row: BookingRow) => void;
  /** Discard (true) or restore (false). */
  onDiscard: (row: BookingRow, discarded: boolean) => void;
}> = ({
  row,
  pdf,
  period,
  partial,
  overlap,
  onOpenPlik,
  language,
  saving,
  formatDateTime,
  account,
  onSetBooked,
  onOpenFile,
  onShowInHistory,
  onUndoManual,
  onDiscard,
}) => {
  const t = translations[language];
  const { entry } = row;
  // A discarded duplicate still has its file — it is shown, just not counted.
  const hasFile = row.isBooking || row.discarded;
  const accountingPath = entry.outputPath ? resolveOutputFilePath(entry.outputPath, 'accounting') : '';
  const previewPath = entry.outputPath ? resolveOutputFilePath(entry.outputPath, 'preview') : '';

  const stamp = (): string | null => {
    if (!row.bookedInDom || !entry.bookedInDomAt) return null;
    const date = formatDateTime(entry.bookedInDomAt);
    return entry.bookedInDomBy
      ? t.ksBookedAtBy.replace('{date}', date).replace('{who}', entry.bookedInDomBy)
      : t.ksBookedAt.replace('{date}', date);
  };

  return (
    <div
      className={`ksieg-file ${hasFile ? '' : 'ksieg-file--failed'} ${row.bookedInDom ? 'is-booked' : ''}${
        row.discarded ? ' is-discarded' : ''
      }`}
    >
      <div className="ksieg-file__when">
        {formatDateTime(entry.convertedAt)}
        {/* The days this booking covers — right under when it was made, where the eye already is. */}
        {period && row.isBooking && (
          <span
            className={`ksieg-file__period${partial ? ' is-partial' : ''}`}
            data-tip={[
              t.ksFilePeriod.replace('{period}', formatPeriod(period.from, period.to)),
              partial ? t.ksFilePeriodPartialHint : null,
              coverageNoteText(period, t),
            ]
              .filter(Boolean)
              .join('\n')}
          >
            {formatDaysShort(period)}
          </span>
        )}
      </div>

      <div className="ksieg-file__files">
        <div className="ksieg-flow">
          <button
            type="button"
            className="ksieg-node"
            data-tip={entry.inputPath || entry.fileName}
            onClick={() => entry.inputPath && onOpenFile(entry.inputPath)}
            disabled={!entry.inputPath}
          >
            <Icon name="file-text" size={13} />
            <span className="ksieg-node__label">{entry.fileName}</span>
          </button>
          <Icon name="arrow-right" size={14} className="ksieg-flow__arrow" />
          {row.manual ? (
            // No accounting file: it was posted without one.
            <span className="ksieg-node ksieg-node--manual" data-tip={t.ksManualHint}>
              <Icon name="check-circle" size={13} />
              <span className="ksieg-node__label">{t.ksManualNode}</span>
            </span>
          ) : hasFile ? (
            <button
              type="button"
              className="ksieg-node ksieg-node--out"
              data-tip={accountingPath}
              onClick={() => onOpenFile(accountingPath)}
            >
              <Icon name="file-check" size={13} />
              <span className="ksieg-node__label">{baseName(accountingPath)}</span>
            </button>
          ) : (
            <span className="ksieg-node ksieg-node--missing">
              <Icon name="x-circle" size={13} />
              <span className="ksieg-node__label">{t.ksErrorRow}</span>
            </span>
          )}
          {hasFile && pdf && (
            <button
              type="button"
              className="ksieg-node ksieg-node--pdf"
              data-tip={`${t.ksFileOpen}: ${pdf.relPath}`}
              onClick={() => onOpenPlik(pdf)}
            >
              <Icon name="file-pdf" size={16} />
              <span className="ksieg-node__label">{pdf.fileName}</span>
            </button>
          )}
        </div>
        {/* The badges under the file tiles, so the tiles keep their line to themselves. */}
        {(row.discarded || (row.isBooking && !row.manual)) && (
          <div className="ksieg-file__chips">
            {/* The same facts the folder's file shows: when it was converted, and to which account. */}
            {row.isBooking && !row.manual && conversionChips(t, formatDateTime, row, account, true)}
            {overlap}
            {row.discarded && (
              <>
                <span className="ksieg-plik-chip ksieg-plik-chip--ok">
                  {t.ksFileConverted.replace('{date}', formatDateTime(entry.convertedAt))}
                </span>
                <span
                  className="ksieg-plik-chip ksieg-plik-chip--discarded"
                  data-tip={
                    entry.discardedAt
                      ? (entry.discardedBy ? t.ksDiscardedAtBy : t.ksDiscardedAt)
                          .replace('{date}', formatDateTime(entry.discardedAt))
                          .replace('{who}', entry.discardedBy ?? '')
                      : undefined
                  }
                >
                  {t.ksDiscarded}
                </span>
              </>
            )}
          </div>
        )}
        <div className="ksieg-file__meta">
          {entry.bankName && <span>{entry.bankName}</span>}
          {entry.converterName && <span>{entry.converterName}</span>}
          {stamp() && <span className="ksieg-file__stamp">{stamp()}</span>}
          {entry.status === 'error' && entry.errorMessage && (
            <span className="ksieg-file__error">{ipcErrorMessage(entry.errorMessage, '')}</span>
          )}
        </div>
      </div>

      <div className="ksieg-file__actions">
        {hasFile && !row.manual && (
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => onOpenFile(previewPath)}
          >
            <Icon name="eye" size={13} /> {t.openPreview}
          </button>
        )}
        {/* A manual mark is not a conversion, so the history has nothing on it. */}
        {onShowInHistory && !row.manual && (
          <button
            type="button"
            className="button button-small button-ghost"
            onClick={() => onShowInHistory(entry.fileName)}
            data-tip={t.ksShowInHistory}
            aria-label={t.ksShowInHistory}
          >
            <Icon name="history" size={13} />
          </button>
        )}
        {/* The rare one behind "⋯": a conversion that must not be posted —
            the same statement converted again to the same account. */}
        {!row.manual && (row.discarded || (row.isBooking && !row.bookedInDom)) && (
          <OverflowMenu
            label={t.convMoreActions}
            items={[
              row.discarded
                ? { icon: 'undo' as const, label: t.ksDiscardRestore, onClick: () => onDiscard(row, false) }
                : {
                    icon: 'x-circle' as const,
                    label: t.ksDiscard,
                    title: t.ksDiscardHint,
                    onClick: () => onDiscard(row, true),
                    danger: true,
                  },
            ]}
          />
        )}
      </div>

      {/* The community's button, scoped to this one file — same action, same
          place in every row, so a single exception costs one click. */}
      <div className="ksieg-file__book">
        {row.discarded ? (
          <div className="ksieg-book-done ksieg-book-done--sm is-discarded">
            <span className="ksieg-book-done__label">
              <Icon name="x-circle" size={14} /> {t.ksDiscarded}
            </span>
            <button type="button" className="ksieg-book-undo" disabled={saving} onClick={() => onDiscard(row, false)}>
              {t.ksDiscardRestore}
            </button>
          </div>
        ) : !row.isBooking ? (
          <span className="status-badge status-error">{t.error}</span>
        ) : row.manual ? (
          <div className="ksieg-book-done ksieg-book-done--sm">
            <span className="ksieg-book-done__label">
              <Icon name="check-circle" size={14} /> {t.ksInDom}
            </span>
            <button type="button" className="ksieg-book-undo" disabled={saving} onClick={() => onUndoManual(row)}>
              {t.ksManualUndoShort}
            </button>
          </div>
        ) : row.bookedInDom ? (
          <div className="ksieg-book-done ksieg-book-done--sm">
            <span className="ksieg-book-done__label">
              <Icon name="check-circle" size={14} /> {t.ksInDom}
            </span>
            <button
              type="button"
              className="ksieg-book-undo"
              disabled={saving}
              onClick={() => void onSetBooked([entry.id], false, false)}
            >
              {t.ksUnmarkAll}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="ksieg-book ksieg-book--sm"
            disabled={saving}
            data-tip={t.ksToggleDom}
            onClick={() => void onSetBooked([entry.id], true, false)}
          >
            <Icon name="check-circle" size={14} />
            <span>{t.ksBookInDom}</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default Ksiegowania;
