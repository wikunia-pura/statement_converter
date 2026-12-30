import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { comparePeople, greetingName, personColor, personLabel } from '../../shared/app-users';
import { opisDashboardu } from '../../shared/asystent/ekran-dashboardu';
import { isBookingFinished, monthLabel, type BookingFilter } from '../../shared/bookings';
import { isTerminWstepny, toDayKey } from '../../shared/calendar';
import { czyOsobista, type PocztaWiadomosc } from '../../shared/poczta';
import { licznikiStatusow } from '../../shared/przeglady';
import {
  PULPIT_DOM_MIESIECY_WSTECZ,
  STANY_KSIEGOWANIA,
  doZrobieniaMiesiaca,
  PULPIT_GRUPY,
  normalizujWidzety,
  isZadanieUtkniete,
  bezUkrytychWidzetow,
  itemyOsoby,
  liczniki as policzLiczniki,
  licznikiZespolu,
  osobaKlucz,
  osobaPoczty,
  sortKsiegowaniaPulpitu,
  stanKsiegowania,
  stanMiesiaca,
  wymagaUwagi,
  type PulpitGrupa,
  type PulpitItem,
  type PulpitKsiegowanie,
  type PulpitLiczniki,
  type PulpitWidzet,
  type PulpitWidzetyUstawienia,
  type StanKsiegowania,
  wierszeWidzetow,
} from '../../shared/pulpit';
import type { AppUser, NotificationTarget, Spotkanie, Zadanie, ZadaniePatch, ZadanieStatus } from '../../shared/types';
import { dayKey, dueBucket, formatDayKey } from '../../shared/zadania';
import NumerZadania from '../zadania/NumerZadania';
import { naSkonwertowano } from '../konwersja/zdarzenia';
import { useStableCallback } from '../hooks/useStableCallback';
import { useAsystentEkran } from '../asystent/AsystentContext';
import Icon, { type IconName } from '../components/Icon';
import Loader from '../components/Loader';
import { useNotify } from '../components/Notifications';
import OverflowMenu, { type OverflowMenuItem } from '../components/OverflowMenu';
import SearchableSelect from '../components/SearchableSelect';
import { ipcErrorMessage } from '../ipcError';
import { confirmOverlaps } from '../overlapWarning';
import { translations, type Language } from '../translations';
import type { PulpitOkno } from './PulpitOkna';
import PulpitPowiadomienia from './PulpitPowiadomienia';
import { usePulpitDane, type PulpitDane } from './usePulpitDane';
import TableScroll from '../components/TableScroll';
import './pulpit.css';

const PulpitOkna = lazy(() => import('./PulpitOkna'));

type T = (typeof translations)['pl'];

interface Props {
  language: Language;
  userEmail: string;
  /** A notification that goes elsewhere (Poczta, Księgowania) — App's navigation. */
  onOpenTarget: (target: NotificationTarget) => void;
  /** Konwerter → Księgowania on a month, searched for one community (or none), on a filter tile when given. */
  onShowKsiegowanie: (monthKey: string, nazwa: string | null, filter?: BookingFilter) => void;
  onOpenZadania: () => void;
  onOpenKalendarz: () => void;
  onOpenPoczta: () => void;
  /** Przeglądy on a kind's tab, on one community when given. */
  onOpenPrzeglady: (typId: number | null, adres?: { id: number; nazwa: string }) => void;
}

// ---- Things remembered on this computer --------------------------------------

type Tryb = 'moje' | 'zespol';
const TRYB_KEY = 'pulpit.tryb.v1';
const WIDZETY_KEY = 'pulpit.widzety.v1';

function czytajWidzety(): PulpitWidzetyUstawienia {
  try {
    return normalizujWidzety(JSON.parse(localStorage.getItem(WIDZETY_KEY) ?? 'null'));
  } catch {
    return normalizujWidzety(null);
  }
}

// ---- The counter tiles and what clicking one narrows the list to -------------

type FiltrId = 'dom_zalegle' | 'zadania_po_terminie' | 'utkniete' | 'spotkania' | 'materialy' | 'poczta' | 'przeglady';

/** The widget each filter tile belongs to: a widget turned off takes its tiles off the row too. */
const WIDZET_FILTRA: Record<FiltrId, PulpitWidzet> = {
  dom_zalegle: 'ksiegowania',
  zadania_po_terminie: 'zadania',
  utkniete: 'zadania',
  spotkania: 'kalendarz',
  materialy: 'kalendarz',
  poczta: 'poczta',
  przeglady: 'przeglady',
};

function pasujeDoFiltra(i: PulpitItem, f: FiltrId, d: PulpitDane, dzis: string): boolean {
  switch (f) {
    case 'dom_zalegle':
      return i.rodzaj === 'dom';
    case 'zadania_po_terminie':
      return i.rodzaj === 'zadanie' && i.grupa === 'po_terminie';
    case 'utkniete':
      return i.rodzaj === 'zadanie' && isZadanieUtkniete(i.zadanie, d.ustawienia, d.teraz);
    case 'spotkania':
      return i.rodzaj === 'spotkanie' && toDayKey(i.spotkanie.startsAt) === dzis;
    case 'materialy':
      return i.rodzaj === 'spotkanie' && i.powod === 'materialy';
    case 'poczta':
      return i.rodzaj === 'poczta';
    case 'przeglady':
      return i.rodzaj === 'przeglad' && i.grupa === 'po_terminie';
  }
}

// ---- Small shared bits -----------------------------------------------------------

const fill = (s: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(String(v)), s);

const STATUSY: { id: ZadanieStatus; icon: IconName; label: (t: T) => string; badge: string }[] = [
  { id: 'todo', icon: 'clipboard', label: (t) => t.zadColTodo, badge: 'status-neutral' },
  { id: 'in_progress', icon: 'clock', label: (t) => t.zadColInProgress, badge: 'status-info' },
  { id: 'done', icon: 'check-circle', label: (t) => t.zadColDone, badge: 'status-success' },
];

const OsobaChip: React.FC<{ email: string; users: AppUser[]; t: T }> = ({ email, users, t }) => {
  if (!email) return <span className="pulpit-osoba pulpit-osoba--nikt">{t.pulBezOsoby}</span>;
  const u = users.find((x) => osobaKlucz(x.email) === email) ?? { email };
  return (
    <span className="pulpit-osoba">
      <span className="pulpit-osoba__dot" style={{ background: personColor(u) }} aria-hidden="true" />
      {personLabel(u)}
    </span>
  );
};

/** The person's coloured ball next to the picker that holds their name — as on a task card and a Księgowania row. */
const Kto: React.FC<{ email: string | null; users: AppUser[]; children: React.ReactNode }> = ({ email, users, children }) => {
  const u = email ? (users.find((x) => osobaKlucz(x.email) === osobaKlucz(email)) ?? { email }) : null;
  return (
    <span className="pulpit-kto">
      <span
        className={`zad-avatar${u ? '' : ' zad-avatar--none'}`}
        style={u ? { ['--avatar' as string]: personColor(u) } : undefined}
        aria-hidden="true"
      />
      {children}
    </span>
  );
};

/** The task's deadline as a badge that opens the date picker — the board's badge, small. */
const TerminBadge: React.FC<{ zadanie: Zadanie; dzis: string; language: Language; t: T; onChange: (v: string | null) => void }> = ({
  zadanie: z,
  dzis,
  language,
  t,
  onChange,
}) => {
  const input = useRef<HTMLInputElement>(null);
  const bucket = dueBucket(z.termin, dzis);
  const open = () => {
    try {
      input.current?.showPicker();
    } catch {
      input.current?.focus();
    }
  };
  return (
    <span className="zad-due-wrap">
      <button
        type="button"
        className={`zad-due zad-due--button zad-due--${!z.termin ? 'ghost' : (bucket ?? 'upcoming')}`}
        data-tip={!z.termin ? t.zadAddDue : bucket === 'overdue' ? `${t.zadDueOverdue} — ${t.zadChangeDue}` : t.zadChangeDue}
        onClick={open}
      >
        <Icon name="calendar" size={12} />
        {!z.termin ? t.zadAddDue : bucket === 'today' ? t.zadDueToday : formatDayKey(z.termin, language === 'en' ? 'en' : 'pl')}
      </button>
      <input
        ref={input}
        type="date"
        className="zad-due-native"
        value={z.termin ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        tabIndex={-1}
        aria-hidden="true"
      />
    </span>
  );
};

// ---- The view ----------------------------------------------------------------------

const Pulpit: React.FC<Props> = ({
  language,
  userEmail,
  onOpenTarget,
  onShowKsiegowanie,
  onOpenZadania,
  onOpenKalendarz,
  onOpenPoczta,
  onOpenPrzeglady,
}) => {
  const t = translations[language];
  const locale = language === 'en' ? 'en-GB' : 'pl-PL';
  const notify = useNotify();
  const { dane, odswiezanie, reload, podmienZadanie, podmienMail } = usePulpitDane((err) =>
    notify.error(ipcErrorMessage(err, t.pulBladWczytania)),
  );
  // A conversion can finish over any view, this one included.
  const poKonwersji = useStableCallback(() => void reload());
  useEffect(() => naSkonwertowano(poKonwersji), [poKonwersji]);
  // Zespół is the default; the last choice is kept on this computer.
  const [tryb, setTrybState] = useState<Tryb>(() => (localStorage.getItem(TRYB_KEY) === 'moje' ? 'moje' : 'zespol'));
  const setTryb = (v: Tryb) => {
    setTrybState(v);
    localStorage.setItem(TRYB_KEY, v);
  };
  const [widzety, setWidzetyState] = useState<PulpitWidzetyUstawienia>(czytajWidzety);
  const setWidzety = (v: PulpitWidzetyUstawienia) => {
    setWidzetyState(v);
    localStorage.setItem(WIDZETY_KEY, JSON.stringify(v));
    // A tile that goes away with its widget must not leave the list narrowed by it.
    setFiltr((f) => (f && v.ukryte.includes(WIDZET_FILTRA[f]) ? null : f));
  };
  const [filtr, setFiltr] = useState<FiltrId | null>(null);
  const [okno, setOkno] = useState<PulpitOkno | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [szeroki, setSzeroki] = useState(() => window.matchMedia('(min-width: 1101px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1101px)');
    const onChange = () => setSzeroki(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [rozwiniete, setRozwiniete] = useState<Set<string>>(new Set());
  const ksiegRef = useRef<HTMLElement>(null);

  const me = osobaKlucz(userEmail);
  const moje = tryb === 'moje';
  const items = useMemo(() => (dane ? wymagaUwagi(dane) : []), [dane]);
  // The list leaves out what belongs to a widget turned off, as its tiles and team columns do.
  const mojeItemy = useMemo(
    () => bezUkrytychWidzetow(moje ? itemyOsoby(items, me) : items, widzety.ukryte),
    [items, moje, me, widzety.ukryte],
  );
  const licz = useMemo(() => (dane ? policzLiczniki(dane, items, moje ? me : null) : null), [dane, items, moje, me]);
  const dzis = dane ? dayKey(dane.teraz) : '';
  const biezacy = dzis.slice(0, 7);
  const widoczne = useMemo(
    () => (dane && filtr ? mojeItemy.filter((i) => pasujeDoFiltra(i, filtr, dane, dzis)) : mojeItemy),
    [mojeItemy, filtr, dane, dzis],
  );
  // The Księgowania widget's month: the communities in view (Moje = the ones I post), their states and blockers.
  const ksieg = useMemo(() => {
    if (!dane) return null;
    const miesiac = dane.miesiace.find((m) => m.monthKey === biezacy);
    const kto = new Map(
      dane.przypisania.filter((p) => p.monthKey === biezacy).map((p) => [p.adresNazwa.trim().toLowerCase(), osobaKlucz(p.email)]),
    );
    const grupy = (miesiac?.groups ?? []).filter((g) => !g.unassigned && (!moje || kto.get(g.nazwa.trim().toLowerCase()) === me));
    const doKsiegowania = grupy.filter((g) => !g.nieksiegowalne);
    return {
      grupy,
      wszystkie: doKsiegowania.length,
      zrobione: doKsiegowania.filter(isBookingFinished).length,
      stany: stanMiesiaca(grupy),
      lista: doZrobieniaMiesiaca(biezacy, grupy, dane.przypisania, locale),
    };
  }, [dane, biezacy, moje, me, locale]);
  const users = useMemo(() => [...(dane?.users ?? [])].sort(comparePeople), [dane]);
  const nazwaOsoby = (email: string) => {
    const u = users.find((x) => osobaKlucz(x.email) === osobaKlucz(email));
    return u ? personLabel(u) : email;
  };

  const FILTRY: Record<FiltrId, string> = {
    dom_zalegle: t.pulGrDomZalegle,
    zadania_po_terminie: t.pulKpiZadaniaPoTerminie,
    utkniete: t.pulKpiUtkniete,
    spotkania: t.pulKpiSpotkania,
    materialy: t.pulKpiMaterialy,
    poczta: t.pulKpiPoczta,
    przeglady: t.pulKpiPrzeglady,
  };

  const WIDZET_NAZWA: Record<PulpitWidzet, string> = {
    ksiegowania: t.ksTitle,
    zadania: t.zadTitle,
    kalendarz: t.pulDoKalendarza,
    poczta: t.pulDoPoczty,
    przeglady: t.pulWidPrzeglady,
  };

  useAsystentEkran(() =>
    dane && licz
      ? {
          tytul: `Pulpit — ${moje ? 'Moje' : 'Zespół'}`,
          dane: opisDashboardu({
            tryb,
            email: userEmail,
            miesiac: monthLabel(biezacy, 'pl-PL'),
            liczniki: licz,
            items: widoczne,
            filtr: filtr ? FILTRY[filtr] : null,
            ukryteWidzety: [...widzety.ukryte.map((w) => WIDZET_NAZWA[w]), ...(widzety.zespol ? [] : [t.pulWidZespolTytul])],
            progi: dane.ustawienia,
            ksiegowania: ksieg ? { stany: ksieg.stany, lista: ksieg.lista } : null,
            osoba: nazwaOsoby,
          }),
        }
      : null,
  );

  // ---- Actions ----------------------------------------------------------------

  /** Mark a row busy while its write runs; read everything again after it. */
  const run = async (key: string, akcja: () => Promise<unknown>, blad: string, sukces?: string) => {
    setBusy((prev) => new Set(prev).add(key));
    try {
      await akcja();
      if (sukces) notify.success(sukces);
    } catch (err) {
      notify.error(ipcErrorMessage(err, blad));
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      await reload();
    }
  };

  const ks = {
    przypisz: (k: PulpitKsiegowanie, email: string) =>
      void run(
        `k${k.monthKey}${k.group.key}`,
        () => window.electronAPI.setKsiegowaniePrzypisanie(k.monthKey, k.group.adresId, k.group.nazwa.trim(), email || null),
        t.ksAssignError,
      ),
    zaksieguj: async (k: PulpitKsiegowanie) => {
      const ids = k.group.rows.filter((r) => r.isBooking && !r.bookedInDom && !r.discarded).map((r) => r.entry.id);
      if (ids.length === 0) return;
      if (!(await confirmOverlaps(notify, t, [k.group], { conversionIds: ids }))) return;
      void run(
        `k${k.monthKey}${k.group.key}`,
        async () => {
          const r = await window.electronAPI.setKsiegowanieBookedInDom(ids, true);
          if (!r.success) throw new Error(r.error || t.ksMarkError);
        },
        t.ksMarkError,
        t.ksMarkSuccess.replace('{count}', String(ids.length)),
      );
    },
    plikBezKonwersji: async (k: PulpitKsiegowanie, plikId: number, nazwa: string) => {
      const ok = await notify.confirm(t.ksFileMarkBookedConfirm.replace('{name}', nazwa), {
        title: t.ksFileMarkBooked,
        confirmLabel: t.ksFileMarkBooked,
      });
      if (!ok) return;
      if (!(await confirmOverlaps(notify, t, [k.group], { plikIds: [plikId] }))) return;
      void run(
        `k${k.monthKey}${k.group.key}`,
        async () => {
          const r = await window.electronAPI.markKsiegowaniePlikBooked(plikId);
          if (!r.success) throw new Error(r.error || t.ksFileMarkBookedError);
        },
        t.ksFileMarkBookedError,
        t.ksFileMarkBookedDone,
      );
    },
    nieksiegowalna: (k: PulpitKsiegowanie) =>
      void run(
        `k${k.monthKey}${k.group.key}`,
        () => window.electronAPI.addKsiegowanieNieksiegowalne(k.monthKey, k.group.adresId, k.group.nazwa),
        t.ksExclError,
        fill(t.pulNieksiegowalnaDone, { name: k.group.nazwa, month: monthLabel(k.monthKey, locale) }),
      ),
    priorytet: async (k: PulpitKsiegowanie) => {
      const p = k.group.priority;
      if (p) {
        if (p.notatka.trim()) {
          const ok = await notify.confirm(t.ksPrioRemoveConfirm.replace('{name}', k.group.nazwa), {
            confirmLabel: t.ksPrioRemoveConfirmLabel,
            danger: true,
          });
          if (!ok) return;
        }
        void run(`k${k.monthKey}${k.group.key}`, () => window.electronAPI.removeKsiegowaniePriorytet(p.id), t.ksPrioError);
      } else {
        void run(
          `k${k.monthKey}${k.group.key}`,
          () => window.electronAPI.addKsiegowaniePriorytet(k.monthKey, k.group.adresId, k.group.nazwa, ''),
          t.ksPrioError,
          fill(t.pulPrioDone, { name: k.group.nazwa }),
        );
      }
    },
    notatkaPriorytetu: (k: PulpitKsiegowanie) => {
      const p = k.group.priority;
      if (!p) return;
      setOkno({
        rodzaj: 'notatka',
        tytul: t.ksPrioNoteLabel,
        podtytul: `${k.group.nazwa} · ${monthLabel(k.monthKey, locale)}`,
        placeholder: t.ksPrioNotePlaceholder,
        initial: p.notatka,
        initialMentions: p.mentions ?? [],
        allowEmpty: true,
        zapisz: async (text, mentions) => {
          try {
            await window.electronAPI.setKsiegowaniePriorytetNotatka(p.id, text, mentions);
          } catch (err) {
            notify.error(ipcErrorMessage(err, t.ksPrioNoteError));
            throw err;
          }
          await reload();
        },
      });
    },
    uwaga: (k: PulpitKsiegowanie) =>
      setOkno({
        rodzaj: 'notatka',
        tytul: t.ksUwagaTitle,
        podtytul: k.group.nazwa,
        placeholder: t.ksUwagaPlaceholder,
        initial: '',
        initialMentions: [],
        allowEmpty: false,
        zapisz: async (text, mentions) => {
          try {
            await window.electronAPI.addKsiegowanieUwaga(k.group.adresId, k.group.nazwa, text, mentions);
          } catch (err) {
            notify.error(ipcErrorMessage(err, t.ksUwagaError));
            throw err;
          }
          notify.success(t.pulUwagaDone);
          await reload();
        },
      }),
  };

  const zmienZadanie = async (z: Zadanie, patch: ZadaniePatch) => {
    podmienZadanie({ ...z, ...patch } as Zadanie);
    try {
      podmienZadanie(await window.electronAPI.patchZadanie(z.id, patch));
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.pulZadanieBlad));
    }
    // Stuck / overdue are worked out from the fresh data.
    await reload();
  };

  const zalatwMail = (w: PocztaWiadomosc) =>
    void run(
      `m${w.id}`,
      async () => podmienMail(await window.electronAPI.pocztaClose(w.id, 'zalatwiona', w.updatedAt)),
      t.pulPocztaBlad,
      t.pulPocztaZalatwionaDone,
    );
  const przypiszMail = (w: PocztaWiadomosc, email: string) =>
    void run(
      `m${w.id}`,
      async () => podmienMail(await window.electronAPI.pocztaAssign(w.id, email || null, w.updatedAt)),
      t.pulPocztaBlad,
    );

  const otworzCel = (target: NotificationTarget) => {
    if (target.view === 'zadania' && target.zadanieId !== undefined) {
      const id = target.zadanieId;
      // The notification is about somebody else's change, which the dashboard's
      // snapshot may predate: read the card as it is now, the snapshot only as a fallback.
      void window.electronAPI.invalidateDataCache().catch(() => undefined);
      void window.electronAPI
        .getZadanie(id)
        .then((fresh) => (fresh ? setOkno({ rodzaj: 'zadanie', zadanie: fresh }) : onOpenTarget(target)))
        .catch(() => {
          const z = dane?.zadania.find((x) => x.id === id);
          if (z) setOkno({ rodzaj: 'zadanie', zadanie: z });
          else onOpenTarget(target);
        });
    } else if (target.view === 'kalendarz') {
      // Somebody else's change to the meeting: main's cached lists may not have it yet.
      void window.electronAPI.invalidateDataCache().catch(() => undefined);
      setOkno({ rodzaj: 'spotkanie', spotkanieId: target.spotkanieId });
    } else {
      onOpenTarget(target);
    }
  };

  if (!dane || !licz) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  // ---- Rows -------------------------------------------------------------------

  const assigneeOptions = (current: string | null) => {
    const opts = [
      ...(current && osobaKlucz(current) === me ? [] : [{ value: userEmail, label: t.zadAssignToMe, hint: '' }]),
      { value: '', label: t.zadUnassigned, hint: '' },
      ...users.map((u) => ({ value: u.email, label: personLabel(u), hint: u.email })),
    ];
    if (current && !users.some((u) => osobaKlucz(u.email) === osobaKlucz(current))) opts.push({ value: current, label: current, hint: '' });
    return opts;
  };

  const zadanieAkcje = (z: Zadanie) => {
    const st = STATUSY.find((s) => s.id === z.status) ?? STATUSY[0];
    return (
      <span className="pulpit-row__actions">
        <TerminBadge zadanie={z} dzis={dzis} language={language} t={t} onChange={(termin) => void zmienZadanie(z, { termin })} />
        <OverflowMenu
          label={`${t.pulStatusZmien}: ${st.label(t)}`}
          trigger={{
            className: `status-badge ${st.badge} pulpit-status`,
            content: (
              <>
                {st.label(t)}
                <Icon name="chevron-down" size={12} />
              </>
            ),
          }}
          triggerTip={t.pulStatusZmien}
          items={STATUSY.map((s) => ({
            icon: s.icon,
            label: s.label(t),
            checked: s.id === z.status,
            onClick: () => void zmienZadanie(z, { status: s.id }),
          }))}
        />
        <Kto email={z.przypisanyEmail} users={users}>
          <SearchableSelect
            className="zad-who-select pulpit-who"
            size="sm"
            overlay
            menuMinWidth={240}
            value={z.przypisanyEmail ?? ''}
            options={assigneeOptions(z.przypisanyEmail)}
            onChange={(email) => void zmienZadanie(z, { przypisanyEmail: email || null })}
            placeholder={t.zadUnassigned}
            searchPlaceholder={t.zadSearchPerson}
            emptyText={t.zadNoPersonFound}
            ariaLabel={t.zadFieldAssignee}
            title={t.zadReassign}
          />
        </Kto>
        {/* The same ✓ square as a mail row's, so the two kinds end alike: "Gotowe" is also in the status menu. */}
        <span className="pulpit-trail">
          {z.status !== 'done' && (
            <button
              type="button"
              className="pulpit-btn pulpit-btn--done pulpit-btn--icon"
              data-tip={`${t.pulStatusZmien}: ${t.zadColDone}`}
              aria-label={`${t.pulStatusZmien}: ${t.zadColDone}`}
              onClick={() => void zmienZadanie(z, { status: 'done' })}
            >
              <Icon name="check" size={13} />
            </button>
          )}
        </span>
      </span>
    );
  };

  const STAN_ETYKIETA: Record<StanKsiegowania, string> = {
    dom: t.pulStanDom,
    waiting: t.pulStanWaiting,
    ready: t.pulStanReady,
    errors: t.pulStanErrors,
    nofiles: t.pulStanNofiles,
    excluded: t.pulStanExcluded,
  };

  const ksiegowanieWiersz = (k: PulpitKsiegowanie) => {
    const g = k.group;
    const key = `k${k.monthKey}${g.key}`;
    const zajety = busy.has(key);
    const bezKonwersji = g.statements.filter((s) => !s.conversion && s.plik.kind === 'statement' && s.plik.status === 'ok');
    const menu: OverflowMenuItem[] = [
      ...bezKonwersji.map((s) => ({
        icon: 'check-circle' as IconName,
        label: fill(t.pulWyciagBezKonwersji, { name: s.plik.fileName }),
        onClick: () => void ks.plikBezKonwersji(k, s.plik.id, s.plik.fileName),
      })),
      { icon: 'flag', label: g.priority ? t.pulPrioZdejmij : t.pulPrioDodaj, onClick: () => void ks.priorytet(k) },
      ...(g.priority ? [{ icon: 'message-square' as IconName, label: t.pulPrioNotatka, onClick: () => ks.notatkaPriorytetu(k) }] : []),
      { icon: 'alert-circle', label: t.pulUwagaDodaj, onClick: () => ks.uwaga(k) },
      { icon: 'arrow-right', label: t.pulPokazWKsiegowaniach, onClick: () => onShowKsiegowanie(k.monthKey, g.nazwa) },
    ];
    const meta = [
      g.priorityRank ? t.ksPrioBadge.replace('{n}', String(g.priorityRank)) : null,
      g.ready > 0
        ? t.ksConvertReady.replace('{n}', String(g.ready))
        : g.todo > 0
          ? fill(t.pulDoOznaczenia, { n: g.todo })
          : g.generated === 0
            ? t.pulBezKonwersji
            : null,
      g.bank.names.length ? g.bank.names.join(', ') : null,
      g.openUwagi ? `${t.ksUwagaBadge}: ${g.openUwagi}` : null,
    ].filter(Boolean);
    return (
      <div
        key={key}
        className={`pulpit-row is-link${zajety ? ' is-busy' : ''}`}
        {...wierszKlik(() => setOkno({ rodzaj: 'ksiegowanie', monthKey: k.monthKey, nazwa: g.nazwa }))}
      >
        <div className="pulpit-main">
          <button
            type="button"
            className="pulpit-main__t pulpit-main__t--link"
            onClick={() => setOkno({ rodzaj: 'ksiegowanie', monthKey: k.monthKey, nazwa: g.nazwa })}
          >
            {g.nazwa}
          </button>
          <div className="pulpit-main__m">
            {meta.join(' · ')}
          </div>
        </div>
        <span className="pulpit-row__actions">
          <Kto email={k.osoba || null} users={users}>
            <SearchableSelect
              className="zad-who-select pulpit-who"
              size="sm"
              overlay
              menuMinWidth={240}
              value={users.find((u) => osobaKlucz(u.email) === k.osoba)?.email ?? k.osoba}
              options={assigneeOptions(k.osoba || null)}
              onChange={(email) => ks.przypisz(k, email)}
              placeholder={t.zadUnassigned}
              searchPlaceholder={t.zadSearchPerson}
              emptyText={t.zadNoPersonFound}
              ariaLabel={`${t.zadFieldAssignee}: ${g.nazwa}`}
              title={t.zadReassign}
            />
          </Kto>
          <span className="pulpit-trail">
          {/* The one square of the row, by the same rule as in Księgowania: K when
              files wait for conversion, Z when converted ones wait for DOM, the
              "nieksięgowalna" mark when there is nothing at all. */}
          {g.ready > 0 ? (
            <button
              type="button"
              className="ksieg-act ksieg-act--convert"
              data-tip={`${t.ksConvertReady.replace('{n}', String(g.ready))} — ${t.ksConvertReadyHint}`}
              aria-label={t.ksConvertReady.replace('{n}', String(g.ready))}
              onClick={() => setOkno({ rodzaj: 'ksiegowanie', monthKey: k.monthKey, nazwa: g.nazwa })}
            >
              <span className="ksieg-act__mono" aria-hidden="true">{t.ksActMonoConvert}</span>
            </button>
          ) : g.todo > 0 ? (
            <button
              type="button"
              className="ksieg-act ksieg-act--book"
              disabled={zajety}
              data-tip={fill(t.pulZaksiegowaneTip, { month: monthLabel(k.monthKey, locale) })}
              aria-label={`${t.ksBookInDom}: ${g.nazwa}`}
              onClick={() => ks.zaksieguj(k)}
            >
              <span className="ksieg-act__mono" aria-hidden="true">{t.ksActMonoBook}</span>
            </button>
          ) : g.generated === 0 ? (
            <button
              type="button"
              className="ksieg-act ksieg-act--excl-mark"
              disabled={zajety}
              data-tip={`${t.ksNoFileYet}. ${t.ksExclMark}`}
              aria-label={`${t.ksExclMark}: ${g.nazwa}`}
              onClick={() => ks.nieksiegowalna(k)}
            >
              <Icon name="ban" size={16} />
            </button>
          ) : (
            <span className="ksieg-act ksieg-act--done is-static" data-tip={t.ksAllInDom} aria-label={t.ksAllInDom}>
              <Icon name="check" size={16} />
            </span>
          )}
          <OverflowMenu label={t.pulWiecej} disabled={zajety} items={menu} />
          </span>
        </span>
      </div>
    );
  };

  const pocztaAkcje = (w: PocztaWiadomosc) => (
    <span className="pulpit-row__actions">
      {czyOsobista(w) ? (
        <span className="pulpit-kto" />
      ) : (
      <Kto email={w.przypisanyEmail} users={users}>
        <SearchableSelect
          className="zad-who-select pulpit-who"
          size="sm"
          overlay
          menuMinWidth={240}
          value={w.przypisanyEmail ?? ''}
          options={assigneeOptions(w.przypisanyEmail)}
          onChange={(email) => przypiszMail(w, email)}
          placeholder={t.pulPocztaNiczyja}
          searchPlaceholder={t.zadSearchPerson}
          emptyText={t.zadNoPersonFound}
          ariaLabel={t.pocztaAssignee}
          title={t.pocztaAssignTip}
        />
      </Kto>
      )}
      <span className="pulpit-trail">
        <button
          type="button"
          className="pulpit-btn pulpit-btn--done pulpit-btn--icon"
          disabled={busy.has(`m${w.id}`)}
          data-tip={t.pulPocztaZalatwionaTip}
          aria-label={t.pulPocztaZalatwionaTip}
          onClick={() => zalatwMail(w)}
        >
          <Icon name="check" size={13} />
        </button>
      </span>
    </span>
  );

  const spotkanieAkcje = (s: Spotkanie) => (
    <span className="pulpit-row__actions">
      <button type="button" className="pulpit-btn" onClick={() => setOkno({ rodzaj: 'spotkanie', spotkanieId: s.id })}>
        {t.pulOtworz}
      </button>
    </span>
  );

  /** Tasks and shared mails name their person in the row's own picker, so the line under the title does not repeat it. */
  const osobaWAkcjach = (i: PulpitItem) => i.rodzaj === 'zadanie' || (i.rodzaj === 'poczta' && !czyOsobista(i.wiadomosc));

  const osobyItemu = (i: PulpitItem) =>
    moje || osobaWAkcjach(i) ? null : i.wspolne ? (
      <span className="pulpit-osoba pulpit-osoba--nikt">{t.pulWspolne}</span>
    ) : (
      <OsobaChip email={i.osoby[0] ?? ''} users={users} t={t} />
    );

  const itemWiersz = (i: PulpitItem) => {
    const kropka = i.grupa === 'po_terminie' || i.grupa === 'dom_zalegle' ? 'dg' : i.grupa === 'poczta' ? 'in' : 'wn';
    const wiersz = (tag: string, tytul: React.ReactNode, meta: React.ReactNode, akcje: React.ReactNode, onTitle?: () => void) => (
      <div key={i.id} className={`pulpit-row${onTitle ? ' is-link' : ''}`} {...wierszKlik(onTitle)}>
        <span className={`pulpit-dot pulpit-dot--${kropka}`} aria-hidden="true" />
        <span className="pulpit-tag">{tag}</span>
        <div className="pulpit-main">
          {onTitle ? (
            <button type="button" className="pulpit-main__t pulpit-main__t--link" onClick={onTitle}>
              {tytul}
            </button>
          ) : (
            <div className="pulpit-main__t">{tytul}</div>
          )}
          <div className="pulpit-main__m">
            {meta}
            {osobyItemu(i) && <> · {osobyItemu(i)}</>}
          </div>
        </div>
        {akcje}
      </div>
    );

    switch (i.rodzaj) {
      case 'zadanie': {
        const z = i.zadanie;
        const meta =
          i.grupa === 'po_terminie' ? (
            <span className="pulpit-dg">{fill(t.pulPoTerminieOd, { date: formatDayKey(z.termin ?? dzis, language === 'en' ? 'en' : 'pl') })}</span>
          ) : i.grupa === 'dzis' ? (
            <span className="pulpit-wn">{t.pulTerminDzis}</span>
          ) : (
            <span className="pulpit-wn">
              {fill(t.pulWKolumnieOd, { col: (STATUSY.find((s) => s.id === z.status) ?? STATUSY[0]).label(t), n: i.dni })}
            </span>
          );
        const tytul = (
          <>
            <NumerZadania id={z.id} />
            {z.tytul}
          </>
        );
        return wiersz(t.pulTagZadanie, tytul, meta, zadanieAkcje(z), () => setOkno({ rodzaj: 'zadanie', zadanie: z }));
      }
      case 'spotkanie': {
        const s = i.spotkanie;
        const godz = new Date(s.startsAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
        const kiedy = toDayKey(s.startsAt) === dzis ? fill(t.pulSpotkanieDzis, { time: godz }) : `${formatDayKey(toDayKey(s.startsAt), language === 'en' ? 'en' : 'pl')} ${godz}`;
        const meta = (
          <>
            {i.powod === 'materialy' && <span className="pulpit-dg">{t.pulMaterialyPoTerminie}</span>}
            {i.powod === 'materialy' && ' · '}
            {kiedy}
            {s.adresNazwa && ` · ${s.adresNazwa}`}
          </>
        );
        return wiersz(
          t.pulTagSpotkanie,
          s.nazwa,
          meta,
          spotkanieAkcje(s),
          () => setOkno({ rodzaj: 'spotkanie', spotkanieId: s.id }),
        );
      }
      case 'przeglad':
        return wiersz(
          t.pulTagPrzeglad,
          `${i.typ.nazwa} — ${i.wiersz.adresNazwa}`,
          i.grupa === 'dzis' ? (
            <span className="pulpit-wn">{t.pulTerminDzis}</span>
          ) : (
            <span className="pulpit-dg">{fill(t.pulPoTerminieOd, { date: formatDayKey(i.wiersz.termin ?? dzis, language === 'en' ? 'en' : 'pl') })}</span>
          ),
          <span className="pulpit-row__actions">
            <button
              type="button"
              className="pulpit-btn"
              onClick={() => onOpenPrzeglady(i.typ.id, { id: i.wiersz.adresId, nazwa: i.wiersz.adresNazwa })}
            >
              {t.pulPrzejdz}
              <Icon name="arrow-right" size={13} />
            </button>
          </span>,
          () => onOpenPrzeglady(i.typ.id, { id: i.wiersz.adresId, nazwa: i.wiersz.adresNazwa }),
        );
      case 'dom': {
        const otwarty = rozwiniete.has(i.id);
        const przelaczDom = () =>
          setRozwiniete((prev) => {
            const next = new Set(prev);
            if (next.has(i.id)) next.delete(i.id);
            else next.add(i.id);
            return next;
          });
        return (
          <div key={i.id} className="pulpit-dom">
            {wiersz(
              t.pulTagDom,
              fill(t.pulDomMiesiac, { month: monthLabel(i.monthKey, locale), n: i.wpisy.length }),
              <span className="pulpit-dg">{t.pulGrDomZalegle}</span>,
              <span className="pulpit-row__actions">
                <button
                  type="button"
                  className="pulpit-btn"
                  aria-expanded={otwarty}
                  onClick={przelaczDom}
                >
                  {otwarty ? t.pulDomZwin : t.pulDomRozwin}
                  <Icon name="chevron-down" className={otwarty ? 'pulpit-rot' : undefined} size={13} />
                </button>
              </span>,
              przelaczDom,
            )}
            {otwarty && (
              <div className="pulpit-dom__list">{sortKsiegowaniaPulpitu(i.wpisy, locale).map((k) => ksiegowanieWiersz(k))}</div>
            )}
          </div>
        );
      }
      case 'poczta': {
        const w = i.wiadomosc;
        return wiersz(
          t.pulTagPoczta,
          w.temat || '—',
          <>
            {fill(t.pulPocztaMeta, {
              who: w.odNazwa || w.odEmail,
              when: new Date(w.dataWiadomosci).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
            })}
            {w.ai?.streszczenie && <> · {w.ai.streszczenie}</>}
          </>,
          pocztaAkcje(w),
          () => setOkno({ rodzaj: 'mail', wiadomosc: w }),
        );
      }
    }
  };

  // ---- Counters ------------------------------------------------------------------

  const kafel = (
    id: FiltrId | null,
    n: number,
    label: string,
    ton: '' | 'dg' | 'wn',
    tip: string,
    onClick: () => void,
    icon: IconName,
    extra?: React.ReactNode,
  ) => (
    <div
      key={label}
      role="button"
      tabIndex={0}
      className={`pulpit-kpi${n > 0 && ton ? ` pulpit-kpi--${ton}` : ''}${id && filtr === id ? ' is-active' : ''}`}
      data-tip={tip}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <small className="pulpit-kpi__label">
        <Icon name={icon} size={13} />
        {label}
      </small>
      <span className="pulpit-kpi__val">
        <b>{n}</b>
        {extra}
      </span>
    </div>
  );
  const przelaczFiltr = (f: FiltrId) => setFiltr((prev) => (prev === f ? null : f));

  /** A widget turned off takes its counter tiles and its columns of the team table with it. */
  const wlaczony = (w: PulpitWidzet) => !widzety.ukryte.includes(w);
  const kafle = (l: PulpitLiczniki) => (
    <div className="pulpit-kpis">
      {wlaczony('ksiegowania') &&
        kafel(
          null,
          l.domBiezacy,
          t.pulKpiDom,
          '',
          fill(t.pulKpiDomTip, { month: monthLabel(biezacy, locale) }),
          () => {
            if (ksiegRef.current) ksiegRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
            else onShowKsiegowanie(biezacy, null);
          },
          'book',
        )}
      {wlaczony('ksiegowania') &&
        l.domZalegle > 0 &&
        kafel(
          'dom_zalegle',
          l.domZalegle,
          t.pulKpiDomZalegle,
          'dg',
          fill(t.pulKpiDomZalegleTip, { n: PULPIT_DOM_MIESIECY_WSTECZ }),
          () => przelaczFiltr('dom_zalegle'),
          'book',
        )}
      {wlaczony('zadania') &&
        kafel('zadania_po_terminie', l.zadaniaPoTerminie, t.pulKpiZadaniaPoTerminie, 'dg', t.pulKpiFiltrTip, () => przelaczFiltr('zadania_po_terminie'), 'clipboard')}
      {wlaczony('zadania') &&
        kafel(
          'utkniete',
          l.zadaniaUtkniete,
          t.pulKpiUtkniete,
          'wn',
          fill(t.pulKpiUtknieteTip, { todo: dane.ustawienia.todoDni, inProgress: dane.ustawienia.inProgressDni }),
          () => przelaczFiltr('utkniete'),
          'clock',
        )}
      {wlaczony('kalendarz') &&
        kafel('spotkania', l.spotkaniaDzis, t.pulKpiSpotkania, '', t.pulKpiFiltrTip, () => przelaczFiltr('spotkania'), 'calendar')}
      {wlaczony('kalendarz') &&
        l.materialyPoTerminie > 0 &&
        kafel('materialy', l.materialyPoTerminie, t.pulKpiMaterialy, 'dg', t.pulKpiFiltrTip, () => przelaczFiltr('materialy'), 'calendar')}
      {wlaczony('poczta') && kafel('poczta', l.poczta, t.pulKpiPoczta, '', t.pulKpiFiltrTip, () => przelaczFiltr('poczta'), 'mail')}
      {wlaczony('przeglady') &&
        dane.przegladyDostepne &&
        kafel('przeglady', l.przegladyPoTerminie, t.pulKpiPrzeglady, 'dg', t.pulKpiFiltrTip, () => przelaczFiltr('przeglady'), 'check-circle')}
      {wlaczony('zadania') && kafel(null, l.doneTydzien, t.pulKpiDone, '', t.pulKpiDoneTip, onOpenZadania, 'check')}
    </div>
  );

  // ---- "Wymaga uwagi" ---------------------------------------------------------------

  const GRUPY_LABEL: Record<PulpitGrupa, string> = {
    po_terminie: t.pulGrPoTerminie,
    dom_zalegle: t.pulGrDomZalegle,
    dzis: t.pulGrDzis,
    utkniete: t.pulGrUtkniete,
    poczta: t.pulGrPoczta,
  };
  const uwaga = (
    <section className="pulpit-card pulpit-uwaga">
      <header className="pulpit-card__head">
        <Icon name="alert-circle" size={15} />
        <h2>{t.pulUwagaTytul}</h2>
        <span className="pulpit-count">{widoczne.length}</span>
        {filtr ? (
          <button type="button" className="pulpit-filter-chip" onClick={() => setFiltr(null)}>
            {FILTRY[filtr]}
            <Icon name="x" size={12} />
          </button>
        ) : (
          <span className="pulpit-card__sub">{t.pulUwagaPodtytul}</span>
        )}
      </header>
      {widoczne.length === 0 ? (
        <div className="pulpit-empty">{filtr ? t.pulUwagaPustoFiltr : widzety.ukryte.length > 0 ? t.pulUwagaPustoUkryte : t.pulUwagaPusto}</div>
      ) : (
        <div className="pulpit-card__scroll">
          {PULPIT_GRUPY.map((g) => {
            const lista = widoczne.filter((i) => i.grupa === g);
            if (lista.length === 0) return null;
            return (
              <React.Fragment key={g}>
                <div className="pulpit-grp">
                  {GRUPY_LABEL[g]} <span className="pulpit-grp__n">{lista.length}</span>
                </div>
                {lista.map(itemWiersz)}
              </React.Fragment>
            );
          })}
        </div>
      )}
    </section>
  );

  // ---- Team table -------------------------------------------------------------------

  const wierszeZespolu =
    !moje && widzety.zespol
      ? licznikiZespolu(
          dane,
          items,
          users.map((u) => u.email),
          widzety.ukryte,
        )
      : [];
  const zespol = !moje && widzety.zespol ? (
    <section className="pulpit-card pulpit-team">
      <header className="pulpit-card__head">
        <Icon name="users" size={15} />
        <h2>{t.pulWidZespolTytul}</h2>
      </header>
      <TableScroll>
        <table className="pulpit-team__table">
          <thead>
            <tr>
              <th>{t.pulKolOsoba}</th>
              {wlaczony('ksiegowania') && <th>{t.pulKolDom}</th>}
              {wlaczony('ksiegowania') && <th>{t.pulKolZalegle}</th>}
              {wlaczony('zadania') && <th>{t.pulKolPoTerminie}</th>}
              {wlaczony('zadania') && <th>{t.pulKolUtkniete}</th>}
              {wlaczony('kalendarz') && <th>{t.pulKolSpotkania}</th>}
              {wlaczony('poczta') && <th>{t.pulKolPoczta}</th>}
              {wlaczony('przeglady') && dane.przegladyDostepne && <th>{t.pulKolPrzeglady}</th>}
            </tr>
          </thead>
          <tbody>
            {wierszeZespolu.map((r) => {
              const n = (v: number, ton?: 'dg' | 'wn') => <td className={v > 0 && ton ? `pulpit-${ton}` : v === 0 ? 'is-zero' : ''}>{v}</td>;
              return (
                <tr key={r.email || '—'}>
                  <td>
                    <OsobaChip email={r.email} users={users} t={t} />
                  </td>
                  {wlaczony('ksiegowania') && n(r.liczniki.domBiezacy)}
                  {wlaczony('ksiegowania') && n(r.liczniki.domZalegle, 'dg')}
                  {wlaczony('zadania') && n(r.liczniki.zadaniaPoTerminie, 'dg')}
                  {wlaczony('zadania') && n(r.liczniki.zadaniaUtkniete, 'wn')}
                  {wlaczony('kalendarz') && n(r.liczniki.spotkaniaDzis)}
                  {wlaczony('poczta') && n(r.liczniki.poczta)}
                  {wlaczony('przeglady') && dane.przegladyDostepne && n(r.liczniki.przegladyPoTerminie, 'dg')}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
      {wierszeZespolu.length === 0 && <div className="pulpit-empty">{t.pulZespolPusto}</div>}
    </section>
  ) : null;

  // ---- Widgets ------------------------------------------------------------------------

  const glowa = (icon: IconName, tytul: string, link?: { label: string; onClick: () => void }, count?: number) => (
    <header className="pulpit-card__head">
      <Icon name={icon} size={15} />
      <h2>{tytul}</h2>
      {count !== undefined && <span className="pulpit-count">{count}</span>}
      {link && (
        <button type="button" className="pulpit-link" onClick={link.onClick}>
          {link.label}
          <Icon name="arrow-right" size={12} />
        </button>
      )}
    </header>
  );

  const widzetKsiegowania = () => {
    if (!ksieg) return null;
    const { grupy, wszystkie, zrobione, stany, lista } = ksieg;
    const otworz = (s: StanKsiegowania) =>
      setOkno({
        rodzaj: 'ksiegowania',
        monthKey: biezacy,
        tytul: `${STAN_ETYKIETA[s]} · ${stany[s]}`,
        // A segment's state is the Księgowania tile that lists it.
        filtr: s,
        nazwy: grupy
          .filter((g) => stanKsiegowania(g) === s)
          .sort((a, b) => (a.priorityRank ?? Infinity) - (b.priorityRank ?? Infinity) || a.nazwa.localeCompare(b.nazwa, locale))
          .map((g) => g.nazwa),
      });
    return (
      <section key="ksiegowania" ref={ksiegRef} className="pulpit-card">
        {glowa('book', fill(t.pulWidKsiegowania, { month: monthLabel(biezacy, locale) }), {
          label: t.pulDoKonwertera,
          onClick: () => onShowKsiegowanie(biezacy, null),
        })}
        <div className="pulpit-pad">
          <div className="pulpit-main__m">
            {fill(moje ? t.pulWidKsiegowaniaPostep : t.pulWidKsiegowaniaPostepZespol, { done: zrobione, all: wszystkie })}
          </div>
          {grupy.length > 0 && (
            <>
              <div className="pulpit-stan" role="group" aria-label={t.pulStanAria}>
                {STANY_KSIEGOWANIA.filter((s) => stany[s] > 0).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`pulpit-stan__seg pulpit-stan--${s}`}
                    style={{ flexGrow: stany[s] }}
                    data-tip={`${STAN_ETYKIETA[s]}: ${stany[s]}`}
                    aria-label={`${STAN_ETYKIETA[s]}: ${stany[s]}`}
                    onClick={() => otworz(s)}
                  />
                ))}
              </div>
              <div className="pulpit-stan__legend">
                {STANY_KSIEGOWANIA.filter((s) => stany[s] > 0).map((s) => (
                  <button key={s} type="button" className="pulpit-stan__item" onClick={() => otworz(s)}>
                    <i className={`pulpit-stan__dot pulpit-stan--${s}`} />
                    {STAN_ETYKIETA[s]}
                    <b>{stany[s]}</b>
                  </button>
                ))}
              </div>
            </>
          )}
          <h3 className="pulpit-sub">{t.pulDoZrobieniaTytul}</h3>
        </div>
        <ListaZLimitem
          t={t}
          lista={lista}
          pusto={t.pulDoZrobieniaPusto}
          render={(k) => ksiegowanieWiersz(k)}
        />
      </section>
    );
  };

  const widzetZadania = () => {
    const czyje = (z: Zadanie) => !moje || osobaKlucz(z.przypisanyEmail) === me;
    const otwarte = dane.zadania.filter((z) => !z.zarchiwizowane && z.status !== 'done' && czyje(z));
    const kol = (s: ZadanieStatus) => otwarte.filter((z) => z.status === s);
    const utk = (s: ZadanieStatus) => kol(s).filter((z) => isZadanieUtkniete(z, dane.ustawienia, dane.teraz)).length;
    const lista = [...otwarte].sort(
      (a, b) => (a.termin ?? '9999').localeCompare(b.termin ?? '9999') || a.tytul.localeCompare(b.tytul, locale),
    );
    return (
      <section key="zadania" className="pulpit-card">
        {glowa('clipboard', moje ? t.pulWidZadania : t.pulWidZadaniaZespol, { label: t.pulDoTablicy, onClick: onOpenZadania })}
        <div className="pulpit-kan">
          <div>
            <small>{t.zadColTodo}</small>
            <b>{kol('todo').length}</b>
            {utk('todo') > 0 && <span className="pulpit-wn">{fill(t.pulPonadDni, { n: utk('todo'), d: dane.ustawienia.todoDni })}</span>}
          </div>
          <div>
            <small>{t.zadColInProgress}</small>
            <b>{kol('in_progress').length}</b>
            {utk('in_progress') > 0 && (
              <span className="pulpit-wn">{fill(t.pulPonadDni, { n: utk('in_progress'), d: dane.ustawienia.inProgressDni })}</span>
            )}
          </div>
          <div>
            <small>{t.pulKpiDone}</small>
            <b>{licz.doneTydzien}</b>
          </div>
        </div>
        <ListaZLimitem
          t={t}
          lista={lista}
          pusto={t.pulWidZadaniaPusto}
          render={(z) => (
            <div key={z.id} className="pulpit-row is-link" {...wierszKlik(() => setOkno({ rodzaj: 'zadanie', zadanie: z }))}>
              <div className="pulpit-main">
                <button type="button" className="pulpit-main__t pulpit-main__t--link" onClick={() => setOkno({ rodzaj: 'zadanie', zadanie: z })}>
                  <NumerZadania id={z.id} />
                  {z.tytul}
                </button>
              </div>
              {zadanieAkcje(z)}
            </div>
          )}
        />
      </section>
    );
  };

  const widzetKalendarz = () => {
    const jutro = dayKey(new Date(dane.teraz.getFullYear(), dane.teraz.getMonth(), dane.teraz.getDate() + 1));
    const lista = dane.spotkania
      .filter((s) => {
        const d = toDayKey(s.startsAt);
        if (d !== dzis && d !== jutro) return false;
        if (!moje) return true;
        const osoby = s.uczestnicy.map((u) => osobaKlucz(u.email)).filter(Boolean);
        return osoby.length === 0 || osoby.includes(me);
      })
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return (
      <section key="kalendarz" className="pulpit-card">
        {glowa('calendar', t.pulWidKalendarz, { label: t.pulDoKalendarza, onClick: onOpenKalendarz })}
        <ListaZLimitem
          t={t}
          lista={lista}
          pusto={t.pulWidKalendarzPusto}
          render={(s: Spotkanie) => (
            <div key={s.id} className="pulpit-row is-link" {...wierszKlik(() => setOkno({ rodzaj: 'spotkanie', spotkanieId: s.id }))}>
              <span className="pulpit-time">
                {toDayKey(s.startsAt) === dzis
                  ? new Date(s.startsAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
                  : t.pulJutro}
              </span>
              <div className="pulpit-main">
                <button type="button" className="pulpit-main__t pulpit-main__t--link" onClick={() => setOkno({ rodzaj: 'spotkanie', spotkanieId: s.id })}>
                  {s.nazwa}
                </button>
                <div className="pulpit-main__m">
                  {[s.adresNazwa, s.lokalizacjaNazwa].filter(Boolean).join(' · ')}
                  {isTerminWstepny(s) && (
                    <>
                      {s.adresNazwa || s.lokalizacjaNazwa ? ' · ' : ''}
                      <span className="pulpit-wn">{t.pulTerminWstepny}</span>
                    </>
                  )}
                </div>
              </div>
              {spotkanieAkcje(s)}
            </div>
          )}
        />
      </section>
    );
  };

  const widzetPoczta = () => {
    const lista = dane.poczta
      .filter((w) => {
        const kto = osobaPoczty(w);
        return kto !== null && (!moje || kto === me);
      })
      .sort((a, b) => a.dataWiadomosci.localeCompare(b.dataWiadomosci));
    return (
      <section key="poczta" className="pulpit-card">
        {glowa('mail', moje ? t.pulWidPoczta : t.pulWidPocztaZespol, { label: t.pulDoPoczty, onClick: onOpenPoczta })}
        <ListaZLimitem
          t={t}
          lista={lista}
          pusto={t.pulWidPocztaPusto}
          render={(w) => (
            <div
              key={w.id}
              className={`pulpit-row is-link${busy.has(`m${w.id}`) ? ' is-busy' : ''}`}
              {...wierszKlik(() => setOkno({ rodzaj: 'mail', wiadomosc: w }))}
            >
              <div className="pulpit-main">
                <button type="button" className="pulpit-main__t pulpit-main__t--link" onClick={() => setOkno({ rodzaj: 'mail', wiadomosc: w })}>
                  {w.temat || '—'}
                </button>
                <div className="pulpit-main__m">{w.ai?.streszczenie || w.odNazwa || w.odEmail}</div>
              </div>
              {pocztaAkcje(w)}
            </div>
          )}
        />
      </section>
    );
  };

  const widzetPrzeglady = () => {
    if (!dane.przegladyDostepne) return null;
    const wiersze = dane.przeglady
      .map(({ typ, wiersze }) => ({ typ, l: licznikiStatusow(wiersze) }))
      .filter((r) => r.l.po_terminie > 0 || r.l.wkrotce > 0);
    return (
      <section key="przeglady" className="pulpit-card">
        {glowa('check-circle', t.pulWidPrzeglady, { label: t.pulDoPrzegladow, onClick: () => onOpenPrzeglady(null) })}
        <ListaZLimitem
          t={t}
          lista={wiersze}
          pusto={t.pulWidPrzegladyPusto}
          render={(r) => (
            <div key={r.typ.id} className="pulpit-row is-link" {...wierszKlik(() => onOpenPrzeglady(r.typ.id))}>
              <div className="pulpit-main">
                <button type="button" className="pulpit-main__t pulpit-main__t--link" onClick={() => onOpenPrzeglady(r.typ.id)}>
                  {r.typ.nazwa}
                </button>
                <div className="pulpit-main__m">
                  {r.l.po_terminie > 0 && <span className="pulpit-dg">{fill(t.pulPrzegladyPoTerminie, { n: r.l.po_terminie })}</span>}
                  {r.l.po_terminie > 0 && r.l.wkrotce > 0 && ' · '}
                  {r.l.wkrotce > 0 && <span className="pulpit-wn">{fill(t.pulPrzegladyWkrotce, { n: r.l.wkrotce })}</span>}
                </div>
              </div>
              <span className="pulpit-row__actions">
                <button type="button" className="pulpit-btn" onClick={() => onOpenPrzeglady(r.typ.id)}>
                  {t.pulPrzejdz}
                  <Icon name="arrow-right" size={13} />
                </button>
              </span>
            </div>
          )}
        />
      </section>
    );
  };

  const WIDZET_RENDER: Record<PulpitWidzet, () => React.ReactNode> = {
    ksiegowania: widzetKsiegowania,
    zadania: widzetZadania,
    kalendarz: widzetKalendarz,
    poczta: widzetPoczta,
    przeglady: widzetPrzeglady,
  };

  // A widget that renders nothing (Przeglądy without access) must not take a slot in the rows.
  const widoczneIds = widzety.kolejnosc.filter(
    (w) => !widzety.ukryte.includes(w) && (w !== 'przeglady' || dane.przegladyDostepne),
  );
  // Widgets of one side only (the default two): side by side while they fit, no empty second column.
  const jednaStrona = new Set(widoczneIds.map((w) => KOLUMNA_WIDZETU[w])).size < 2;

  const me_user = users.find((u) => osobaKlucz(u.email) === me) ?? { email: userEmail };

  return (
    <div className="content-body pulpit">
      <div className="pulpit-top">
        <div>
          <h1 className="pulpit-top__title">
            {t.greetingWord}, {greetingName(me_user)}
          </h1>
          <div className="pulpit-top__sub">
            {dane.teraz.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>
        </div>
        <div className="pulpit-seg" role="tablist" data-tip={t.pulTrybTip}>
          {(['zespol', 'moje'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={tryb === v}
              className={tryb === v ? 'is-on' : ''}
              onClick={() => setTryb(v)}
            >
              {v === 'moje' ? t.pulMoje : t.pulZespol}
            </button>
          ))}
        </div>
        <WidzetyMenu t={t} ustawienia={widzety} nazwy={WIDZET_NAZWA} onChange={setWidzety} />
        <button
          type="button"
          className="pulpit-icon-btn pulpit-icon-btn--framed"
          data-tip={t.pulOdswiez}
          aria-label={t.pulOdswiez}
          disabled={odswiezanie}
          onClick={() => void reload()}
        >
          <Icon name="refresh" size={15} className={odswiezanie ? 'icon-spin' : undefined} />
        </button>
      </div>

      {kafle(licz)}
      {zespol}

      <div className="pulpit-cols">
        {uwaga}
        <PulpitPowiadomienia language={language} onOpenTarget={otworzCel} />
      </div>

      <div className={`pulpit-wid${jednaStrona ? ' pulpit-wid--jedna' : ''}`}>
        {(() => {
          const wezly = (ids: PulpitWidzet[]) => ids.map((w) => <React.Fragment key={w}>{WIDZET_RENDER[w]()}</React.Fragment>);
          if (jednaStrona) return wezly(widoczneIds);
          if (!szeroki) return <div className="pulpit-wid__col">{wezly(widoczneIds)}</div>;
          // Same 3 : 2 split as "Wymaga uwagi" / "Powiadomienia" above, so the gutter
          // runs straight down the page. Wide lists with controls (Księgowania,
          // Zadania) go left, the narrower ones right; the menu's order still rules
          // within a side. Laid out in rows, so a row's two sides share both their
          // top and their bottom edge. A narrow window gets one column in that order.
          const wiersze = wierszeWidzetow(
            widoczneIds.filter((w) => KOLUMNA_WIDZETU[w] === 'lewa'),
            widoczneIds.filter((w) => KOLUMNA_WIDZETU[w] === 'prawa'),
            (w) => w === 'kalendarz',
          );
          return wiersze.map(([lewa, prawa], i) => (
            <React.Fragment key={i}>
              <div className="pulpit-wid__col">{wezly(lewa)}</div>
              <div className="pulpit-wid__col">{wezly(prawa)}</div>
            </React.Fragment>
          ));
        })()}
      </div>

      {okno && (
        <Suspense fallback={null}>
          <PulpitOkna
            language={language}
            userEmail={userEmail}
            users={users}
            spotkania={dane.spotkania}
            okno={okno}
            onClose={() => setOkno(null)}
            onChanged={() => void reload()}
            onOtworz={setOkno}
            onShowKsiegowanie={onShowKsiegowanie}
          />
        </Suspense>
      )}
    </div>
  );
};

/**
 * A whole row opens its thing, not only the title: spread on the row. A click
 * on a control inside it (button, select, menu) — or in a menu portalled out of
 * it — keeps its own meaning.
 */
function wierszKlik(otworz?: () => void): { onClick?: (e: React.MouseEvent<HTMLElement>) => void } {
  if (!otworz) return {};
  return {
    onClick: (e) => {
      const cel = e.target as HTMLElement;
      if (!e.currentTarget.contains(cel)) return;
      if (cel.closest('button, a, input, select, textarea, label, [role="combobox"], [role="listbox"], [role="menu"]')) return;
      otworz();
    },
  };
}

// ---- A widget's list: the first rows, "show all" for the rest ---------------------------

const LIMIT = 8;

/** Which side of the 3 : 2 grid each widget lives on. */
const KOLUMNA_WIDZETU: Record<PulpitWidzet, 'lewa' | 'prawa'> = {
  ksiegowania: 'lewa',
  zadania: 'lewa',
  kalendarz: 'prawa',
  poczta: 'prawa',
  przeglady: 'prawa',
};

function ListaZLimitem<X>({ t, lista, pusto, render }: { t: T; lista: X[]; pusto: string; render: (x: X) => React.ReactNode }) {
  const [wszystkie, setWszystkie] = useState(false);
  if (lista.length === 0) {
    return (
      <div className="pulpit-empty">
        <Icon name="check-circle" size={14} />
        {pusto}
      </div>
    );
  }
  const widac = wszystkie ? lista : lista.slice(0, LIMIT);
  return (
    <>
      {widac.map(render)}
      {lista.length > LIMIT && (
        <button type="button" className="pulpit-more" onClick={() => setWszystkie((v) => !v)}>
          {wszystkie ? t.pulPokazMniej : fill(t.pulPokazWszystkie, { n: lista.length })}
        </button>
      )}
    </>
  );
}

// ---- Which widgets, in which order ------------------------------------------------------

const WidzetyMenu: React.FC<{
  t: T;
  ustawienia: PulpitWidzetyUstawienia;
  nazwy: Record<PulpitWidzet, string>;
  onChange: (v: PulpitWidzetyUstawienia) => void;
}> = ({ t, ustawienia, nazwy, onChange }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const przesun = (i: number, o: number) => {
    const k = [...ustawienia.kolejnosc];
    const j = i + o;
    if (j < 0 || j >= k.length) return;
    [k[i], k[j]] = [k[j], k[i]];
    onChange({ ...ustawienia, kolejnosc: k });
  };
  const przelacz = (w: PulpitWidzet) =>
    onChange({
      ...ustawienia,
      ukryte: ustawienia.ukryte.includes(w) ? ustawienia.ukryte.filter((x) => x !== w) : [...ustawienia.ukryte, w],
    });

  return (
    <div className="pulpit-widzety" ref={box}>
      <button type="button" className="pulpit-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="settings" size={13} />
        {t.pulWidzety}
      </button>
      {open && (
        <div className="pulpit-widzety__panel" role="dialog" aria-label={t.pulWidzety}>
          <div className="pulpit-widzety__opis">{t.pulWidzetyOpis}</div>
          {ustawienia.kolejnosc.map((w, i) => (
            <div key={w} className="pulpit-widzety__row">
              <label>
                <input type="checkbox" checked={!ustawienia.ukryte.includes(w)} onChange={() => przelacz(w)} />
                {nazwy[w]}
              </label>
              <button
                type="button"
                className="pulpit-icon-btn"
                disabled={i === 0}
                data-tip={t.pulWGore}
                aria-label={t.pulWGore}
                onClick={() => przesun(i, -1)}
              >
                <Icon name="arrow-up" size={13} />
              </button>
              <button
                type="button"
                className="pulpit-icon-btn"
                disabled={i === ustawienia.kolejnosc.length - 1}
                data-tip={t.pulWDol}
                aria-label={t.pulWDol}
                onClick={() => przesun(i, 1)}
              >
                <Icon name="arrow-down" size={13} />
              </button>
            </div>
          ))}
          {/* Always in its place under the counters, so there is nothing to move. */}
          <div className="pulpit-widzety__row pulpit-widzety__row--stala">
            <label>
              <input
                type="checkbox"
                checked={ustawienia.zespol}
                onChange={() => onChange({ ...ustawienia, zespol: !ustawienia.zespol })}
              />
              {t.pulWidZespolTytul}
            </label>
          </div>
          <div className="pulpit-widzety__opis">{t.pulWidZespolOpis}</div>
        </div>
      )}
    </div>
  );
};

export default Pulpit;
