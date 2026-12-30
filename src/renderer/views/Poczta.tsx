import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Adres, AppUser, Zadanie, ZadanieInput, ZadaniePriorytet, ZADANIE_PRIORYTETY } from '../../shared/types';
import {
  PocztaFiltr,
  PocztaLista,
  PocztaOtwarta,
  PocztaOryginalWynik,
  PocztaSkrzynkaOsobista,
  PocztaStatus,
  PocztaWiadomosc,
  PocztaWiadomoscSzczegoly,
  POCZTA_KOSZ_DNI,
  POCZTA_RETENCJA_DNI,
  POCZTA_WSPOLNA,
  czyOsobista,
  pasujeDoFiltra,
  czySpam,
  wZakresie,
} from '../../shared/poczta';
import { formatBytes, numerZadania } from '../../shared/zadania';
import { comparePeople, personColor, personLabel } from '../../shared/app-users';
import { Language, translations } from '../translations';
import { useNotify } from '../components/Notifications';
import Loader from '../components/Loader';
import Icon from '../components/Icon';
import ZadanieKomentarze, { zrodloPoczty } from '../components/ZadanieKomentarze';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import { FormField, FormRow, FormSection, RequiredNote } from '../components/FormSection';
import SearchableSelect from '../components/SearchableSelect';
import Select from '../components/Select';
import MailIllustration from '../components/MailIllustration';
import { ZadaniePreviewModal } from './Zadania';
import { ipcErrorMessage, isIpcError } from '../ipcError';
import { sanitizeMailHtml } from '../sanitize';
import { czyKsiegowanieAuto, miesiacMaila } from '../../shared/poczta-ksiegowanie';
import { KsiegowanieBox, KsiegowanieChip, usePulpitKsiegowania } from '../components/PocztaKsiegowanie';

interface Props {
  language: Language;
  /** The signed-in mailbox — what "Moje" matches against. */
  userEmail: string;
  /** Opens the Zadania view on a task's details (the mail's own task). */
  onOpenZadanie?: (zadanieId: number) => void;
  /** Opens the Pulpit on a month, with the community searched — the bookkeeping card's "Otwórz na Pulpicie". */
  onOpenKsiegowanie?: (monthKey: string, adresNazwa: string) => void;
  /**
   * Single-mail mode (the Pulpit's window): only this mail's details window,
   * none of the list around it; `onFocusClose` is called when it is closed.
   */
  focusId?: number;
  onFocusClose?: () => void;
}

type T = (typeof translations)['pl'];

const FILTRY: PocztaFiltr[] = ['wszystkie', 'do-przejrzenia', 'do-wiadomosci', 'moje', 'przypisane', 'zadania', 'zamkniete', 'automatyczne', 'spam', 'kosz'];
/** A personal mailbox has no assignment (only the owner sees it), so those two queues are not there. */
const FILTRY_OSOBISTE: PocztaFiltr[] = ['wszystkie', 'do-przejrzenia', 'do-wiadomosci', 'zadania', 'zamkniete', 'automatyczne', 'spam', 'kosz'];

/** One tab of the mailbox switcher. */
interface Zakladka {
  klucz: string;
  nazwa: string;
  /** Saved on THIS computer (so it is scanned here and its originals can be fetched). */
  lokalna: PocztaSkrzynkaOsobista | null;
}

/** The picker's "assign to me" entry. */
const ASSIGN_TO_ME = '__me__';

/** Where a mail's details open: a side panel docked beside the list, or a window over it. Each person's own choice. */
type DetailMode = 'panel' | 'modal';
const detailModeKey = (email: string) => `poczta.detailMode:${email.trim().toLowerCase()}`;
function readDetailMode(email: string): DetailMode {
  try {
    return window.localStorage.getItem(detailModeKey(email)) === 'modal' ? 'modal' : 'panel';
  } catch {
    return 'panel';
  }
}
function saveDetailMode(email: string, mode: DetailMode): void {
  try {
    window.localStorage.setItem(detailModeKey(email), mode);
  } catch {
    // the choice then lasts until the view is closed
  }
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

function filtrLabel(t: T, f: PocztaFiltr): string {
  switch (f) {
    case 'wszystkie':
      return t.pocztaFilterAll;
    case 'do-przejrzenia':
      return t.pocztaFilterReview;
    case 'do-wiadomosci':
      return t.pocztaFilterInfo;
    case 'spam':
      return t.pocztaFilterSpam;
    case 'kosz':
      return t.pocztaFilterBin;
    case 'moje':
      return t.pocztaFilterMine;
    case 'przypisane':
      return t.pocztaFilterAssigned;
    case 'zadania':
      return t.pocztaFilterTasks;
    case 'zamkniete':
      return t.pocztaFilterClosed;
    case 'automatyczne':
      return t.pocztaFilterAuto;
  }
}

function statusLabel(t: T, s: PocztaStatus): string {
  switch (s) {
    case 'nowa':
      return t.pocztaStatusNew;
    case 'przypisana':
      return t.pocztaStatusAssigned;
    case 'zadanie':
      return t.pocztaStatusTask;
    case 'zalatwiona':
      return t.pocztaStatusDone;
    case 'bez_akcji':
      return t.pocztaStatusNoAction;
    case 'automatyczna':
      return t.pocztaStatusAuto;
    case 'kosz':
      return t.pocztaStatusBin;
  }
}

type TileTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

/** Each queue tile's icon, tone and words — everything but its count. */
function tileLook(t: T, f: PocztaFiltr): { icon: React.ComponentProps<typeof Icon>['name']; tone: TileTone; hint: string } {
  switch (f) {
    case 'wszystkie':
      return { icon: 'mail', tone: 'neutral', hint: t.pocztaTileHintAll };
    case 'do-przejrzenia':
      return { icon: 'alert-circle', tone: 'warning', hint: t.pocztaTileHintReview };
    case 'do-wiadomosci':
      return { icon: 'info', tone: 'neutral', hint: t.pocztaTileHintInfo };
    case 'spam':
      return { icon: 'ban', tone: 'neutral', hint: t.pocztaTileHintSpam };
    case 'kosz':
      return { icon: 'trash', tone: 'neutral', hint: fill(t.pocztaTileHintBin, { days: POCZTA_KOSZ_DNI }) };
    case 'moje':
      return { icon: 'user-plus', tone: 'accent', hint: t.pocztaTileHintMine };
    case 'przypisane':
      return { icon: 'users', tone: 'accent', hint: t.pocztaTileHintAssigned };
    case 'zadania':
      return { icon: 'clipboard', tone: 'success', hint: t.pocztaTileHintTasks };
    case 'zamkniete':
      return { icon: 'check-circle', tone: 'neutral', hint: t.pocztaTileHintClosed };
    case 'automatyczne':
      return { icon: 'bot', tone: 'neutral', hint: t.pocztaTileHintAuto };
  }
}

type RowState = 'todo' | 'partial' | 'done' | 'missing';

/** The stripe, glyph and badge of a row — what the person should look at first. */
function rowState(w: PocztaWiadomosc): { state: RowState; icon: React.ComponentProps<typeof Icon>['name'] } {
  switch (w.status) {
    case 'nowa':
      return w.ai?.wymagaDzialania ? { state: 'todo', icon: 'alert-circle' } : { state: 'partial', icon: 'mail' };
    case 'przypisana':
      return { state: 'partial', icon: 'user-plus' };
    case 'zadanie':
      return { state: 'done', icon: 'clipboard' };
    case 'zalatwiona':
      return { state: 'done', icon: 'check-circle' };
    case 'bez_akcji':
      return { state: 'missing', icon: 'ban' };
    case 'automatyczna':
      return { state: 'missing', icon: 'bot' };
    case 'kosz':
      return { state: 'missing', icon: 'trash' };
  }
}

type PocztaSort = 'recent' | 'action' | 'community';
/** "Kto" filter: everybody, mine, nobody's yet, or one person (`p:<email>`). */
type WhoFilter = 'all' | 'mine' | 'none' | `p:${string}`;

function prioLabel(t: T, p: ZadaniePriorytet): string {
  return p === 'high' ? t.zadPrioHigh : p === 'low' ? t.zadPrioLow : t.zadPrioNormal;
}

/** A mail's priority is the AI card's; a mail with no card (yet) is "normal". */
function prioMaila(w: { ai?: { priorytet?: string } | null }): ZadaniePriorytet {
  const p = w.ai?.priorytet;
  return p === 'high' || p === 'low' ? p : 'normal';
}

/** The mark before a priority's name: the arrow for high/low, the quiet dot for normal — as on a task card. */
const PriorityMark: React.FC<{ priorytet: ZadaniePriorytet }> = ({ priorytet }) =>
  priorytet === 'normal' ? (
    <span className="zad-prio-dot zad-prio-dot--normal" aria-hidden="true" />
  ) : (
    <Icon name={priorytet === 'high' ? 'arrow-up' : 'arrow-down'} size={11} />
  );

/** The steps of a card; cards made before steps existed fall back to the task title. */
function krokiKarty(ai: { kroki?: string[]; tytulZadania?: string }): string[] {
  if (ai.kroki && ai.kroki.length > 0) return ai.kroki;
  return ai.tytulZadania ? [ai.tytulZadania] : [];
}

function senderLabel(w: Pick<PocztaWiadomosc, 'odNazwa' | 'odEmail'>): string {
  return w.odNazwa || w.odEmail;
}

const Poczta: React.FC<Props> = ({ language, userEmail, onOpenZadanie, onOpenKsiegowanie, focusId, onFocusClose }) => {
  const t = translations[language];
  const notify = useNotify();
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const when = useCallback(
    (iso: string | null | undefined) =>
      iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '',
    [locale],
  );

  const [lista, setLista] = useState<PocztaLista | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [adresy, setAdresy] = useState<Adres[]>([]);
  const [filtr, setFiltr] = useState<PocztaFiltr>('do-przejrzenia');
  /** Priority of the AI card, the same three levels (and colours) as on a task. */
  const [prioFiltr, setPrioFiltr] = useState<'all' | ZadaniePriorytet>('all');
  const [szukaj, setSzukaj] = useState('');
  const [sort, setSort] = useState<PocztaSort>('recent');
  const [whoFilter, setWhoFilter] = useState<WhoFilter>('all');
  const [wybrane, setWybrane] = useState<number | null>(focusId ?? null);
  const [otwarta, setOtwarta] = useState<PocztaOtwarta | null>(null);
  const [skanuje, setSkanuje] = useState(false);
  const [busy, setBusy] = useState(false);
  const [taskModal, setTaskModal] = useState(false);
  const [attachModal, setAttachModal] = useState(false);
  const [zakres, setZakres] = useState<string>(POCZTA_WSPOLNA);
  const [moveModal, setMoveModal] = useState(false);
  /** The mail's details are on screen (as a panel or a window, see `tryb`); `wybrane` alone only loads a mail for a row action. */
  const [szczegolyOtwarte, setSzczegolyOtwarte] = useState(focusId !== undefined);
  const [tryb, setTryb] = useState<DetailMode>(() => readDetailMode(userEmail));
  useEffect(() => setTryb(readDetailMode(userEmail)), [userEmail]);
  const changeTryb = (mode: DetailMode) => {
    setTryb(mode);
    saveDetailMode(userEmail, mode);
  };
  /** The full original of the open mail (headers, attachments, text, thread) — folded away by default. */
  const [pelnyMail, setPelnyMail] = useState(false);
  /** The whole mail in a window of its own (from the side panel). */
  const [pelnyModal, setPelnyModal] = useState(false);
  // The linked task opens as a card over the mail, so reading it does not leave Poczta.
  const [zadaniePodglad, setZadaniePodglad] = useState<Zadanie | null>(null);
  const showZadanie = async (id: number) => {
    try {
      const card = await window.electronAPI.getZadanie(id);
      if (card) setZadaniePodglad(card);
      else notify.error(t.pocztaTaskGone);
    } catch (err) {
      notify.error(ipcErrorMessage(err, ''));
    }
  };
  const selectedRef = useRef<number | null>(null);
  selectedRef.current = wybrane;
  // In focus mode the window is only this one mail: once it is gone (moved, deleted, or it cannot be
  // read) there is nothing left to show, so the window closes instead of spinning forever.
  const focusCloseRef = useRef<(() => void) | undefined>(undefined);
  focusCloseRef.current = focusId !== undefined ? onFocusClose : undefined;

  const loadOpen = useCallback(async (id: number | null) => {
    if (id == null) {
      setOtwarta(null);
      return;
    }
    try {
      const result = await window.electronAPI.pocztaGetOne(id);
      if (selectedRef.current === id) {
        setOtwarta(result);
        if (!result.wiadomosc) focusCloseRef.current?.();
      }
    } catch {
      if (selectedRef.current === id) {
        setOtwarta(null);
        focusCloseRef.current?.();
      }
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      const next = await window.electronAPI.pocztaGet();
      setLista(next);
      await loadOpen(selectedRef.current);
    } catch (err) {
      notify.error(ipcErrorMessage(err, ''));
    }
  }, [loadOpen, notify]);

  useEffect(() => {
    void reload();
    void window.electronAPI.getAppUsers().then(setUsers).catch(() => undefined);
    void window.electronAPI.getAdresy().then(setAdresy).catch(() => undefined);
    return window.electronAPI.onPocztaChanged(() => void reload());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadOpen(wybrane);
    setPelnyMail(false);
    setPelnyModal(false);
  }, [wybrane, loadOpen]);

  /** The tabs: the team's mailbox, then each of the person's own (saved here, or only known from its mails). */
  const zakladki = useMemo<Zakladka[]>(() => {
    const out: Zakladka[] = [];
    for (const k of lista?.skrzynkiOsobiste ?? []) out.push({ klucz: k.klucz, nazwa: k.nazwa, lokalna: k });
    for (const w of lista?.wiadomosci ?? []) {
      if (czyOsobista(w) && !out.some((z) => z.klucz === w.skrzynkaKlucz)) {
        out.push({ klucz: w.skrzynkaKlucz, nazwa: w.skrzynkaNazwa || w.skrzynkaKlucz, lokalna: null });
      }
    }
    return out;
  }, [lista]);
  const zakladka = zakladki.find((z) => z.klucz === zakres) ?? null;
  const prywatny = zakladka !== null;
  const filtry = prywatny ? FILTRY_OSOBISTE : FILTRY;

  // A mailbox that is gone (removed, or its last message moved away) takes the view back to the shared one.
  useEffect(() => {
    if (lista && zakres !== POCZTA_WSPOLNA && !zakladki.some((z) => z.klucz === zakres)) {
      setZakres(POCZTA_WSPOLNA);
      setFiltr('do-przejrzenia');
      setWybrane(null);
      setSzczegolyOtwarte(false);
    }
  }, [lista, zakladki, zakres]);

  const switchTo = (klucz: string) => {
    if (klucz === zakres) return;
    setZakres(klucz);
    setFiltr('do-przejrzenia');
    setSzukaj('');
    setWhoFilter('all');
    setWybrane(null);
    setSzczegolyOtwarte(false);
  };

  const wiadomosci = useMemo(
    () => (lista?.wiadomosci ?? []).filter((w) => wZakresie(w, zakres)),
    [lista, zakres],
  );

  /** What is waiting for review in each tab, so the other mailbox's news shows before switching to it. */
  const oczekujace = useMemo(() => {
    const out = new Map<string, number>();
    for (const w of lista?.wiadomosci ?? []) {
      if (!pasujeDoFiltra(w, 'do-przejrzenia', userEmail)) continue;
      const klucz = czyOsobista(w) ? w.skrzynkaKlucz : POCZTA_WSPOLNA;
      out.set(klucz, (out.get(klucz) ?? 0) + 1);
    }
    return out;
  }, [lista, userEmail]);

  const liczniki = useMemo(() => {
    const out = {} as Record<PocztaFiltr, number>;
    for (const f of FILTRY) out[f] = wiadomosci.filter((w) => pasujeDoFiltra(w, f, userEmail)).length;
    return out;
  }, [wiadomosci, userEmail]);

  /** Everything the filters let through except the priority — what the priority chips count. */
  const poFiltrach = useMemo(() => {
    const q = szukaj.trim().toLowerCase();
    const me = userEmail.trim().toLowerCase();
    const owner = (w: PocztaWiadomosc) => (w.przypisanyEmail ?? '').trim().toLowerCase();
    const byWho = (w: PocztaWiadomosc) =>
      whoFilter === 'all'
        ? true
        : whoFilter === 'mine'
          ? owner(w) === me
          : whoFilter === 'none'
            ? owner(w) === ''
            : owner(w) === whoFilter.slice(2).toLowerCase();
    return wiadomosci
      .filter((w) => pasujeDoFiltra(w, filtr, userEmail))
      .filter(byWho)
      .filter(
        (w) =>
          !q ||
          [w.odNazwa, w.odEmail, w.temat, w.ai?.streszczenie ?? '', w.adresNazwa ?? '']
            .join(' ')
            .toLowerCase()
            .includes(q),
      );
  }, [wiadomosci, filtr, szukaj, userEmail, whoFilter]);

  const liczniPrio = useMemo(() => {
    const out: Record<ZadaniePriorytet, number> = { high: 0, normal: 0, low: 0 };
    for (const w of poFiltrach) out[prioMaila(w)] += 1;
    return out;
  }, [poFiltrach]);

  const widoczne = useMemo(() => {
    const needsAction = (w: PocztaWiadomosc) => (w.status === 'nowa' && w.ai?.wymagaDzialania ? 0 : 1);
    return poFiltrach
      .filter((w) => prioFiltr === 'all' || prioMaila(w) === prioFiltr)
      .sort((a, b) => {
        if (sort === 'community') {
          const byName = (a.adresNazwa ?? '\uffff').localeCompare(b.adresNazwa ?? '\uffff', locale);
          if (byName !== 0) return byName;
        }
        if (sort === 'action') {
          const byAct = needsAction(a) - needsAction(b);
          if (byAct !== 0) return byAct;
        }
        return b.dataWiadomosci.localeCompare(a.dataWiadomosci);
      });
  }, [poFiltrach, prioFiltr, sort, locale]);

  const userByEmail = useMemo(() => {
    const map = new Map<string, AppUser>();
    for (const u of users) map.set(u.email.toLowerCase(), u);
    return map;
  }, [users]);
  const whoLabel = useCallback(
    (email: string | null) => {
      if (!email) return '';
      const u = userByEmail.get(email.toLowerCase());
      return u ? personLabel(u) : email;
    },
    [userByEmail],
  );
  const personOptions = useMemo(
    () => [...users].sort(comparePeople).map((u) => ({ value: u.email, label: personLabel(u), hint: u.email })),
    [users],
  );
  const adresOptions = useMemo(
    () => [...adresy].sort((a, b) => a.nazwa.localeCompare(b.nazwa, locale)).map((a) => ({ value: String(a.id), label: a.nazwa })),
    [adresy, locale],
  );

  // Only the mail that is selected NOW: a slow load of the previous one must not show under the new row.
  const mail = otwarta?.wiadomosc && otwarta.wiadomosc.id === wybrane ? otwarta.wiadomosc : null;

  /* ----------------------- Bookkeeping card (the Pulpit) ---------------------- */
  // Mails the viewer pinned the card to by hand ("Dopnij księgowanie"), and the
  // months they moved a card to. Both are this viewer's, for this session: the
  // card only reads, so nothing is saved and no table is needed.
  const [ksDopiete, setKsDopiete] = useState<ReadonlySet<number>>(() => new Set());
  const [ksMiesiace, setKsMiesiace] = useState<Readonly<Record<number, string>>>({});
  const ksPotrzebne =
    ksDopiete.size > 0 || (lista?.wiadomosci ?? []).some((w) => czyKsiegowanieAuto(w));
  const ksiegowanie = usePulpitKsiegowania(ksPotrzebne);
  // Opening a mail's details re-reads the Pulpit: the statement may have been converted since the list loaded.
  const ksReload = ksiegowanie.reload;
  useEffect(() => {
    if (szczegolyOtwarte && wybrane != null && ksiegowanie.loaded) void ksReload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [szczegolyOtwarte, wybrane]);
  /** The month a mail's card is about, and where that month came from. */
  const ksMiesiac = (w: Pick<PocztaWiadomosc, 'id' | 'ai' | 'dataWiadomosci'>) => {
    const reczny = ksMiesiace[w.id];
    if (reczny) return { monthKey: reczny, zrodlo: 'reczny' as const };
    const z = miesiacMaila(w.ai, w.dataWiadomosci);
    return { monthKey: z.monthKey, zrodlo: z.domyslny ? ('domyslny' as const) : ('mail' as const) };
  };
  const ksPokaz = (w: Pick<PocztaWiadomosc, 'id' | 'rodzaj' | 'aiStatus' | 'adresId' | 'ai'>) =>
    w.adresId != null && (ksDopiete.has(w.id) || czyKsiegowanieAuto(w));

  const openDetail = (id: number) => {
    setWybrane(id);
    setSzczegolyOtwarte(true);
  };
  const closeDetail = () => {
    setSzczegolyOtwarte(false);
    onFocusClose?.();
  };

  // Nothing on screen needs the mail any more: forget it (the load is only for the details and the row's modals).
  useEffect(() => {
    if (!szczegolyOtwarte && !taskModal && !attachModal && !moveModal && wybrane !== null) setWybrane(null);
  }, [szczegolyOtwarte, taskModal, attachModal, moveModal, wybrane]);

  // Escape folds the side panel away (the window has its own handler).
  useEffect(() => {
    if (!szczegolyOtwarte || tryb !== 'panel') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-overlay')) setSzczegolyOtwarte(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [szczegolyOtwarte, tryb]);

  /** An action on the open mail; a clash with somebody else's change reloads the view and says so. */
  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await action();
      if (success) notify.success(success);
      await reload();
    } catch (err) {
      if (isIpcError(err, 'pocztaConflict') || isIpcError(err, 'pocztaGone')) await reload();
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setBusy(false);
    }
  };

  const scanNow = async () => {
    setSkanuje(true);
    try {
      const wynik = await window.electronAPI.pocztaScanNow(prywatny ? zakres : undefined);
      switch (wynik.wynik) {
        case 'zeskanowano':
          notify.success(fill(t.pocztaScanFound, { count: wynik.nowe }));
          break;
        case 'zajety':
          notify.info(t.pocztaScanBusy);
          break;
        case 'wylaczony':
          notify.info(t.pocztaOffNotice);
          break;
        case 'nieskonfigurowany':
          notify.info(t.pocztaNoAccountNotice);
          break;
        case 'inna-skrzynka':
          notify.info(t.pocztaOtherMailboxNotice);
          break;
        case 'blad':
          notify.error(fill(t.pocztaScanFailed, { error: wynik.komunikat ?? '' }));
          break;
      }
      await reload();
    } catch (err) {
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setSkanuje(false);
    }
  };

  /** Puts every spam mail of the mailbox on screen in the bin, after a confirm that says how many and for whom. */
  const deleteSpam = async () => {
    const ids = wiadomosci.filter((w) => czySpam(w)).map((w) => w.id);
    if (ids.length === 0) return;
    const ok = await notify.confirm(fill(t.pocztaSpamDeleteConfirm, { count: ids.length, days: POCZTA_KOSZ_DNI }), {
      danger: true,
      confirmLabel: t.pocztaSpamDeleteAll,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const deleted = await window.electronAPI.pocztaDeleteSpam(ids);
      if (wybrane != null && ids.includes(wybrane)) {
        selectedRef.current = null;
        setWybrane(null);
        setSzczegolyOtwarte(false);
      }
      notify.success(fill(t.pocztaSpamDeleted, { count: deleted }));
      await reload();
    } catch (err) {
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setBusy(false);
    }
  };

  const moveToShared = async () => {
    if (!mail) return;
    setBusy(true);
    try {
      await window.electronAPI.pocztaMoveToShared(mail.id, mail.updatedAt);
      setMoveModal(false);
      selectedRef.current = null;
      setWybrane(null);
      focusCloseRef.current?.();
      notify.success(t.pocztaMoveDone);
      await reload();
    } catch (err) {
      if (isIpcError(err, 'pocztaConflict') || isIpcError(err, 'pocztaGone')) {
        setMoveModal(false);
        await reload();
      }
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setBusy(false);
    }
  };


  if (!lista) {
    if (focusId !== undefined) return null;
    return (
      <div className="content-body">
        <Loader />
      </div>
    );
  }

  const { skan: skanWspolny, polaczenie } = lista;
  // The status line, the backlog and the last error belong to the mailbox on the screen.
  const skan = prywatny ? (zakladka?.lokalna?.stan ?? null) : skanWspolny;
  const notice = prywatny
    ? !zakladka?.lokalna
      ? t.pocztaScopeNotHere
      : !zakladka.lokalna.wlaczona
        ? t.pocztaScopeOff
        : null
    : !polaczenie.skonfigurowane
      ? t.pocztaNoAccountNotice
      : !polaczenie.wlaczone
        ? t.pocztaOffNotice
        : polaczenie.innaSkrzynka
          ? t.pocztaOtherMailboxNotice
          : null;
  const scanDisabled = skanuje || (prywatny && (!zakladka?.lokalna || !zakladka.lokalna.wlaczona));
  const statusLine = skan?.ostatniSkanAt
    ? prywatny
      ? fill(t.pocztaBoxesLastScan, { when: when(skan.ostatniSkanAt) })
      : fill(t.pocztaLastScan, {
          when: when(skan.ostatniSkanAt),
          who: whoLabel(skanWspolny?.ostatniSkanOsoba ?? null),
          computer: skanWspolny?.ostatniSkanKomputer ?? '',
        })
    : prywatny
      ? t.pocztaBoxesNeverRead
      : t.pocztaNeverScanned;
  const backlog = skan && skan.postepRazem > 0 && skan.postepZrobione < skan.postepRazem;
  const prywatnaMail = !!mail && czyOsobista(mail);
  const zrodloDostepne = otwarta?.zrodloDostepne !== false;
  const edytowalna = mail && (mail.status === 'nowa' || mail.status === 'przypisana');
  const zamknieta = mail && (mail.status === 'zalatwiona' || mail.status === 'bez_akcji');

  const wKoszu = mail?.status === 'kosz';

  const aiKarta = mail && mail.aiStatus === 'gotowe' ? mail.ai : null;
  const wymaga = !!aiKarta?.wymagaDzialania;
  const kroki = aiKarta && wymaga ? krokiKarty(aiKarta) : [];
  /** The person the AI would give the mail to, while it is not already theirs. */
  const proponowana =
    mail && aiKarta?.proponowanyEmail && edytowalna && !prywatnaMail && !same(mail.przypisanyEmail, aiKarta.proponowanyEmail)
      ? aiKarta.proponowanyEmail
      : null;
  const canEdit = !!edytowalna || !!zamknieta;

  /** A row's own assignment — saved straight from the list, no need to open the mail. */
  const assignRow = async (w: PocztaWiadomosc, value: string) => {
    try {
      await window.electronAPI.pocztaAssign(w.id, value === ASSIGN_TO_ME ? userEmail : value || null, w.updatedAt);
      await reload();
    } catch (err) {
      if (isIpcError(err, 'pocztaConflict') || isIpcError(err, 'pocztaGone')) await reload();
      notify.error(ipcErrorMessage(err, ''));
    }
  };

  /** The person on a row: always visible, the picker itself while the mail is still open for work. */
  const whoCell = (w: PocztaWiadomosc) => {
    const email = w.przypisanyEmail;
    const user = email ? userByEmail.get(email.toLowerCase()) : undefined;
    const editable = w.status === 'nowa' || w.status === 'przypisana';
    return (
      <span className="ksieg-who" data-tip={t.pocztaAssignTip}>
        <span
          className={`zad-avatar${email ? '' : ' zad-avatar--none'}`}
          style={email ? { ['--avatar' as string]: personColor(user ?? { email }) } : undefined}
          aria-hidden="true"
        />
        {editable ? (
          <SearchableSelect
            className="zad-who-select ksieg-who__select"
            size="sm"
            overlay
            menuMinWidth={240}
            value={email ?? ''}
            options={[
              ...(userEmail && !same(email, userEmail) ? [{ value: ASSIGN_TO_ME, label: t.pocztaAssignMe, hint: '' }] : []),
              { value: '', label: t.ksAssignNobody, hint: '' },
              ...personOptions,
              ...(email && !user ? [{ value: email, label: email, hint: '' }] : []),
            ]}
            onChange={(v) => void assignRow(w, v)}
            placeholder={t.ksAssignNobody}
            searchPlaceholder={t.zadSearchPerson}
            emptyText={t.zadNoPersonFound}
            ariaLabel={`${t.pocztaAssignee}: ${w.adresNazwa ?? w.temat}`}
          />
        ) : (
          <span className="poczta-who__name">{email ? whoLabel(email) : t.ksAssignNobody}</span>
        )}
      </span>
    );
  };

  /** The whole mail — headers, attachments, text, thread — shown in the panel's fold-out and in its own window. */
  const pelnaTresc = mail ? (
    <>
      <h3 className="poczta-detail__subject">{mail.temat || t.pocztaNoSubject}</h3>
      <dl className="poczta-meta">
        <dt>{t.pocztaFrom}</dt>
        <dd>{mail.odNazwa ? `${mail.odNazwa} <${mail.odEmail}>` : mail.odEmail}</dd>
        <dt>{t.pocztaTo}</dt>
        <dd>{mail.doAdresy}</dd>
        <dt>{t.pocztaDate}</dt>
        <dd>{when(mail.dataWiadomosci)}</dd>
      </dl>

      {mail.zalaczniki.length > 0 && (
        <div className="poczta-attachments">
          <h4>{t.pocztaAttachments}</h4>
          {!zrodloDostepne && (
            <p className="poczta-body__note">{fill(t.pocztaSourceLocalOnly, { name: mail.skrzynkaNazwa ?? '' })}</p>
          )}
          <ul>
            {mail.zalaczniki.map((z) => (
              <li key={z.nazwa}>
                <Icon name="paperclip" size={13} />
                <span className="poczta-attachments__name">{z.nazwa}</span>
                <span className="poczta-attachments__size">{formatBytes(z.rozmiar)}</span>
                <button
                  className="button button-small button-subtle"
                  disabled={!zrodloDostepne}
                  data-tip={zrodloDostepne ? undefined : t.pocztaSourceLocalOnlyShort}
                  onClick={async () => {
                    try {
                      const path = await window.electronAPI.pocztaDownloadAttachment(mail.id, z.nazwa);
                      if (path) notify.success(fill(t.pocztaDownloaded, { path }));
                    } catch (err) {
                      notify.error(ipcErrorMessage(err, ''));
                    }
                  }}
                >
                  <Icon name="download" size={13} /> {t.pocztaDownload}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Keyed by the mail: an original still loading for the previous one must not land under this one. */}
      <MailBody key={mail.id} t={t} mail={mail} zrodloDostepne={zrodloDostepne} />

      {otwarta && otwarta.watek.length > 0 && (
        <details className="poczta-thread">
          <summary>
            {t.pocztaThread} ({otwarta.watek.length})
          </summary>
          {otwarta.watek.map((w) => (
            <ThreadItem key={w.id} w={w} when={when} />
          ))}
        </details>
      )}
    </>
  ) : null;

  const szczegoly = mail ? (
    <>
      {(canEdit || !prywatnaMail) && (
        <div className="poczta-detail__fields">
          {canEdit && (
            <div className="poczta-field">
              <span className="poczta-section-label">{t.pocztaCommunity}</span>
              <SearchableSelect
                size="sm"
                overlay
                value={mail.adresId != null ? String(mail.adresId) : ''}
                options={[{ value: '', label: t.pocztaCommunityNone }, ...adresOptions]}
                onChange={(v) => void run(() => window.electronAPI.pocztaSetAdres(mail.id, v ? Number(v) : null))}
                placeholder={mail.adresId != null ? t.pocztaCommunityChange : t.pocztaCommunityPick}
                searchPlaceholder={t.pocztaCommunitySearch}
                emptyText={t.pocztaCommunityEmpty}
                ariaLabel={t.pocztaCommunity}
              />
            </div>
          )}
          {!prywatnaMail && (
            <div className={`poczta-field${proponowana || mail.ai?.uzasadnienie ? ' poczta-field--wide' : ''}`}>
              <span className="poczta-section-label">{t.pocztaAssignee}</span>
              <div className="poczta-row__assign">
                {/* The AI's suggestion sits right beside the assignee, as on the list's rows. */}
                {proponowana && (
                  <button
                    type="button"
                    className="poczta-act poczta-act--ai"
                    disabled={busy}
                    data-tip={fill(t.pocztaAiProposes, { who: whoLabel(proponowana) })}
                    onClick={() => void run(() => window.electronAPI.pocztaAssign(mail.id, proponowana, mail.updatedAt))}
                  >
                    <Icon name="sparkles" size={14} />
                    <span className="poczta-act__t">{fill(t.pocztaAiProposes, { who: whoLabel(proponowana) })}</span>
                  </button>
                )}
                {whoCell(mail)}
              </div>
              {/* The AI's reasoning belongs to the assignee choice it explains, not to the verdict box. */}
              {mail.aiStatus === 'gotowe' && mail.ai?.uzasadnienie && (
                <p className="poczta-assign-why">
                  <Icon name="sparkles" size={12} />
                  <span>{mail.ai.uzasadnienie}</span>
                </p>
              )}
            </div>
          )}
        </div>
      )}
      <div className="poczta-state">
        {zamknieta && mail.zamknietaPrzez && (
          <span>{fill(t.pocztaClosedBy, { who: whoLabel(mail.zamknietaPrzez), when: when(mail.zamknietaAt) })}</span>
        )}
        {wKoszu && (
          <span>
            {fill(t.pocztaBinnedBy, { who: whoLabel(mail.zamknietaPrzez), when: when(mail.zamknietaAt), days: POCZTA_KOSZ_DNI })}
          </span>
        )}
        {mail.zadanieId != null && (
          <span className="poczta-state__task">
            {t.pocztaTaskLinked}{' '}
            <button type="button" className="poczta-link" onClick={() => void showZadanie(mail.zadanieId!)}>
              {t.pocztaOpenTask}
            </button>
          </span>
        )}
        {prywatnaMail && (
          <span className="poczta-tag poczta-tag--private">
            <Icon name="shield" size={11} /> {t.pocztaScopePrivateTag}
          </span>
        )}
        {!prywatnaMail && mail.skrzynkaKlucz !== POCZTA_WSPOLNA && (
          <span>
            {fill(t.pocztaMovedFrom, {
              name: mail.skrzynkaNazwa ?? '',
              who: whoLabel(mail.przeniesionaPrzez),
              when: when(mail.przeniesionaAt),
            })}
          </span>
        )}
        {!prywatnaMail && mail.przypisanyEmail && mail.przypisanaPrzez && !same(mail.przypisanaPrzez, mail.przypisanyEmail) && (
          <span>{fill(t.pocztaAssignedBy, { who: whoLabel(mail.przypisanaPrzez) })}</span>
        )}
      </div>

      <div className="poczta-detail__grid">
        <AiCard
          t={t}
          mail={mail}
          prywatna={prywatnaMail}
          onMove={prywatnaMail ? () => setMoveModal(true) : undefined}
          busy={busy}
          onRetry={() =>
            run(async () => {
              await window.electronAPI.pocztaRetryAi(mail.id);
            }, t.pocztaAiRetryDone)
          }
        />

      <section className={`poczta-reco${wymaga && edytowalna ? ' is-act' : ''}`}>
        <span className="poczta-section-label">
          <Icon name="sparkles" size={13} /> {t.pocztaRecommended}
        </span>
        {kroki.length > 0 && (
          <ol className="poczta-reco__steps">
            {kroki.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ol>
        )}
        {aiKarta && !wymaga && <p className="poczta-reco__none">{t.pocztaRecoNone}</p>}
        {!aiKarta && <p className="poczta-reco__none">{t.pocztaRecoNoAi}</p>}
        <div className="poczta-actions">
          {edytowalna && (
            <>
              <button
                className={`button ${wymaga || !aiKarta ? 'button-primary' : ''}`}
                onClick={() => setTaskModal(true)}
                disabled={busy}
              >
                <Icon name="clipboard" size={14} /> {t.pocztaCreateTask}
              </button>
              <button className="button" onClick={() => setAttachModal(true)} disabled={busy}>
                <Icon name="paperclip" size={14} /> {t.pocztaAttachTask}
              </button>
              <button
                className={`button ${aiKarta && !wymaga ? 'button-primary' : 'button-subtle'}`}
                disabled={busy}
                onClick={() => run(() => window.electronAPI.pocztaClose(mail.id, 'bez_akcji', mail.updatedAt))}
              >
                <Icon name="ban" size={14} /> {t.pocztaNoAction}
              </button>
              <button
                className="button button-subtle"
                disabled={busy}
                onClick={() => run(() => window.electronAPI.pocztaClose(mail.id, 'zalatwiona', mail.updatedAt))}
              >
                <Icon name="check" size={14} /> {t.pocztaDone}
              </button>
            </>
          )}
          {zamknieta && (
            <button
              className="button"
              disabled={busy}
              onClick={() => run(() => window.electronAPI.pocztaReopen(mail.id, mail.updatedAt))}
            >
              <Icon name="undo" size={14} /> {t.pocztaReopen}
            </button>
          )}
          {wKoszu && (
            <button
              className="button button-primary"
              disabled={busy}
              onClick={() => run(() => window.electronAPI.pocztaReopen(mail.id, mail.updatedAt), t.pocztaBinRestored)}
            >
              <Icon name="undo" size={14} /> {t.pocztaBinRestore}
            </button>
          )}
          {prywatnaMail && !wKoszu && (
            <button
              className={`button poczta-move-btn${mail.ai?.dlaZespolu === true ? ' is-suggested' : ''}`}
              disabled={busy}
              onClick={() => setMoveModal(true)}
            >
              <Icon name="users" size={14} /> {t.pocztaMoveToShared}
            </button>
          )}
        </div>
      </section>
      </div>

      {mail.adresId != null && ksPokaz(mail) ? (
        <KsiegowanieBox
          t={t}
          locale={locale}
          monthKey={ksMiesiac(mail).monthKey}
          zrodlo={ksMiesiac(mail).zrodlo}
          karta={ksiegowanie.karta ? ksiegowanie.karta(ksMiesiac(mail).monthKey, mail.adresId) : null}
          loading={ksiegowanie.loading || !ksiegowanie.loaded}
          folder={ksiegowanie.folder}
          adresNazwa={mail.adresNazwa ?? ''}
          whoLabel={whoLabel}
          onMonth={(monthKey) => setKsMiesiace((m) => ({ ...m, [mail.id]: monthKey }))}
          onResetMonth={() =>
            setKsMiesiace((m) => {
              const { [mail.id]: _dropped, ...rest } = m;
              return rest;
            })
          }
          onReload={() => void ksiegowanie.reload()}
          onOpenPulpit={onOpenKsiegowanie}
          onHide={
            ksDopiete.has(mail.id) && !czyKsiegowanieAuto(mail)
              ? () =>
                  setKsDopiete((prev) => {
                    const next = new Set(prev);
                    next.delete(mail.id);
                    return next;
                  })
              : undefined
          }
        />
      ) : (
        <div className="poczta-ks-pin">
          <button
            type="button"
            className="button button-subtle"
            disabled={mail.adresId == null}
            data-tip={mail.adresId == null ? t.pocztaKsPinNoCommunity : t.pocztaKsPinHint}
            onClick={() => setKsDopiete((prev) => new Set(prev).add(mail.id))}
          >
            <Icon name="book" size={14} /> {t.pocztaKsPin}
          </button>
        </div>
      )}

      {/* The team's conversation about the mail. Private mails have none: nobody else could open what is said. */}
      {!prywatnaMail && (
        <ZadanieKomentarze
          language={language}
          key={mail.id}
          zadanieId={mail.id}
          source={zrodloPoczty}
          users={users}
          userEmail={userEmail}
        />
      )}

      <div className="poczta-fullmail">
        <div className="poczta-fullmail__bar">
        <button
          type="button"
          className="poczta-fullmail__head"
          aria-expanded={pelnyMail}
          onClick={() => setPelnyMail((v) => !v)}
        >
          <Icon name={pelnyMail ? 'chevron-down' : 'chevron-right'} size={16} className="poczta-fullmail__chevron" />
          <Icon name="mail" size={14} />
          <b>{t.pocztaFullMail}</b>
          {mail.zalaczniki.length > 0 && (
            <span className="poczta-fullmail__att">
              <Icon name="paperclip" size={12} /> {mail.zalaczniki.length}
            </span>
          )}
          <span className="poczta-fullmail__hint">{t.pocztaFullMailHint}</span>
        </button>
        {/* In the side panel there is little room to read in: the same mail in a window of its own. */}
        {tryb === 'panel' && (
          <button type="button" className="button button-small button-subtle" onClick={() => setPelnyModal(true)}>
            <Icon name="maximize" size={13} /> {t.pocztaFullMailWindow}
          </button>
        )}
        </div>
        {pelnyMail && (
          <div className="poczta-fullmail__body">
            {pelnaTresc}
          </div>
        )}
      </div>
    </>
  ) : null;

  const nowych = liczniki['do-przejrzenia'];
  const wymagajacych = wiadomosci.filter((w) => w.status === 'nowa' && w.ai?.wymagaDzialania).length;
  const facts = [
    statusLine,
    fill(t.pocztaFactTotal, { n: wiadomosci.length }),
    fill(t.pocztaFactAct, { n: wymagajacych }),
  ];
  const kolejka = wiadomosci.filter((w) => pasujeDoFiltra(w, filtr, userEmail)).length;

  /** A row's own work, straight from the list: what the AI proposes and every next step, no need to open the mail. */
  const rowActions = (w: PocztaWiadomosc, karta: PocztaWiadomosc['ai']) => {
    const editable = w.status === 'nowa' || w.status === 'przypisana';
    const closed = w.status === 'zalatwiona' || w.status === 'bez_akcji';
    const wymagaAkcji = !!karta?.wymagaDzialania;
    const prywatna = czyOsobista(w);
    const proposed =
      karta?.proponowanyEmail && editable && !prywatna && !same(w.przypisanyEmail, karta.proponowanyEmail)
        ? karta.proponowanyEmail
        : null;
    const startModal = (open: (v: boolean) => void) => {
      setWybrane(w.id);
      open(true);
    };
    const act = (
      key: string,
      icon: React.ComponentProps<typeof Icon>['name'],
      label: string,
      onClick: () => void,
      variant: '' | 'primary' | 'ai' | 'team' = '',
    ) => (
      <button
        key={key}
        type="button"
        className={`poczta-act${variant ? ` poczta-act--${variant}` : ''}`}
        disabled={busy}
        onClick={onClick}
        data-tip={label}
        aria-label={label}
      >
        <Icon name={icon} size={14} />
        <span className="poczta-act__t">{label}</span>
      </button>
    );
    return (
      <>
        {(!prywatna || proposed) && (
          <div className="poczta-row__assign">
            {proposed &&
              act(
                'ai',
                'sparkles',
                fill(t.pocztaAiProposes, { who: whoLabel(proposed) }),
                () => void assignRow(w, proposed),
                'ai',
              )}
            {!prywatna && whoCell(w)}
          </div>
        )}
        <div className="poczta-row__actions">
          {editable && (
            <>
              {act('task', 'clipboard', t.pocztaCreateTask, () => startModal(setTaskModal), wymagaAkcji || !karta ? 'primary' : '')}
              {act('attach', 'paperclip', t.pocztaAttachTask, () => startModal(setAttachModal))}
              {act('none', 'ban', t.pocztaNoAction, () => void run(() => window.electronAPI.pocztaClose(w.id, 'bez_akcji', w.updatedAt)))}
              {act('done', 'check', t.pocztaDone, () => void run(() => window.electronAPI.pocztaClose(w.id, 'zalatwiona', w.updatedAt)))}
            </>
          )}
          {w.zadanieId != null &&
            act('open-task', 'clipboard', t.pocztaOpenTask, () => void showZadanie(w.zadanieId!))}
          {closed && act('reopen', 'undo', t.pocztaReopen, () => void run(() => window.electronAPI.pocztaReopen(w.id, w.updatedAt)))}
          {w.status === 'kosz' &&
            act('restore', 'undo', t.pocztaBinRestore, () =>
              void run(() => window.electronAPI.pocztaReopen(w.id, w.updatedAt), t.pocztaBinRestored), 'primary')}
          {prywatna && editable && act('move', 'users', t.pocztaMoveToShared, () => startModal(setMoveModal), karta?.dlaZespolu === true ? 'team' : '')}
          <button
            type="button"
            className="ksieg-tool poczta-row__chev"
            onClick={() => openDetail(w.id)}
            aria-label={t.pocztaRowOpen}
            data-tip={t.pocztaRowOpen}
          >
            <Icon name="chevron-right" size={16} />
          </button>
        </div>
      </>
    );
  };

  const renderRow = (w: PocztaWiadomosc) => {
    const open = szczegolyOtwarte && wybrane === w.id;
    const { state, icon } = rowState(w);
    const act = w.status === 'nowa' && !!w.ai?.wymagaDzialania;
    const karta = w.aiStatus === 'gotowe' ? w.ai : null;
    const step = karta?.wymagaDzialania ? (krokiKarty(karta)[0] ?? null) : null;
    const gist = karta
      ? karta.streszczenie || w.temat || t.pocztaNoSubject
      : w.aiStatus === 'blad'
        ? t.pocztaAiErrorShort
        : w.aiStatus === 'oczekuje'
          ? t.pocztaAiPending
          : w.temat || t.pocztaNoSubject;
    return (
      <div key={w.id} className={`ksieg-row ksieg-row--${state}${open ? ' is-open' : ''}`}>
        <div className="ksieg-row__headwrap is-plain">
          <button
            type="button"
            className="ksieg-row__head"
            aria-expanded={open}
            onClick={() => openDetail(w.id)}
            data-tip={t.pocztaRowOpen}
          >
            <span className="ksieg-row__glyph">
              <Icon name={icon} size={17} />
            </span>
            <span className="ksieg-row__id">
              <span className="ksieg-row__name">
                <span className={`ksieg-row__name-text${w.adresNazwa ? '' : ' poczta-row__unknown'}`}>
                  {w.adresNazwa ?? t.pocztaCommunityUnknown}
                </span>
                {karta && prioMaila(w) !== 'normal' && (
                  <span className={`zad-prio zad-prio--${prioMaila(w)} poczta-prio`}>
                    <PriorityMark priorytet={prioMaila(w)} />
                    {prioLabel(t, prioMaila(w))}
                  </span>
                )}
                <span className={`status-badge ksieg-state ksieg-state--${state}`}>{statusLabel(t, w.status)}</span>
                {act && (
                  <span className="ksieg-uwaga-badge">
                    <Icon name="alert-circle" size={11} />
                    {t.pocztaAiRequires}
                  </span>
                )}
                {karta?.oszustwo && (
                  <span className="ksieg-uwaga-badge" data-tip={karta.oszustwoPowod || t.pocztaFraudAdvice}>
                    <Icon name="alert-triangle" size={11} />
                    {t.pocztaFraudBadge}
                  </span>
                )}
                {w.zalaczniki.length > 0 && (
                  <span className="ksieg-files-badge">
                    <Icon name="paperclip" size={11} />
                    {w.zalaczniki.length}
                  </span>
                )}
                {w.adresId != null && ksPokaz(w) && ksiegowanie.karta && (
                  <KsiegowanieChip
                    t={t}
                    locale={locale}
                    monthKey={ksMiesiac(w).monthKey}
                    karta={ksiegowanie.karta(ksMiesiac(w).monthKey, w.adresId)}
                  />
                )}
                {!prywatny && w.skrzynkaKlucz !== POCZTA_WSPOLNA && (
                  <span className="ksieg-bank-badge">
                    <Icon name="shield" size={11} />
                    <span className="ksieg-bank-badge__text">{fill(t.pocztaFromMailbox, { name: w.skrzynkaNazwa ?? '' })}</span>
                  </span>
                )}
                {prywatny && w.status === 'nowa' && karta?.dlaZespolu === true && (
                  <span className="ksieg-bank-badge">
                    <Icon name="users" size={11} />
                    <span className="ksieg-bank-badge__text">{t.pocztaRowTeamYes}</span>
                  </span>
                )}
              </span>
              <span className="poczta-row__problem"><span className="poczta-row__problem-text">{gist}</span></span>
              <span className="poczta-row__next">
                {step && (
                  <>
                    <Icon name="arrow-right" size={13} />
                    <span>{step}</span>
                  </>
                )}
              </span>
              <span className="ksieg-row__sub">
                {senderLabel(w)} · {w.temat || t.pocztaNoSubject} · {when(w.dataWiadomosci)}
              </span>
            </span>
          </button>
        </div>
        <div className="ksieg-row__cta poczta-row__cta">{rowActions(w, karta)}</div>
      </div>
    );
  };

  /** The details of the selected mail — the same content in the docked panel and in the window. */
  const detailBody = mail ? szczegoly : <Loader />;
  const detailTitle = mail?.temat || t.pocztaNoSubject;
  const detailSubtitle = mail ? `${senderLabel(mail)} · ${when(mail.dataWiadomosci)}` : undefined;

  const podmodale = (
    <>
      {zadaniePodglad && (
        <ZadaniePreviewModal
          key={zadaniePodglad.id}
          language={language}
          zadanie={zadaniePodglad}
          users={users}
          userEmail={userEmail ?? ''}
          onCommentsChange={() => {}}
          // Editing is the board's job: only this button leaves Poczta.
          onEdit={() => {
            const id = zadaniePodglad.id;
            setZadaniePodglad(null);
            onOpenZadanie?.(id);
          }}
          onClose={() => setZadaniePodglad(null)}
          bezOkna={pelnyModal}
        />
      )}
      {pelnyModal && mail && (
        <div className="modal-overlay" onClick={() => setPelnyModal(false)}>
          <div className="modal modal--poczta-detail" onClick={(e) => e.stopPropagation()}>
            <ModalDismiss onClose={() => setPelnyModal(false)} ariaLabel={t.close} />
            <ModalHeader icon="mail" title={detailTitle} subtitle={t.pocztaFullMail} />
            <div className="modal-body poczta-detail">
              <div className="poczta-fullmail__body">{pelnaTresc}</div>
            </div>
          </div>
        </div>
      )}
      {taskModal && mail && (
        <CreateTaskModal
          t={t}
          mail={mail}
          userEmail={userEmail}
          personOptions={personOptions}
          zrodloDostepne={zrodloDostepne}
          onClose={() => setTaskModal(false)}
          onCreate={async (input, names) => {
            try {
              await window.electronAPI.pocztaCreateTask(mail.id, input, mail.updatedAt, names);
              setTaskModal(false);
              notify.success(t.pocztaTaskCreated);
              await reload();
            } catch (err) {
              if (isIpcError(err, 'pocztaConflict') || isIpcError(err, 'pocztaGone')) {
                setTaskModal(false);
                await reload();
              }
              notify.error(ipcErrorMessage(err, ''));
            }
          }}
        />
      )}
      {moveModal && mail && (
        <MoveModal t={t} mail={mail} busy={busy} onClose={() => setMoveModal(false)} onMove={() => void moveToShared()} />
      )}
      {attachModal && mail && (
        <AttachModal
          t={t}
          onClose={() => setAttachModal(false)}
          onAttach={async (zadanieId) => {
            try {
              await window.electronAPI.pocztaAttachToTask(mail.id, zadanieId, mail.updatedAt);
              setAttachModal(false);
              notify.success(t.pocztaTaskAttached);
              await reload();
            } catch (err) {
              if (isIpcError(err, 'pocztaConflict') || isIpcError(err, 'pocztaGone')) {
                setAttachModal(false);
                await reload();
              }
              notify.error(ipcErrorMessage(err, ''));
            }
          }}
        />
      )}
    </>
  );

  if (focusId !== undefined) {
    return (
      <>
        <div className="modal-overlay" onClick={closeDetail}>
          <div className="modal modal--poczta-detail" onClick={(e) => e.stopPropagation()}>
            <ModalDismiss onClose={closeDetail} ariaLabel={t.close} />
            <ModalHeader icon="mail" title={detailTitle} subtitle={detailSubtitle} />
            <div className="modal-body poczta-detail">{detailBody}</div>
          </div>
        </div>
        {podmodale}
      </>
    );
  }

  return (
    <div className={`poczta-shell${szczegolyOtwarte && tryb === 'panel' ? ' poczta-shell--panel' : ''}`}>
    <div className={`content-body poczta${prywatny ? ' poczta--private' : ''}`}>
      <header className="ksieg-hero" style={{ ['--month-accent' as string]: 'var(--poczta-private)' }}>
        <div className="ksieg-hero__art">
          <MailIllustration />
        </div>

        <div className="ksieg-hero__id">
          <span className="ksieg-hero__eyebrow">
            <Icon name={prywatny ? 'shield' : 'mail'} size={13} /> {t.poczta}
            {' · '}
            {prywatny ? fill(t.pocztaScopeMine, { name: zakladka?.nazwa ?? '' }) : t.pocztaScopeShared}
          </span>
          <h1 className="ksieg-hero__month">
            {nowych}
            <span>{t.pocztaHeroUnit}</span>
          </h1>
          <p className="ksieg-hero__facts">{facts.join(' · ')}</p>
        </div>

        <div className="ksieg-hero__nav">
          <button type="button" className="poczta-scan" onClick={scanNow} disabled={scanDisabled}>
            <Icon name={skanuje ? 'loader' : 'refresh'} size={14} className={skanuje ? 'icon-spin' : undefined} />{' '}
            {skanuje ? t.pocztaScanning : t.pocztaScanNow}
          </button>
        </div>

        {zakladki.length > 0 && (
          <div className="ksieg-hero__progress poczta-scope" role="tablist" aria-label={t.pocztaScopeSwitch}>
            <button
              role="tab"
              aria-selected={!prywatny}
              className={`poczta-scope__tab${!prywatny ? ' is-active' : ''}`}
              onClick={() => switchTo(POCZTA_WSPOLNA)}
            >
              <Icon name="users" size={15} /> {t.pocztaScopeShared}
              {(oczekujace.get(POCZTA_WSPOLNA) ?? 0) > 0 && (
                <span className="poczta-scope__count">{oczekujace.get(POCZTA_WSPOLNA)}</span>
              )}
            </button>
            {zakladki.map((z) => (
              <button
                key={z.klucz}
                role="tab"
                aria-selected={zakres === z.klucz}
                className={`poczta-scope__tab poczta-scope__tab--private${zakres === z.klucz ? ' is-active' : ''}`}
                onClick={() => switchTo(z.klucz)}
              >
                <Icon name="shield" size={15} /> {fill(t.pocztaScopeMine, { name: z.nazwa })}
                {(oczekujace.get(z.klucz) ?? 0) > 0 && (
                  <span className="poczta-scope__count">{oczekujace.get(z.klucz)}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </header>

      {notice && (
        <div className="callout" role="status">
          <Icon name="info" size={16} />
          <div className="callout__body">{notice}</div>
        </div>
      )}
      {backlog && (
        <div className="callout" role="status">
          <Icon name="clock" size={16} />
          <div className="callout__body">
            {fill(t.pocztaBacklog, { done: skan.postepZrobione, total: skan.postepRazem })}
          </div>
        </div>
      )}
      {skan?.ostatniBlad && (
        <div className="callout callout--danger" role="status">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">{fill(t.pocztaLastError, { error: skan.ostatniBlad })}</div>
        </div>
      )}

      {prywatny && (
        <div className="poczta-scope-note poczta-scope-note--private" role="status">
          <Icon name="shield" size={15} />
          <span>{fill(t.pocztaScopePrivateNote, { name: zakladka?.nazwa ?? '' })}</span>
        </div>
      )}

      {/* The queues — each one a filter with its count, the first one the whole mailbox. */}
      <div className="ksieg-tiles" role="tablist" aria-label={t.poczta}>
        {filtry.map((f) => {
          const look = tileLook(t, f);
          return (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filtr === f}
              className={`ksieg-tile ksieg-tile--${look.tone}${filtr === f ? ' is-active' : ''}`}
              onClick={() => setFiltr(f)}
            >
              <span className="ksieg-tile__icon">
                <Icon name={look.icon} size={16} />
              </span>
              <span className="ksieg-tile__value">{liczniki[f]}</span>
              <span className="ksieg-tile__label">{filtrLabel(t, f)}</span>
              <span className="ksieg-tile__hint">{look.hint}</span>
            </button>
          );
        })}
      </div>

      <div className="ksieg-toolbar">
        <div className="ksieg-search">
          <Icon name="search" size={15} />
          <input
            type="text"
            value={szukaj}
            onChange={(e) => setSzukaj(e.target.value)}
            placeholder={t.pocztaSearch}
            aria-label={t.pocztaSearch}
          />
          {szukaj.trim().length > 0 && (
            <button type="button" onClick={() => setSzukaj('')} data-tip={t.close} aria-label={t.close}>
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
        <span className="ksieg-toolbar__count">{fill(t.pocztaShown, { shown: widoczne.length, total: kolejka })}</span>
        {/* Priority — the same chips, colours and counts as the task board's filter. */}
        <div className="zad-seg" role="group" aria-label={t.zadFilterGroupPrio}>
          {(['all', ...ZADANIE_PRIORYTETY] as const).map((p) => (
            <button
              key={p}
              type="button"
              className={`zad-seg__btn${prioFiltr === p ? ' is-active' : ''}${p !== 'all' && liczniPrio[p] === 0 ? ' is-empty' : ''}`}
              aria-pressed={prioFiltr === p}
              onClick={() => setPrioFiltr(p === 'all' || prioFiltr === p ? 'all' : p)}
            >
              {p !== 'all' && <span className={`zad-prio-dot zad-prio-dot--${p}`} aria-hidden="true" />}
              {p === 'all' ? t.zadFilterAll : prioLabel(t, p)}
              {p !== 'all' && <span className="zad-seg__count">{liczniPrio[p]}</span>}
            </button>
          ))}
        </div>
        {filtr === 'spam' && liczniki.spam > 0 && (
          <button type="button" className="button button-small button-danger" disabled={busy} onClick={deleteSpam}>
            <Icon name="trash" size={14} /> {t.pocztaSpamDeleteAll} ({liczniki.spam})
          </button>
        )}
        <Select
          value={sort}
          size="sm"
          options={[
            { value: 'recent', label: t.pocztaSortRecent },
            { value: 'action', label: t.pocztaSortAction },
            { value: 'community', label: t.pocztaSortCommunity },
          ]}
          onChange={(value) => setSort(value as PocztaSort)}
          className="ksieg-toolbar__sort"
        />
        {/* Where a mail's details open — each person's own choice. */}
        <Select
          value={tryb}
          size="sm"
          options={[
            { value: 'panel', label: t.pocztaDetailModePanel },
            { value: 'modal', label: t.pocztaDetailModeModal },
          ]}
          onChange={(value) => changeTryb(value as DetailMode)}
          className="ksieg-toolbar__sort"
          ariaLabel={t.pocztaDetailMode}
        />
        {/* Kto: whose mails — the owner's view of what everybody has taken. */}
        {!prywatny && (
          <SearchableSelect
            size="sm"
            overlay
            className={`ksieg-toolbar__who${whoFilter === 'all' ? '' : ' is-active'}`}
            menuMinWidth={240}
            value={whoFilter}
            options={[
              { value: 'all', label: t.ksWhoAll },
              { value: 'mine', label: t.ksWhoMine },
              { value: 'none', label: t.ksWhoNone },
              ...personOptions.map((o) => ({ ...o, value: `p:${o.value}` })),
            ]}
            onChange={(value) => setWhoFilter(value as WhoFilter)}
            searchPlaceholder={t.zadSearchPerson}
            emptyText={t.zadNoPersonFound}
            ariaLabel={t.pocztaWhoLabel}
          />
        )}
      </div>

      {widoczne.length === 0 ? (
        <div className="ksieg-empty">
          <Icon name="mail" size={28} />
          {t.pocztaEmpty}
        </div>
      ) : (
        <div className="ksieg-rows poczta-rows">{widoczne.map(renderRow)}</div>
      )}

      {szczegolyOtwarte && tryb === 'modal' && (
        <div className="modal-overlay" onClick={closeDetail}>
          <div className="modal modal--poczta-detail" onClick={(e) => e.stopPropagation()}>
            <ModalDismiss onClose={closeDetail} ariaLabel={t.close} />
            <ModalHeader icon="mail" title={detailTitle} subtitle={detailSubtitle} />
            <div className="modal-body poczta-detail">{detailBody}</div>
          </div>
        </div>
      )}
      {podmodale}
    </div>
    {szczegolyOtwarte && tryb === 'panel' && (
      <aside className="poczta-panel" aria-label={t.pocztaDetailTitle}>
        <header className="poczta-panel__head">
          <div className="poczta-panel__titles">
            <strong>{detailTitle}</strong>
            {detailSubtitle && <span>{detailSubtitle}</span>}
          </div>
          <button type="button" className="ksieg-tool" onClick={closeDetail} aria-label={t.close} data-tip={t.close}>
            <Icon name="x" size={16} />
          </button>
        </header>
        <div className="poczta-panel__body poczta-detail">{detailBody}</div>
      </aside>
    )}
    </div>
  );
};

/* ------------------------------ AI card ------------------------------ */

/** What the AI made of the mail: the problem in a sentence, how sure it is, and what kind of matter it is. */
export const AiCard: React.FC<{
  t: T;
  mail: PocztaWiadomoscSzczegoly;
  prywatna: boolean;
  busy: boolean;
  onMove?: () => void;
  onRetry: () => void;
}> = ({ t, mail, prywatna, busy, onMove, onRetry }) => {
  const ai = mail.ai;
  const confidence = (v: 'wysoka' | 'srednia' | 'niska') =>
    v === 'wysoka' ? t.pocztaAiConfHigh : v === 'niska' ? t.pocztaAiConfLow : t.pocztaAiConfMedium;

  return (
    <div className="poczta-ai-wrap">
      {mail.aiStatus === 'gotowe' && ai?.oszustwo && (
        <div className="poczta-fraud" role="note">
          <Icon name="alert-triangle" size={15} />
          <div>
            <strong>{t.pocztaFraudTitle}</strong>
            {ai.oszustwoPowod && <p>{ai.oszustwoPowod}</p>}
            <p>{t.pocztaFraudAdvice}</p>
          </div>
        </div>
      )}
      {mail.aiStatus === 'gotowe' && ai && (
        <section className="poczta-ai-verdict">
        <div className="poczta-ai__chips">
          <span className={`poczta-tag ${ai.wymagaDzialania ? 'poczta-tag--act' : ''}`}>
            {ai.wymagaDzialania ? t.pocztaAiRequires : t.pocztaAiNoActionNeeded}
          </span>
          {ai.kategoria && <span className="poczta-tag">{ai.kategoria}</span>}
          {ai.priorytet && ai.priorytet !== 'normal' && (
            <span className={`zad-prio zad-prio--${ai.priorytet} poczta-prio`}>
              <PriorityMark priorytet={ai.priorytet} />
              {prioLabel(t, ai.priorytet)}
            </span>
          )}
          {ai.termin && (
            <span className="poczta-tag">
              {t.pocztaAiDeadline}: {ai.termin}
            </span>
          )}
          <span className="poczta-ai__conf">{fill(t.pocztaAiConfidence, { value: confidence(ai.pewnosc) })}</span>
          {mail.maTresc && mail.status !== 'kosz' && (
            <button className="button button-small button-subtle" onClick={onRetry} disabled={busy} data-tip={t.pocztaAiRetryHint}>
              <Icon name="refresh" size={13} /> {t.pocztaAiRetry}
            </button>
          )}
        </div>
        {ai.uzasadnienie && prywatna && (
          <p className="poczta-ai__why">
            <span className="poczta-ai__label">{t.pocztaAiWhy}:</span> {ai.uzasadnienie}
          </p>
        )}
        </section>
      )}
    <section className="poczta-ai">
      <span className="poczta-section-label">
        <Icon name="sparkles" size={13} /> {t.pocztaProblem}
      </span>
      {mail.aiStatus === 'pominieta' && <p className="poczta-ai__note">{t.pocztaAiSkipped}</p>}
      {mail.aiStatus === 'oczekuje' && <p className="poczta-ai__note">{t.pocztaAiPending}</p>}
      {mail.aiStatus === 'blad' && (
        <div className="poczta-ai__note">
          {fill(t.pocztaAiError, { error: mail.aiBlad ?? '' })}{' '}
          <button className="button button-small button-subtle" onClick={onRetry} disabled={busy}>
            <Icon name="refresh" size={13} /> {t.pocztaAiRetry}
          </button>
        </div>
      )}
      {mail.aiStatus === 'gotowe' && ai && (
        <>
          <p className="poczta-ai__summary">{ai.streszczenie || mail.temat || t.pocztaNoSubject}</p>
          {prywatna && ai.dlaZespolu !== undefined && (
            <div className={`poczta-ai__team poczta-ai__team--${ai.dlaZespolu ? 'yes' : 'no'}`}>
              <div className="poczta-ai__team-head">
                <span className="poczta-ai__label">{t.pocztaAiTeamLabel}</span>
                <span className={`poczta-tag ${ai.dlaZespolu ? 'poczta-tag--team' : 'poczta-tag--private'}`}>
                  {ai.dlaZespolu ? t.pocztaAiTeamYes : t.pocztaAiTeamNo}
                </span>
                {ai.dlaZespolu && onMove && (
                  <button className="button button-small poczta-move-btn is-suggested" onClick={onMove} disabled={busy}>
                    <Icon name="users" size={13} /> {t.pocztaMoveToShared}
                  </button>
                )}
              </div>
              {ai.dlaZespoluPowod && <p className="poczta-ai__note">{ai.dlaZespoluPowod}</p>}
            </div>
          )}
        </>
      )}
    </section>
    </div>
  );
};

/* ------------------------------- Body ------------------------------- */

const MAIL_CSP =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'\">";
const MAIL_FRAME_STYLE =
  '<style>body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1c1c1e;background:#fff;margin:12px;word-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}a{color:#0a58ca}</style>';

export const MailBody: React.FC<{ t: T; mail: PocztaWiadomoscSzczegoly; zrodloDostepne: boolean }> = ({ t, mail, zrodloDostepne }) => {
  const notify = useNotify();
  // Keyed by `mail.id` where it is used: a new mail starts with a fresh state.
  const [original, setOriginal] = useState<PocztaOryginalWynik | 'loading' | null>(null);

  if (!mail.maTresc) {
    return <div className="poczta-body poczta-body--gone">{fill(t.pocztaBodyGone, { days: POCZTA_RETENCJA_DNI })}</div>;
  }

  const showOriginal = async () => {
    setOriginal('loading');
    try {
      setOriginal(await window.electronAPI.pocztaOriginal(mail.id));
    } catch (err) {
      setOriginal(null);
      notify.error(ipcErrorMessage(err, ''));
    }
  };

  const html = original && original !== 'loading' && original.ok ? original.html : null;
  const srcDoc = html ? `<!doctype html><html><head>${MAIL_CSP}${MAIL_FRAME_STYLE}</head><body>${sanitizeMailHtml(html)}</body></html>` : null;

  return (
    <div className="poczta-body">
      <div className="poczta-body__bar">
        {!zrodloDostepne ? (
          <span className="poczta-body__note">{fill(t.pocztaSourceLocalOnly, { name: mail.skrzynkaNazwa ?? '' })}</span>
        ) : original === null ? (
          <button className="button button-small button-subtle" onClick={showOriginal}>
            <Icon name="eye" size={13} /> {t.pocztaShowOriginal}
          </button>
        ) : (
          <button className="button button-small button-subtle" onClick={() => setOriginal(null)} disabled={original === 'loading'}>
            <Icon name="align-left" size={13} /> {t.pocztaShowText}
          </button>
        )}
      </div>
      {original === 'loading' && <p className="poczta-body__note">{t.pocztaOriginalLoading}</p>}
      {original && original !== 'loading' && !original.ok && (
        <p className="poczta-body__note poczta-body__note--error">
          {fill(t.pocztaOriginalFailed, { error: original.blad })}
        </p>
      )}
      {original && original !== 'loading' && original.ok && !html && (
        <p className="poczta-body__note">{t.pocztaOriginalNoHtml}</p>
      )}
      {srcDoc ? (
        <>
          <p className="poczta-body__note">{t.pocztaOriginalHint}</p>
          <iframe className="poczta-frame" title={mail.temat} sandbox="" srcDoc={srcDoc} />
        </>
      ) : (
        <pre className="poczta-text">{original && original !== 'loading' && original.ok ? original.tekst : mail.trescTekst}</pre>
      )}
    </div>
  );
};

const ThreadItem: React.FC<{ w: PocztaWiadomoscSzczegoly; when: (iso: string) => string }> = ({ w, when }) => (
  <div className="poczta-thread__item">
    <div className="poczta-thread__head">
      <strong>{senderLabel(w)}</strong> · {when(w.dataWiadomosci)}
    </div>
    <pre className="poczta-text">{w.trescTekst ?? ''}</pre>
  </div>
);

/* --------------------------- Create a task --------------------------- */

const CreateTaskModal: React.FC<{
  t: T;
  mail: PocztaWiadomoscSzczegoly;
  userEmail: string;
  personOptions: { value: string; label: string; hint?: string }[];
  zrodloDostepne: boolean;
  onClose: () => void;
  onCreate: (input: ZadanieInput, attachmentNames: string[]) => Promise<void>;
}> = ({ t, mail, userEmail, personOptions, zrodloDostepne, onClose, onCreate }) => {
  const ai = mail.ai;
  const [tytul, setTytul] = useState(ai?.tytulZadania || mail.temat || '');
  const [opis, setOpis] = useState(() => {
    const od = mail.odNazwa ? `${mail.odNazwa} <${mail.odEmail}>` : mail.odEmail;
    const body = ai?.opisZadania || ai?.streszczenie || '';
    return `${body}${body ? '\n\n' : ''}${t.pocztaFrom}: ${od}\n${mail.temat}`.trim();
  });
  const [email, setEmail] = useState(mail.przypisanyEmail ?? ai?.proponowanyEmail ?? '');
  const [termin, setTermin] = useState(ai?.termin ?? '');
  const [priorytet, setPriorytet] = useState<ZadaniePriorytet>(ai?.priorytet ?? 'normal');
  const [pliki, setPliki] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!tytul.trim()) return;
    setSaving(true);
    try {
      await onCreate(
        {
          tytul: tytul.trim(),
          opis: opis.trim(),
          status: 'todo',
          priorytet,
          przypisanyEmail: email || null,
          termin: termin || null,
          zalaczniki: [],
          spotkanieId: null,
        },
        [...pliki],
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--lg" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader icon="clipboard" title={t.pocztaTaskModalTitle} subtitle={t.pocztaTaskModalSubtitle} />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="clipboard" title={t.zadSectionTask} description={t.zadSectionTaskDesc}>
            <FormField label={t.zadFieldTitle} htmlFor="poczta-task-title" required>
              <input
                id="poczta-task-title"
                type="text"
                value={tytul}
                onChange={(e) => setTytul(e.target.value)}
                autoFocus
              />
            </FormField>
            <FormField label={t.zadFieldDescription} htmlFor="poczta-task-desc">
              <textarea id="poczta-task-desc" rows={6} value={opis} onChange={(e) => setOpis(e.target.value)} />
            </FormField>
            <FormRow>
              <FormField
                label={t.zadFieldAssignee}
                action={
                  !same(email, userEmail) ? (
                    <button type="button" className="button button-small button-subtle" onClick={() => setEmail(userEmail)}>
                      <Icon name="user-plus" size={13} /> {t.zadAssignToMeShort}
                    </button>
                  ) : undefined
                }
              >
                <SearchableSelect
                  value={email}
                  options={personOptions}
                  onChange={setEmail}
                  placeholder={t.zadUnassigned}
                  searchPlaceholder={t.zadSearchPerson}
                  emptyText={t.zadNoPersonFound}
                  ariaLabel={t.zadFieldAssignee}
                  overlay
                />
              </FormField>
              <FormField label={t.zadFieldDue} htmlFor="poczta-task-due">
                <input id="poczta-task-due" type="date" value={termin} onChange={(e) => setTermin(e.target.value)} />
              </FormField>
            </FormRow>
            <FormField label={t.zadFieldPriority}>
              <div className="zad-seg" role="radiogroup" aria-label={t.zadFieldPriority}>
                {ZADANIE_PRIORYTETY.map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={priorytet === p}
                    className={`zad-seg__btn${priorytet === p ? ' is-active' : ''}`}
                    onClick={() => setPriorytet(p)}
                  >
                    <span className={`zad-prio-dot zad-prio-dot--${p}`} aria-hidden="true" />
                    {prioLabel(t, p)}
                  </button>
                ))}
              </div>
            </FormField>
          </FormSection>
          <FormSection icon="paperclip" title={t.pocztaTaskFilesTitle} description={t.pocztaTaskFilesDesc}>
            {mail.zalaczniki.length === 0 ? (
              <p className="poczta-ai__note">{t.pocztaTaskFilesNone}</p>
            ) : !zrodloDostepne ? (
              <p className="poczta-ai__note">{fill(t.pocztaSourceLocalOnly, { name: mail.skrzynkaNazwa ?? '' })}</p>
            ) : (
              <ul className="poczta-pick">
                {mail.zalaczniki.map((z) => (
                  <li key={z.nazwa}>
                    <label>
                      <input
                        type="checkbox"
                        checked={pliki.has(z.nazwa)}
                        onChange={() =>
                          setPliki((prev) => {
                            const next = new Set(prev);
                            if (next.has(z.nazwa)) next.delete(z.nazwa);
                            else next.add(z.nazwa);
                            return next;
                          })
                        }
                      />{' '}
                      {z.nazwa} <span className="poczta-attachments__size">{formatBytes(z.rozmiar)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </FormSection>
        </div>
        <ModalFooter
          note={<RequiredNote label={t.formRequiredNote} />}
          onCancel={onClose}
          cancelLabel={t.cancel}
          onSubmit={submit}
          submitLabel={t.zadAdd}
          submitIcon="plus"
          submitDisabled={!tytul.trim()}
          submitTitle={t.zadTitleRequired}
          busy={saving}
        />
      </div>
    </div>
  );
};

/* ------------------------ Attach to a task ------------------------ */

const AttachModal: React.FC<{
  t: T;
  onClose: () => void;
  onAttach: (zadanieId: number) => Promise<void>;
}> = ({ t, onClose, onAttach }) => {
  const [zadania, setZadania] = useState<Zadanie[] | null>(null);
  const [wybor, setWybor] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void window.electronAPI
      .getZadania()
      .then((list) => setZadania(list.filter((z) => !z.zarchiwizowane && z.status !== 'done')))
      .catch(() => setZadania([]));
  }, []);

  const options = useMemo(
    () => (zadania ?? []).map((z) => ({ value: String(z.id), label: `${numerZadania(z.id)} ${z.tytul}` })),
    [zadania],
  );

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader icon="paperclip" title={t.pocztaAttachModalTitle} subtitle={t.pocztaAttachModalHint} />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="clipboard" title={t.pocztaAttachPick}>
            {zadania === null ? (
              <Loader />
            ) : (
              <FormField label={t.pocztaAttachPick} required>
                <SearchableSelect
                  value={wybor}
                  options={options}
                  onChange={setWybor}
                  placeholder={t.pocztaAttachPickPlaceholder}
                  searchPlaceholder={t.pocztaAttachSearch}
                  emptyText={t.pocztaAttachNone}
                  ariaLabel={t.pocztaAttachPick}
                  overlay
                />
              </FormField>
            )}
          </FormSection>
        </div>
        <ModalFooter
          onCancel={onClose}
          cancelLabel={t.cancel}
          onSubmit={async () => {
            if (!wybor) return;
            setSaving(true);
            try {
              await onAttach(Number(wybor));
            } finally {
              setSaving(false);
            }
          }}
          submitLabel={t.pocztaAttachSubmit}
          submitIcon="check"
          submitDisabled={!wybor}
          submitTitle={t.pocztaAttachPickPlaceholder}
          busy={saving}
        />
      </div>
    </div>
  );
};

/* ------------------------ Move to the shared view ------------------------ */

const MoveModal: React.FC<{
  t: T;
  mail: PocztaWiadomoscSzczegoly;
  busy: boolean;
  onClose: () => void;
  onMove: () => void;
}> = ({ t, mail, busy, onClose, onMove }) => {
  const ai = mail.ai;
  const verdict = ai?.dlaZespolu;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader icon="users" title={t.pocztaMoveTitle} subtitle={t.pocztaMoveSubtitle} />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="mail" title={mail.temat || t.pocztaNoSubject} description={senderLabel(mail)}>
            <div className={`callout${verdict === false ? ' callout--warning' : ''}`} role="status">
              <Icon name={verdict === false ? 'alert-triangle' : 'sparkles'} size={16} />
              <div className="callout__body">
                <strong>
                  {verdict === true ? t.pocztaMoveAiYes : verdict === false ? t.pocztaMoveAiNo : t.pocztaMoveAiNone}
                </strong>
                {ai?.dlaZespoluPowod && <div>{ai.dlaZespoluPowod}</div>}
                <div className="poczta-ai__note">{t.pocztaMoveAiDesc}</div>
              </div>
            </div>
          </FormSection>
          <FormSection icon="alert-triangle" title={t.pocztaMoveWhatTitle} description={t.pocztaMoveWhatDesc}>
            <ul className="poczta-move-list">
              <li>{t.pocztaMoveBullet1}</li>
              <li>{t.pocztaMoveBullet2}</li>
              <li>{t.pocztaMoveBullet3}</li>
            </ul>
          </FormSection>
        </div>
        <ModalFooter
          onCancel={onClose}
          cancelLabel={t.cancel}
          onSubmit={onMove}
          submitLabel={t.pocztaMoveSubmit}
          submitIcon="users"
          submitTone={verdict === false ? 'danger' : 'success'}
          busy={busy}
        />
      </div>
    </div>
  );
};

export default Poczta;
