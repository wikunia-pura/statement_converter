import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Adres,
  AdresPowierzchnie,
  SprawozdanieZapisane,
  Spotkanie,
  SpotkanieLokalizacja,
  ZebraniaUstawienia,
  ZebraniaWspolnota,
  Zebranie,
  ZebranieInput,
  ZEBRANIE_DOKUMENTY,
  ZebranieDokumentKlucz,
  ZebranieStatus,
  ZebranieWersja,
  ZgnJednostka,
} from '../../shared/types';
import {
  latestWersja,
  nextWersjaNumber,
  sortWersje,
  wersjaLabel,
  zawiadomienieOf,
  zebranieDane,
  ZebranieDane,
  wersjaStatusFromGotowe,
  zrodloSzablonu,
  zebranieInputOf,
} from '../../shared/zebrania';
import { formatStamp, formatTime, partsToIso, toParts } from '../../shared/calendar';
import { translations, Language } from '../translations';
import { useNotify } from '../components/Notifications';
import { useAsystentEkran } from '../asystent/AsystentContext';
import { opisZebrania } from '../../shared/asystent/ekran-zebrania';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import { FormField, FormRow, FormSection, RequiredNote } from '../components/FormSection';
import Icon from '../components/Icon';
import ModuleTabs, { ModuleTab } from '../components/ModuleTabs';
import Loader from '../components/Loader';
import Select from '../components/Select';
import SearchableSelect from '../components/SearchableSelect';
import MeetingsIllustration from '../components/MeetingsIllustration';
import ZawiadomienieModal from '../components/ZawiadomienieModal';
import Tip from '../components/Tip';
import { SpotkanieEditModal, SpotkanieKartaModal } from './Kalendarz';
import ZebranieSprawozdanie from '../components/ZebranieSprawozdanie';
import ZebranieUchwaly from '../components/ZebranieUchwaly';
import ZawiadomieniePodglad from '../components/ZawiadomieniePodglad';
import ZebraniePlan, { PlanSzablonu, planNaStart } from '../components/ZebraniePlan';
import ZebranieStatusBox from '../components/ZebranieStatusBox';
import ZebraniePodsumowanie from '../components/ZebraniePodsumowanie';
import ZebraniaUstawieniaModal from '../components/ZebraniaUstawieniaModal';
import { ZebraniaSzablonModal, ZebraniaSzablonSekcja } from '../components/ZebraniaSzablon';
import ScreenTitle from '../components/ScreenTitle';
import { LeaveCheck, useNavItem } from '../navigation';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { defaultUstawienia, foldText } from '../../shared/plan-gospodarczy';
import { reloadFromServer } from '../dataCache';
import { ipcErrorMessage, isIpcError } from '../ipcError';

type T = (typeof translations)['pl'];

interface Props {
  language: Language;
  userEmail: string;
  /**
   * Open this entry — Kalendarz's "Otwórz w Zebraniach" asked for it. A fresh
   * `nonce` makes the same entry open again.
   */
  /** Open one entry — on its summary, or on the tab named (Plany gospodarcze opens its plan). */
  openRequest?: { id: number; nonce: number; tab?: ZebranieTab } | null;
  /** The request has landed, so a later visit is not pulled back to it. */
  onOpenRequestHandled?: () => void;
  /** Show a linked entry's meeting in the Kalendarz. */
  onOpenSpotkanie?: (spotkanie: Spotkanie) => void;
  /** "Mailing → Szablony", for the notice flow when no notice template exists yet. */
  onOpenSzablony?: () => void;
  /** The Sprawozdania module — on one statement, or on its list with null. */
  onOpenSprawozdanie?: (sprawozdanieId: number | null) => void;
}

type StatusFilter = 'all' | ZebranieStatus;
type SortMode = 'nearest' | 'latest';

/** The tab name of each document, in the order the tabs show them. */
export function dokumentLabel(t: T, dokument: ZebranieDokumentKlucz): string {
  switch (dokument) {
    case 'zawiadomienie':
      return t.zebraniaTabNotice;
    case 'sprawozdanie':
      return t.zebraniaTabReports;
    case 'plan':
      return t.zebraniaTabPlan;
    case 'uchwaly':
      return t.zebraniaTabResolutions;
  }
}

/**
 * A version's status on the list: "Przygotowane" only when every document is
 * marked ready; otherwise "W przygotowaniu", and hovering it says which
 * documents are still not ready.
 */
const WersjaStatusBadge: React.FC<{ t: T; wersja: ZebranieWersja }> = ({ t, wersja }) => {
  const status = wersjaStatusFromGotowe(wersja.gotowe);
  const badge = (
    <span className={`status-badge zeb-status zeb-status--${status}`}>{zebranieStatusLabel(t, status)}</span>
  );
  const gotowych = ZEBRANIE_DOKUMENTY.filter((d) => wersja.gotowe[d] === true).length;
  if (gotowych === ZEBRANIE_DOKUMENTY.length) return badge;
  return (
    <Tip
      className="zeb-status-tip"
      ariaLabel={`${zebranieStatusLabel(t, status)} — ${t.zebraniaStatusTipCount
        .replace('{n}', String(gotowych))
        .replace('{total}', String(ZEBRANIE_DOKUMENTY.length))}`}
      content={
        <>
          <div className="tip__title">
            {zebranieStatusLabel(t, status)} ·{' '}
            {t.zebraniaStatusTipCount
              .replace('{n}', String(gotowych))
              .replace('{total}', String(ZEBRANIE_DOKUMENTY.length))}
          </div>
          <ul className="tip__docs">
            {ZEBRANIE_DOKUMENTY.map((d) => {
              const ready = wersja.gotowe[d] === true;
              return (
                <li key={d} className={ready ? 'is-ready' : undefined}>
                  <Icon name={ready ? 'check-circle' : 'clock'} size={13} />
                  {dokumentLabel(t, d)} — {ready ? t.zebraniaStatusPrzygotowane : t.zebraniaStatusW}
                </li>
              );
            })}
          </ul>
        </>
      }
    >
      {badge}
    </Tip>
  );
};

export function zebranieStatusLabel(t: T, status: ZebranieStatus): string {
  return status === 'przygotowane' ? t.zebraniaStatusPrzygotowane : t.zebraniaStatusW;
}

/** The value a time compares by; an entry with no date sorts after every dated one. */
function timeOf(dane: ZebranieDane): number | null {
  if (!dane.startsAt) return null;
  const ms = new Date(dane.startsAt).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/* ============================ Standalone entry form ============================ */

const PLACE_CUSTOM = '__custom';

/**
 * A standalone entry's own data — a meeting that is not in the Kalendarz.
 * Location from the dictionary when it is a known place (its address comes
 * along), or typed in by hand for a one-off.
 */
const ZebranieFormModal: React.FC<{
  language: Language;
  editing: Zebranie | null;
  adresy: Adres[];
  lokalizacje: SpotkanieLokalizacja[];
  isSaving: boolean;
  error: string | null;
  onSubmit: (input: ZebranieInput) => void;
  onCancel: () => void;
}> = ({ language, editing, adresy, lokalizacje, isSaving, error, onSubmit, onCancel }) => {
  const t = translations[language];
  const start = toParts(editing?.startsAt ?? null);
  const [nazwa, setNazwa] = useState(editing?.nazwa ?? '');
  const [adresId, setAdresId] = useState(editing?.adresId != null ? String(editing.adresId) : '');
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time || '18:00');
  // A place that was typed by hand (or whose dictionary entry is gone) reopens as typed.
  const initialPlace =
    editing?.lokalizacjaId != null && lokalizacje.some((l) => l.id === editing.lokalizacjaId)
      ? String(editing.lokalizacjaId)
      : editing && (editing.lokalizacjaNazwa || editing.lokalizacjaAdres)
        ? PLACE_CUSTOM
        : '';
  const [place, setPlace] = useState(initialPlace);
  const [placeNazwa, setPlaceNazwa] = useState(
    initialPlace === PLACE_CUSTOM ? (editing?.lokalizacjaNazwa ?? '') : ''
  );
  const [placeAdres, setPlaceAdres] = useState(
    initialPlace === PLACE_CUSTOM ? (editing?.lokalizacjaAdres ?? '') : ''
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const adresOptions = useMemo(
    () => [
      { value: '', label: t.zebraniaFieldAdresNone },
      ...[...adresy]
        .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'))
        .map((a) => ({ value: String(a.id), label: a.nazwa })),
    ],
    [adresy, t]
  );
  const placeOptions = useMemo(
    () => [
      { value: '', label: t.zebraniaFieldPlaceNone },
      ...lokalizacje.map((l) => ({
        value: String(l.id),
        label: l.adres ? `${l.nazwa} — ${l.adres}` : l.nazwa,
        triggerLabel: l.nazwa,
      })),
      { value: PLACE_CUSTOM, label: t.zebraniaFieldPlaceCustom },
    ],
    [lokalizacje, t]
  );

  const handleSubmit = () => {
    if (!nazwa.trim()) {
      setLocalError(t.zebraniaNameRequired);
      return;
    }
    const adres = adresId ? adresy.find((a) => String(a.id) === adresId) : undefined;
    const lok =
      place && place !== PLACE_CUSTOM ? lokalizacje.find((l) => String(l.id) === place) : undefined;
    onSubmit({
      nazwa: nazwa.trim(),
      adresId: adres?.id ?? null,
      adresNazwa: adres?.nazwa ?? '',
      lokalizacjaId: lok?.id ?? null,
      // Snapshotted with the id: the letter needs the words even if the entry goes.
      lokalizacjaNazwa: lok ? lok.nazwa : place === PLACE_CUSTOM ? placeNazwa.trim() : '',
      lokalizacjaAdres: lok ? lok.adres : place === PLACE_CUSTOM ? placeAdres.trim() : '',
      startsAt: date ? partsToIso(date, time) : null,
    });
  };

  const shownError = localError ?? error;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onCancel} ariaLabel={t.close} />
        <ModalHeader
          icon="file-check"
          title={editing ? t.zebraniaFormEdit : t.zebraniaFormNew}
          subtitle={editing ? editing.nazwa : t.zebraniaFormHint}
        />
        <div className="modal-body modal-body--sectioned">
          <FormSection
            icon="file-check"
            title={t.zebraniaSectionEntry}
            description={t.zebraniaSectionEntryDesc}
          >
            <FormField label={t.zebraniaFieldName} htmlFor="zeb-name" required>
              <input
                id="zeb-name"
                type="text"
                value={nazwa}
                placeholder={t.zebraniaFieldNamePlaceholder}
                autoFocus
                onChange={(e) => {
                  setNazwa(e.target.value);
                  if (localError) setLocalError(null);
                }}
              />
            </FormField>
            <FormField label={t.zebraniaFieldAdres}>
              <SearchableSelect
                overlay
                value={adresId}
                options={adresOptions}
                onChange={setAdresId}
                placeholder={t.zebraniaFieldAdresNone}
                searchPlaceholder={t.zebraniaFieldAdresSearch}
                emptyText={t.zebraniaNoAdresFound}
                ariaLabel={t.zebraniaFieldAdres}
              />
            </FormField>
          </FormSection>
          <FormSection
            icon="clock"
            title={t.zebraniaSectionWhen}
            description={t.zebraniaSectionWhenDesc}
          >
            <FormRow>
              <FormField label={t.zebraniaFieldDate} htmlFor="zeb-date">
                <input
                  id="zeb-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </FormField>
              <FormField label={t.zebraniaFieldTime} htmlFor="zeb-time">
                <input
                  id="zeb-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </FormField>
            </FormRow>
            <FormField label={t.zebraniaFieldPlace}>
              <Select
                overlay
                value={place}
                options={placeOptions}
                onChange={setPlace}
                ariaLabel={t.zebraniaFieldPlace}
              />
            </FormField>
            {place === PLACE_CUSTOM && (
              <FormRow>
                <FormField label={t.zebraniaFieldPlaceName} htmlFor="zeb-place-name">
                  <input
                    id="zeb-place-name"
                    type="text"
                    value={placeNazwa}
                    placeholder={t.zebraniaFieldPlaceNamePlaceholder}
                    onChange={(e) => setPlaceNazwa(e.target.value)}
                  />
                </FormField>
                <FormField label={t.zebraniaFieldPlaceAddress} htmlFor="zeb-place-address">
                  <input
                    id="zeb-place-address"
                    type="text"
                    value={placeAdres}
                    placeholder={t.zebraniaFieldPlaceAddressPlaceholder}
                    onChange={(e) => setPlaceAdres(e.target.value)}
                  />
                </FormField>
              </FormRow>
            )}
          </FormSection>
        </div>
        <ModalFooter
          error={shownError}
          note={<RequiredNote label={t.formRequiredNote} />}
          onCancel={onCancel}
          cancelLabel={t.cancel}
          onSubmit={handleSubmit}
          submitLabel={editing ? t.save : t.zebraniaFormNew}
          submitIcon={editing ? 'save' : 'plus'}
          submitDisabled={!nazwa.trim()}
          submitTitle={t.zebraniaNameRequired}
          busy={isSaving}
        />
      </div>
    </div>
  );
};

/* ================================ One version ================================ */

/** "Wersja 1.1" or "Wersja 1.1 · Po uwagach zarządu". */
function wersjaTitle(t: T, wersja: ZebranieWersja): string {
  const base = t.zebraniaVersionTitle.replace('{v}', wersjaLabel(wersja));
  return wersja.nazwa ? `${base} · ${wersja.nazwa}` : base;
}

/* ================================ Entry screen ================================ */

export type ZebranieTab = 'podsumowanie' | 'zawiadomienie' | 'sprawozdania' | 'plan' | 'uchwaly';

/** A part of the meeting that has no content yet — said plainly, not left blank. */
const TabPlaceholder: React.FC<{
  t: T;
  icon: React.ComponentProps<typeof Icon>['name'];
  title: string;
}> = ({ t, icon, title }) => (
  <div className="page-form zeb-page">
    <div className="zeb-tab-empty">
      <span className="zeb-tab-empty__icon">
        <Icon name={icon} size={22} />
      </span>
      <strong>{title}</strong>
      <p>{t.zebraniaTabEmpty}</p>
    </div>
  </div>
);

/**
 * One meeting, full screen: who and when at the top, then the version being
 * looked at, then its parts as tabs — the summary, the notice, the financial
 * statements, the budget plan and the resolutions. The version bar sits above
 * the tabs because every part is the material of one version.
 */
const ZebranieScreen: React.FC<{
  language: Language;
  locale: string;
  userEmail: string;
  zebranie: Zebranie;
  dane: ZebranieDane;
  spotkanie: Spotkanie | null;
  /** The community, for the board and the city unit of an entry without a meeting. */
  adres: Adres | null;
  jednostki: ZgnJednostka[];
  busy: boolean;
  tab: ZebranieTab;
  onTab: (tab: ZebranieTab) => void;
  lista: SprawozdanieZapisane[];
  wspolnoty: ZebraniaWspolnota[];
  ustawienia: ZebraniaUstawienia;
  /** The template meeting's plan, for a plan not yet drafted; null when there is none to start from. */
  szablonPlan: PlanSzablonu | null;
  onReload: () => Promise<void>;
  onOpenUstawienia: () => void;
  onBack: () => void;
  onEditData: () => void;
  onOpenSpotkanie?: () => void;
  onEditSpotkanie?: () => void;
  /** The linked meeting's details in a window, without leaving Zebrania. */
  onShowSpotkanie?: () => void;
  onGotowe: (wersja: ZebranieWersja, dokument: ZebranieDokumentKlucz, gotowe: boolean) => void;
  onAddRevision: () => void;
  onDeleteWersja: (wersja: ZebranieWersja) => void;
  onDelete: () => void;
  onOpenNotice: (wersja: ZebranieWersja) => void;
  onOpenSzablony?: () => void;
  onOpenSprawozdanie?: (sprawozdanieId: number | null) => void;
  onPowierzchnieAdresu?: (adresId: number, powierzchnie: AdresPowierzchnie) => void;
}> = ({
  language,
  locale,
  userEmail,
  zebranie,
  dane,
  spotkanie,
  adres,
  jednostki,
  busy,
  tab,
  onTab,
  lista,
  wspolnoty,
  ustawienia,
  szablonPlan,
  onReload,
  onOpenUstawienia,
  onBack,
  onEditData,
  onOpenSpotkanie,
  onEditSpotkanie,
  onShowSpotkanie,
  onGotowe,
  onAddRevision,
  onDeleteWersja,
  onDelete,
  onOpenNotice,
  onOpenSzablony,
  onOpenSprawozdanie,
  onPowierzchnieAdresu,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const current = latestWersja(zebranie);
  // Oldest to newest, left to right — the way the revisions were made.
  const wersje = sortWersje(zebranie.wersje);
  const next = nextWersjaNumber(zebranie.wersje);
  const place = [dane.lokalizacjaNazwa, dane.lokalizacjaAdres].filter(Boolean).join(', ');
  // Who is on the meeting: its own snapshot when it has one, the community's data otherwise.
  const zarzad = spotkanie ? spotkanie.zarzad ?? [] : adres?.zarzad ?? [];
  const zgn =
    spotkanie?.zgnNazwa ||
    (adres?.zgnJednostkaId != null ? jednostki.find((j) => j.id === adres.zgnJednostkaId)?.nazwa : '') ||
    '';
  const uczestnicy = spotkanie?.uczestnicy ?? [];

  // The current version is the one the user came for; a new revision becomes it,
  // so adding one moves the selection along.
  const [wersjaId, setWersjaId] = useState<number | null>(current?.id ?? null);
  useEffect(() => {
    if (current) setWersjaId(current.id);
  }, [current?.id]);
  const wersja = wersje.find((w) => w.id === wersjaId) ?? current;
  // The plan tab's unsaved edits: going back, to another version or tab, or
  // adding a revision (which becomes the version shown) would drop them.
  const leaveRef = useRef<LeaveCheck | null>(null);
  const leave = async (go: () => void) => {
    if (!leaveRef.current || (await leaveRef.current())) go();
  };
  const wspolnota = dane.adresNazwa
    ? (wspolnoty.find((w) => foldText(w.adresNazwa) === foldText(dane.adresNazwa)) ?? null)
    : null;

  /**
   * With a template meeting, a version without a plan gets one as soon as its
   * statement is linked — drafted with the template's cost rise and own growths
   * and the community's own ownership split, ready to correct on the Plan tab.
   */
  const planZeSzablonuPoPodpieciu = async (w: ZebranieWersja, sprawozdanieId: number) => {
    if (!szablonPlan || w.plan) return;
    try {
      const s = await window.electronAPI.getSprawozdanie(sprawozdanieId);
      if (!s?.dane) return;
      const rok = Number(s.dane.okresDo.slice(0, 4)) + 1;
      const plan = planNaStart(s.dane, ustawienia, { wskaznik: szablonPlan.plan.wskaznik }, null, szablonPlan, adres);
      // Only onto a version still without a plan: one drafted meanwhile is kept.
      await window.electronAPI.setZebranieWersjaPlan(w.id, plan, { zmieniono: null });
      notify.info(t.zebSzablonPlanAuto.replace('{nazwa}', szablonPlan.nazwa).replace('{rok}', String(rok)));
    } catch (err: unknown) {
      // A plan drafted meanwhile by somebody else is theirs to keep — nothing to say.
      if (isIpcError(err, 'concurrentEdit')) return;
      notify.error(`${t.zebSzablonPlanAutoError} ${ipcErrorMessage(err, t.errorUnexpected)}`);
    }
  };

  const tabs: (ModuleTab & { id: ZebranieTab; icon: NonNullable<ModuleTab['icon']> })[] = [
    { id: 'podsumowanie', label: t.zebraniaTabSummary, icon: 'clipboard' },
    { id: 'zawiadomienie', label: t.zebraniaTabNotice, icon: 'mail' },
    { id: 'sprawozdania', label: t.zebraniaTabReports, icon: 'book' },
    { id: 'plan', label: t.zebraniaTabPlan, icon: 'coins' },
    { id: 'uchwaly', label: t.zebraniaTabResolutions, icon: 'file-text' },
  ];
  const activeTab = tabs.find((x) => x.id === tab) ?? tabs[0];

  // The assistant reads this meeting when asked (its `biezacy_ekran` tool) — built only then, never on render.
  useAsystentEkran(() => {
    if (!wersja) return null;
    const uchwal = wersja.materialy.filter((m) => m.rodzaj === 'uchwala').length;
    const zawiadomienie = wersja.materialy.some((m) => m.rodzaj === 'zawiadomienie');
    const zawartosc: Record<ZebranieDokumentKlucz, string> = {
      zawiadomienie: zawiadomienie ? 'zawiadomienie zapisane' : 'zawiadomienia jeszcze nie ma',
      sprawozdanie: wersja.sprawozdanie
        ? `powiązane sprawozdanie: ${wersja.sprawozdanie.plikNazwa}`
        : wersja.sprawozdanieOdlaczone
          ? 'sprawozdanie odłączone ręcznie'
          : 'brak powiązanego sprawozdania',
      plan: wersja.plan ? `plan gospodarczy na rok ${wersja.plan.rok}` : 'planu jeszcze nie ma',
      uchwaly: uchwal ? `uchwał: ${uchwal}` : 'bez uchwał',
    };
    return {
      tytul: `Zebranie — ${dane.nazwa}`,
      dane: opisZebrania({
        nazwa: dane.nazwa,
        wspolnota: dane.adresNazwa,
        termin: dane.startsAt ? formatStamp(dane.startsAt, locale) : null,
        miejsce: place,
        zKalendarza: dane.zKalendarza,
        wersja: wersjaLabel(wersja),
        nazwaWersji: wersja.nazwa,
        czyBiezaca: wersja.id === current?.id,
        liczbaWersji: wersje.length,
        status: zebranieStatusLabel(t, wersja.status),
        zakladka: activeTab.label,
        dokumenty: ZEBRANIE_DOKUMENTY.map((k) => ({
          nazwa: dokumentLabel(t, k),
          gotowe: wersja.gotowe[k] === true,
          zawartosc: zawartosc[k],
        })),
      }),
    };
  });

  /** One document's ready mark, at the foot of its tab. */
  const statusBoxFor = (dokument: ZebranieDokumentKlucz) =>
    wersja ? (
      <ZebranieStatusBox
        language={language}
        wersja={wersja}
        dokument={dokument}
        busy={busy}
        onChange={(d, gotowe) => onGotowe(wersja, d, gotowe)}
      />
    ) : null;

  const notice = (
    <div className="page-form zeb-page">
      <FormSection
        icon="calendar"
        title={t.zebraniaDetailData}
        aside={
          dane.zKalendarza ? (
            <div className="form-section__actions">
              {spotkanie && onOpenSpotkanie && (
                <button
                  type="button"
                  className="button button-small button-subtle"
                  onClick={onOpenSpotkanie}
                >
                  <Icon name="calendar" size={13} /> {t.zebraniaShowInCalendar}
                </button>
              )}
              {spotkanie && onEditSpotkanie && (
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={onEditSpotkanie}
                >
                  <Icon name="edit" size={13} /> {t.zebraniaEditInCalendar}
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={onEditData}
              disabled={busy}
            >
              <Icon name="edit" size={13} /> {t.zebraniaEditData}
            </button>
          )
        }
      >
        <dl className="facts">
          <dt>{t.zebraniaFieldWhen}</dt>
          <dd>{dane.startsAt ? formatStamp(dane.startsAt, locale) : t.zebraniaNoDate}</dd>
          <dt>{t.zebraniaFieldAdres}</dt>
          <dd>{dane.adresNazwa || t.zebraniaNoAdres}</dd>
          <dt>{t.zebraniaFieldPlace}</dt>
          <dd>{place || '—'}</dd>
          <dt>{t.zebraniaFieldBoard}</dt>
          <dd>{zarzad.length > 0 ? zarzad.map((o) => o.imieNazwisko || o.email).join(', ') : '—'}</dd>
          <dt>{t.zebraniaFieldZgn}</dt>
          <dd>{zgn || '—'}</dd>
          <dt>{t.zebraniaFieldParticipants}</dt>
          <dd>{uczestnicy.length > 0 ? uczestnicy.map((u) => u.displayName || u.email).join(', ') : '—'}</dd>
        </dl>
      </FormSection>

      {wersja && (
        <ZawiadomieniePodglad
          key={wersja.id}
          language={language}
          locale={locale}
          notice={zawiadomienieOf(wersja)}
          wersja={wersja}
          dane={dane}
          busy={busy}
          onOpenNotice={() => onOpenNotice(wersja)}
        />
      )}

      {statusBoxFor('zawiadomienie')}
    </div>
  );

  return (
    <>
      <div className="zeb-screen-head">
        <div className="zeb-screen-head__row">
          <ScreenTitle
            backLabel={t.zebraniaBack}
            crumb={t.zebrania}
            onBack={() => void leave(onBack)}
            title={dane.nazwa || '—'}
            meta={
              <>
              {dane.zKalendarza ? (
                <button
                  type="button"
                  className="status-badge zeb-link zeb-link--kal zeb-link--button"
                  onClick={onShowSpotkanie}
                  disabled={!spotkanie}
                  data-tip={t.zebraniaLinkedOpenHint}
                >
                  <Icon name="calendar" size={11} /> {t.zebraniaLinked}
                </button>
              ) : (
                <span className="status-badge zeb-link" data-tip={t.zebraniaStandaloneHint}>
                  {t.zebraniaStandalone}
                </span>
              )}
              <span>
                <Icon name="clock" size={13} />{' '}
                {dane.startsAt ? formatStamp(dane.startsAt, locale) : t.zebraniaNoDate}
              </span>
              <span>
                <Icon name="building" size={13} /> {dane.adresNazwa || t.zebraniaNoAdres}
              </span>
              {place && (
                <span>
                  <Icon name="map-pin" size={13} /> {place}
                </span>
              )}
              </>
            }
          />
          <button
            type="button"
            className="button button-small button-ghost icon-danger"
            onClick={onDelete}
            disabled={busy}
          >
            <Icon name="trash" size={13} /> {t.zebraniaDelete}
          </button>
        </div>

        <div className="zeb-vbar">
          <span className="zeb-vbar__label">{t.zebraniaVersions}</span>
          <div className="zeb-vtabs" role="tablist" aria-label={t.zebraniaVersions}>
            {wersje.map((w) => (
              <button
                key={w.id}
                type="button"
                role="tab"
                aria-selected={wersja?.id === w.id}
                className={`zeb-vtab${wersja?.id === w.id ? ' is-active' : ''}`}
                data-tip={`${wersjaTitle(t, w)} — ${zebranieStatusLabel(t, w.status)}`}
                onClick={() => {
                  if (w.id !== wersja?.id) void leave(() => setWersjaId(w.id));
                }}
              >
                <span className={`zeb-vtab__dot zeb-vtab__dot--${w.status}`} aria-hidden="true" />
                <span className="zeb-vtab__num">{wersjaLabel(w)}</span>
                {w.nazwa && <span className="zeb-vtab__name">{w.nazwa}</span>}
                {current?.id === w.id && (
                  <span className="zeb-vtab__current">{t.zebraniaCurrent}</span>
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => void leave(onAddRevision)}
            disabled={busy || !current}
            data-tip={
              current
                ? t.zebraniaAddRevisionHint
                    .replace('{v}', `${next.major}.${next.minor}`)
                    .replace('{from}', wersjaLabel(current))
                : undefined
            }
          >
            <Icon name="plus" size={13} /> {t.zebraniaAddRevision}
          </button>
          {wersja && (
            <button
              type="button"
              className="button button-small button-ghost icon-danger"
              onClick={() => onDeleteWersja(wersja)}
              disabled={busy || wersje.length <= 1}
              data-tip={wersje.length <= 1 ? t.zebraniaDeleteVersionOnly : undefined}
            >
              <Icon name="trash" size={13} />{' '}
              {t.zebraniaDeleteVersion.replace('{v}', wersjaLabel(wersja))}
            </button>
          )}
        </div>
      </div>
      <ModuleTabs
        tabs={tabs}
        active={activeTab.id}
        onChange={(id) => {
          if (id !== activeTab.id) void leave(() => onTab(id as ZebranieTab));
        }}
      />
      <div className="content-body">
        {activeTab.id === 'zawiadomienie' ? (
          notice
        ) : activeTab.id === 'podsumowanie' && wersja ? (
          <ZebraniePodsumowanie
            key={wersja.id}
            language={language}
            locale={locale}
            wersja={wersja}
            dane={dane}
            onTab={onTab}
          />
        ) : activeTab.id === 'sprawozdania' && wersja ? (
          <ZebranieSprawozdanie
            key={wersja.id}
            language={language}
            locale={locale}
            wersja={wersja}
            biezaca={wersja.id === current?.id}
            adresNazwa={dane.adresNazwa}
            wspolnota={wspolnota}
            lista={lista}
            dataZebrania={dane.startsAt}
            onChanged={onReload}
            onOpenSprawozdanie={(id) => onOpenSprawozdanie?.(id)}
            statusBox={statusBoxFor('sprawozdanie')}
            onLinked={szablonPlan && !wersja.plan ? (id) => planZeSzablonuPoPodpieciu(wersja, id) : undefined}
          />
        ) : activeTab.id === 'plan' && wersja ? (
          <ZebraniePlan
            key={wersja.id}
            language={language}
            locale={locale}
            wersja={wersja}
            adres={adres}
            onPowierzchnieAdresu={onPowierzchnieAdresu}
            ustawienia={ustawienia}
            dataZebrania={dane.startsAt}
            onChanged={onReload}
            statusBox={statusBoxFor('plan')}
            onGoToSprawozdania={() => onTab('sprawozdania')}
            onOpenUstawienia={onOpenUstawienia}
            szablon={szablonPlan}
            leaveRef={leaveRef}
          />
        ) : activeTab.id === 'uchwaly' && wersja ? (
          <ZebranieUchwaly
            key={wersja.id}
            language={language}
            locale={locale}
            userEmail={userEmail}
            zebranie={zebranie}
            wersja={wersja}
            dane={dane}
            onChanged={onReload}
            statusBox={statusBoxFor('uchwaly')}
            onOpenSzablony={onOpenSzablony}
          />
        ) : (
          <TabPlaceholder t={t} icon={activeTab.icon} title={activeTab.label} />
        )}
      </div>
    </>
  );
};

/* ================================== The view ================================== */

/**
 * "Zebrania" — the materials for each meeting, version by version.
 *
 * An entry is either a Kalendarz meeting's (made by "Przygotuj materiały" on
 * its card, its date and place read live from the meeting) or a standalone one
 * typed in here for a meeting the calendar does not have. Each entry holds
 * versions — 1.0, then 1.1 … for corrections after the meeting — and each
 * version its own notice and its own "W przygotowaniu" / "Przygotowane". The
 * newest version and the meeting's materials status are kept in step by the
 * main process; this view only reloads after it asks for a change.
 */
const Zebrania: React.FC<Props> = ({
  language,
  userEmail,
  openRequest = null,
  onOpenRequestHandled,
  onOpenSpotkanie,
  onOpenSzablony,
  onOpenSprawozdanie,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const locale = language === 'en' ? 'en-GB' : 'pl-PL';

  /** The linked meeting being edited in its own form, without leaving Zebrania. */
  const [editSpotkanie, setEditSpotkanie] = useState<Spotkanie | null>(null);
  /** The linked meeting shown read-only, from the "z kalendarza" badge. */
  const [szczegoly, setSzczegoly] = useState<Spotkanie | null>(null);
  const [zebrania, setZebrania] = useState<Zebranie[]>([]);
  const [spotkania, setSpotkania] = useState<Spotkanie[]>([]);
  const [lokalizacje, setLokalizacje] = useState<SpotkanieLokalizacja[]>([]);
  const [adresy, setAdresy] = useState<Adres[]>([]);
  const [jednostki, setJednostki] = useState<ZgnJednostka[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('nearest');
  /**
   * The entry open on its own screen — by id, so a reload shows its new state —
   * kept as a step of the app's history, so Back returns to the list.
   */
  const navItem = useNavItem();
  const detailId = navItem.item && /^\d+$/.test(navItem.item) ? Number(navItem.item) : null;
  const [detailTab, setDetailTab] = useState<ZebranieTab>('podsumowanie');
  const [form, setForm] = useState<{ editing: Zebranie | null } | null>(null);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ zebranie: Zebranie; wersjaId: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lista, setLista] = useState<SprawozdanieZapisane[]>([]);
  const [wspolnoty, setWspolnoty] = useState<ZebraniaWspolnota[]>([]);
  const [ustawienia, setUstawienia] = useState<ZebraniaUstawienia>(() => defaultUstawienia());
  const [ustawieniaOpen, setUstawieniaOpen] = useState(false);
  const [szablonOpen, setSzablonOpen] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  /** Open an entry's own screen, on its first tab. Its name joins the history entry once it is loaded. */
  const openDetail = (id: number) => {
    navItem.open(String(id), '');
    setDetailTab('podsumowanie');
  };

  /**
   * Overlapping reloads: the newest answer wins. `coreSeq` is the entries and
   * meetings' own — a small write reloads only those two (`reloadCore`), and a
   * full load that started before it must not put the older lists back.
   */
  const loadSeq = useRequestSeq();
  const coreSeq = useRequestSeq();
  /** `reloadEntry`'s own: it must not cut short a full load's loader, nor be undone by an older one. */
  const entrySeq = useRequestSeq();

  const load = async (silent = false) => {
    const ticket = loadSeq.next();
    const coreTicket = coreSeq.next();
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      const [z, s, l, a, sp, w, u, j] = await Promise.all([
        window.electronAPI.getZebrania(),
        window.electronAPI.getSpotkania(),
        window.electronAPI.getSpotkaniaLokalizacje(),
        window.electronAPI.getAdresy(),
        window.electronAPI.getSprawozdaniaLista(),
        window.electronAPI.getZebraniaWspolnoty(),
        window.electronAPI.getZebraniaUstawienia(),
        window.electronAPI.mailingGetZgn().catch((): ZgnJednostka[] | null => null),
      ]);
      if (!loadSeq.isLatest(ticket)) return;
      if (coreSeq.isLatest(coreTicket)) {
        setZebrania(z);
        setSpotkania(s);
      }
      setLokalizacje(l);
      setAdresy(a);
      setLista(sp);
      setWspolnoty(w);
      setUstawienia(u);
      // A failed units read keeps the previous list (the "—" for a ZGN name would be a wrong answer) and says so.
      if (j) setJednostki(j);
      else notify.error(t.zebraniaLoadError);
    } catch {
      if (loadSeq.isLatest(ticket)) notify.error(t.zebraniaLoadError);
    } finally {
      // An older load ending must not end the newer one's loader.
      if (loadSeq.isLatest(ticket)) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  };

  /**
   * After a write that can only have moved entries and their meetings — a
   * document marked ready, a version added or deleted, a meeting edited from
   * here (main keeps the meeting's materials status and the newest version in
   * step) — those two lists, not all eight. With `id` the write was to that one
   * entry: it alone is read back and put in place of the copy on screen; the
   * meetings come from main's cache unless the write moved one.
   */
  const reloadCore = async (id?: number): Promise<boolean> => {
    const ticket = coreSeq.next();
    try {
      const [z, s] = await Promise.all([
        id === undefined ? window.electronAPI.getZebrania() : window.electronAPI.getZebranie(id),
        window.electronAPI.getSpotkania(),
      ]);
      if (id !== undefined) {
        // Applied whatever came since: it is the entry just written, read after the write.
        putZebranie(id, z as Zebranie | null);
      } else if (coreSeq.isLatest(ticket)) {
        setZebrania(z as Zebranie[]);
      }
      if (coreSeq.isLatest(ticket)) setSpotkania(s);
      return true;
    } catch {
      if (coreSeq.isLatest(ticket)) notify.error(t.zebraniaLoadError);
      return false;
    }
  };

  /** One entry in place of the copy on screen — a new one first, as the table orders them; null takes it off. */
  const putZebranie = (id: number, row: Zebranie | null) =>
    setZebrania((prev) => {
      if (!row) return prev.filter((z) => z.id !== id);
      return prev.some((z) => z.id === id) ? prev.map((z) => (z.id === id ? row : z)) : [row, ...prev];
    });

  /**
   * After a write inside one entry's screen — its statement, plan, resolutions
   * or notice: that entry, the meetings, and the two lists those tabs can also
   * write (the statement library and the communities' vDom links). Not the
   * places, addresses, units and settings the full load reads.
   */
  const reloadEntry = async (id: number) => {
    const ticket = entrySeq.next();
    await Promise.all([
      reloadCore(id),
      (async () => {
        try {
          const [sp, w] = await Promise.all([
            window.electronAPI.getSprawozdaniaLista(),
            window.electronAPI.getZebraniaWspolnoty(),
          ]);
          if (!entrySeq.isLatest(ticket)) return;
          setLista(sp);
          setWspolnoty(w);
        } catch {
          if (entrySeq.isLatest(ticket)) notify.error(t.zebraniaLoadError);
        }
      })(),
    ]);
  };

  /** Areas saved from a plan's header: that one address in step, nothing reloaded under the open plan. */
  const onPowierzchnieAdresu = (adresId: number, powierzchnie: AdresPowierzchnie) =>
    setAdresy((prev) => prev.map((a) => (a.id === adresId ? { ...a, powierzchnie } : a)));

  // "Otwórz w Zebraniach" from a meeting card: open that entry once it is loaded.
  useEffect(() => {
    if (!openRequest || isLoading) return;
    if (zebrania.some((z) => z.id === openRequest.id)) {
      // The app has already opened its history entry; this sets the tab asked for.
      setDetailTab(openRequest.tab ?? 'podsumowanie');
    } else {
      notify.warning(t.zebraniaMissing);
      navItem.close();
    }
    onOpenRequestHandled?.();
    // Only a new request opens an entry; later reloads must not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest, isLoading]);

  /* -------------------------------- Derived -------------------------------- */

  const rows = useMemo(
    () =>
      zebrania.map((z) => ({
        zebranie: z,
        dane: zebranieDane(z, spotkania, lokalizacje),
        wersja: latestWersja(z),
      })),
    [zebrania, spotkania, lokalizacje]
  );

  const counts = useMemo(() => {
    const c = { all: rows.length, w_przygotowaniu: 0, przygotowane: 0 };
    for (const r of rows) if (r.wersja) c[r.wersja.status] += 1;
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (statusFilter !== 'all' && r.wersja?.status !== statusFilter) return false;
      if (!q) return true;
      return [r.dane.nazwa, r.dane.adresNazwa, r.dane.lokalizacjaNazwa, r.dane.lokalizacjaAdres]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    // "Nearest first": what is coming up, soonest first, then what is behind
    // us, most recent first — the order the office works through them in.
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const today = startOfToday.getTime();
    return filtered.sort((a, b) => {
      const ta = timeOf(a.dane);
      const tb = timeOf(b.dane);
      if (ta === null || tb === null) {
        if (ta === tb) return b.zebranie.id - a.zebranie.id;
        return ta === null ? 1 : -1;
      }
      if (sortMode === 'latest') return tb - ta;
      const fa = ta >= today;
      const fb = tb >= today;
      if (fa !== fb) return fa ? -1 : 1;
      return fa ? ta - tb : tb - ta;
    });
  }, [rows, search, statusFilter, sortMode]);

  const detail = detailId != null ? (rows.find((r) => r.zebranie.id === detailId) ?? null) : null;

  /** The template meeting ("Zebranie-szablon") as it stands now — read live, like the main process does. */
  const zrodlo = useMemo(
    () => zrodloSzablonu(zebrania, spotkania, lokalizacje, ustawienia.szablonAdresNazwa),
    [zebrania, spotkania, lokalizacje, ustawienia.szablonAdresNazwa]
  );

  // The history entry names the meeting, for the Back/Forward tooltips — also
  // when it was opened by id from elsewhere, or just created.
  useEffect(() => {
    if (detail) navItem.replace(String(detail.zebranie.id), detail.dane.nazwa || '—');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.zebranie.id, detail?.dane.nazwa]);
  const spotkanieOf = (z: Zebranie): Spotkanie | null =>
    z.spotkanieId != null ? (spotkania.find((s) => s.id === z.spotkanieId) ?? null) : null;

  /* -------------------------------- Actions -------------------------------- */

  const handleFormSubmit = async (input: ZebranieInput) => {
    if (!form) return;
    setFormSaving(true);
    setFormError(null);
    try {
      let savedId: number;
      if (form.editing) {
        savedId = form.editing.id;
        // Over the entry as the form loaded it: fields saved since by somebody else are not overwritten.
        await window.electronAPI.updateZebranie(form.editing.id, input, zebranieInputOf(form.editing));
        notify.success(t.zebraniaSaved);
      } else {
        const created = await window.electronAPI.addZebranie(input);
        savedId = created.id;
        openDetail(created.id);
        notify.success(t.zebraniaCreated);
      }
      setForm(null);
      await reloadCore(savedId);
    } catch (err: unknown) {
      if (form.editing && isIpcError(err, 'concurrentEdit')) {
        // Nothing was written. The form keeps the person's fields and takes the
        // entry as it now is, so "Zapisz" again saves over it knowingly.
        const id = form.editing.id;
        const fresh = await window.electronAPI.getZebranie(id).catch(() => null);
        if (fresh) setForm((prev) => (prev?.editing?.id === id ? { editing: fresh } : prev));
        setFormError(t.zebraniaConflict);
      } else {
        setFormError(ipcErrorMessage(err, t.zebraniaSaveError));
      }
    } finally {
      setFormSaving(false);
    }
  };

  /** Busy, write, reload, report — the same shape for every small action. `id`: the entry it wrote to. */
  const run = async (action: () => Promise<unknown>, done: string, id?: number): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected));
      setBusy(false);
      return false;
    }
    try {
      // The write is done; a failed read-back already told the person so, so no "done" on top of it.
      if (await reloadCore(id)) notify.success(done);
    } finally {
      setBusy(false);
    }
    return true;
  };

  const handleSzablon = async (szablonAdresNazwa: string) => {
    setBusy(true);
    try {
      // Over the settings as they are now, not the copy loaded earlier: other fields saved since stay.
      const next = { ...(await window.electronAPI.getZebraniaUstawienia()), szablonAdresNazwa };
      await window.electronAPI.setZebraniaUstawienia(next);
      setUstawienia(next);
      notify.success(szablonAdresNazwa ? t.zebSzablonSaved.replace('{nazwa}', szablonAdresNazwa) : t.zebSzablonCleared);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected));
    } finally {
      setBusy(false);
    }
  };

  const handleGotowe = (wersja: ZebranieWersja, dokument: ZebranieDokumentKlucz, gotowe: boolean) =>
    run(
      () => window.electronAPI.setZebranieDokumentGotowe(wersja.id, dokument, gotowe),
      t.zebraniaStatusSaved,
      wersja.zebranieId,
    );

  const handleAddRevision = async (zebranie: Zebranie) => {
    const current = latestWersja(zebranie);
    if (!current) return;
    const next = nextWersjaNumber(zebranie.wersje);
    const v = `${next.major}.${next.minor}`;
    const message =
      t.zebraniaAddRevisionConfirm.replace('{v}', v).replace('{from}', wersjaLabel(current)) +
      (zebranie.spotkanieId != null ? t.zebraniaAddRevisionLinkedNote : '');
    if (!(await notify.confirm(message, { confirmLabel: t.zebraniaAddRevision }))) return;
    await run(
      async () => {
        const created = await window.electronAPI.addZebranieWersja(zebranie.id);
        return created;
      },
      t.zebraniaRevisionAdded.replace('{v}', v),
      zebranie.id,
    );
  };

  const handleDeleteWersja = async (wersja: ZebranieWersja) => {
    const v = wersjaLabel(wersja);
    if (
      !(await notify.confirm(t.zebraniaDeleteVersionConfirm.replace('{v}', v), {
        danger: true,
        confirmLabel: t.delete,
      }))
    )
      return;
    await run(
      () => window.electronAPI.deleteZebranieWersja(wersja.id),
      t.zebraniaVersionDeleted.replace('{v}', v),
      wersja.zebranieId,
    );
  };

  const handleDelete = async (zebranie: Zebranie, dane: ZebranieDane) => {
    const message =
      t.zebraniaDeleteConfirm.replace('{name}', dane.nazwa || '—') +
      (zebranie.spotkanieId != null ? t.zebraniaDeleteLinkedNote : '');
    if (!(await notify.confirm(message, { danger: true, confirmLabel: t.delete }))) return;
    // The entry screen stays open if the delete fails; from the list there is nothing to close.
    const deleted = await run(() => window.electronAPI.deleteZebranie(zebranie.id), t.zebraniaDeleted, zebranie.id);
    if (deleted && detailId === zebranie.id) navItem.close();
  };

  /* ------------------------------- Rendering ------------------------------- */

  if (isLoading) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  const renderRow = ({ zebranie, dane, wersja }: (typeof rows)[number]) => {
    const start = dane.startsAt ? new Date(dane.startsAt) : null;
    const validStart = !!start && !Number.isNaN(start.getTime());
    const spotkanie = spotkanieOf(zebranie);
    const place = [dane.lokalizacjaNazwa, dane.lokalizacjaAdres].filter(Boolean).join(', ');
    // Work on the documents starts when the meeting's Kalendarz card says
    // "Przygotuj". Before that (no materials, or needed but not yet started)
    // the entry is shown as not started and cannot be opened.
    const bezMaterialow =
      !!spotkanie &&
      (spotkanie.materialyStatus === 'brak' || spotkanie.materialyStatus === 'potrzebne');
    const open = () => {
      if (!bezMaterialow) openDetail(zebranie.id);
    };
    return (
      <li key={zebranie.id}>
        <div
          className={`zeb-row${bezMaterialow ? ' zeb-row--off' : wersja ? ` zeb-row--${wersja.status}` : ''}`}
          role="button"
          tabIndex={bezMaterialow ? -1 : 0}
          aria-disabled={bezMaterialow || undefined}
          onClick={open}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              open();
            }
          }}
        >
          <div className={`zeb-date${validStart ? '' : ' is-empty'}`}>
            {validStart ? (
              <>
                <span className="zeb-date__day">{start!.getDate()}</span>
                <span className="zeb-date__month">
                  {start!.toLocaleDateString(locale, { month: 'short' })} {start!.getFullYear()}
                </span>
                <span className="zeb-date__time">{formatTime(dane.startsAt!, locale)}</span>
              </>
            ) : (
              <span className="zeb-date__none">{t.zebraniaNoDate}</span>
            )}
          </div>
          <div className="zeb-row__main">
            <span className="zeb-row__name">{dane.nazwa || '—'}</span>
            <span className="zeb-row__meta">
              <span>
                <Icon name="building" size={13} /> {dane.adresNazwa || t.zebraniaNoAdres}
              </span>
              {place && (
                <span>
                  <Icon name="map-pin" size={13} /> {place}
                </span>
              )}
            </span>
          </div>
          <div className="zeb-row__side">
            {dane.zKalendarza && spotkanie ? (
              <button
                type="button"
                className="status-badge zeb-link zeb-link--kal zeb-link--button"
                data-tip={t.zebraniaLinkedOpenHint}
                onClick={(e) => {
                  e.stopPropagation();
                  setSzczegoly(spotkanie);
                }}
              >
                <Icon name="calendar" size={11} /> {t.zebraniaLinked}
              </button>
            ) : dane.zKalendarza ? (
              <span className="status-badge zeb-link zeb-link--kal">
                <Icon name="calendar" size={11} /> {t.zebraniaLinked}
              </span>
            ) : (
              <span className="status-badge zeb-link" data-tip={t.zebraniaStandaloneHint}>
                {t.zebraniaStandalone}
              </span>
            )}
            {bezMaterialow ? (
              <Tip
                className="zeb-status-tip"
                ariaLabel={
                  spotkanie!.materialyStatus === 'brak' ? t.zebraniaNoMaterialsHint : t.zebraniaNotStartedHint
                }
                content={
                  <>
                    <div className="tip__title">{t.zebraniaNoMaterials}</div>
                    <div>
                      {spotkanie!.materialyStatus === 'brak'
                        ? t.zebraniaNoMaterialsHint
                        : t.zebraniaNotStartedHint}
                    </div>
                  </>
                }
              >
                <button
                  type="button"
                  className="status-badge status-neutral zeb-link--button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSzczegoly(spotkanie!);
                  }}
                >
                  {t.zebraniaNoMaterials}
                </button>
              </Tip>
            ) : (
              wersja && <WersjaStatusBadge t={t} wersja={wersja} />
            )}
            {/* Offered on every row — also one that cannot be opened (no materials
                yet) or whose Kalendarz meeting is gone. */}
            <button
              type="button"
              className="button button-ghost button-icon icon-danger zeb-row__delete"
              disabled={busy}
              aria-label={`${t.zebraniaDelete}: ${dane.nazwa || '—'}`}
              onClick={(e) => {
                e.stopPropagation();
                void handleDelete(zebranie, dane);
              }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <Icon name="trash" size={15} />
            </button>
            <Icon name="chevron-right" size={16} className={bezMaterialow ? 'zeb-row__chevron-off' : undefined} />
          </div>
        </div>
      </li>
    );
  };

  const statusOptions: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: t.zebraniaFilterAll, count: counts.all },
    { key: 'w_przygotowaniu', label: t.zebraniaStatusW, count: counts.w_przygotowaniu },
    { key: 'przygotowane', label: t.zebraniaStatusPrzygotowane, count: counts.przygotowane },
  ];
  const sortOptions: { key: SortMode; label: string }[] = [
    { key: 'nearest', label: t.zebraniaSortNearest },
    { key: 'latest', label: t.zebraniaSortLatest },
  ];

  /** Edit forms and the notice open over either screen — the list or one entry's. */
  const modals = (
    <>
      {szczegoly && (
        <SpotkanieKartaModal
          key={szczegoly.id}
          language={language}
          userEmail={userEmail}
          spotkanieId={szczegoly.id}
          onOpenSzablony={onOpenSzablony}
          // The card starts from what this screen holds instead of loading the calendar.
          preloaded={{ spotkania, lokalizacje, adresy, zgnJednostki: jednostki, zebrania }}
          onClose={() => {
            setSzczegoly(null);
            // Whatever was clicked on the card (materials step, date) shows here too.
            void reloadCore();
          }}
        />
      )}

      {editSpotkanie && (
        <SpotkanieEditModal
          key={editSpotkanie.id}
          language={language}
          userEmail={userEmail}
          spotkanie={editSpotkanie}
          preloaded={{ spotkania, lokalizacje, adresy, zgnJednostki: jednostki }}
          onSaved={() => {
            setEditSpotkanie(null);
            void reloadCore();
          }}
          onCancel={() => setEditSpotkanie(null)}
        />
      )}

      {form && (
        <ZebranieFormModal
          key={form.editing ? `edit-${form.editing.id}` : 'new'}
          language={language}
          editing={form.editing}
          adresy={adresy}
          lokalizacje={lokalizacje}
          isSaving={formSaving}
          error={formError}
          onSubmit={(input) => void handleFormSubmit(input)}
          onCancel={() => {
            setForm(null);
            setFormError(null);
          }}
        />
      )}

      {notice && (
        <ZawiadomienieModal
          key={`${notice.zebranie.id}-${notice.wersjaId}`}
          language={language}
          userEmail={userEmail}
          zebranie={notice.zebranie}
          wersjaId={notice.wersjaId}
          onClose={() => setNotice(null)}
          onChanged={() => void reloadCore(notice.zebranie.id)}
          onOpenSzablony={onOpenSzablony}
        />
      )}

      {ustawieniaOpen && (
        <ZebraniaUstawieniaModal
          language={language}
          value={ustawienia}
          onSaved={(value) => {
            setUstawienia(value);
            setUstawieniaOpen(false);
          }}
          onClose={() => setUstawieniaOpen(false)}
        />
      )}
      {szablonOpen && zrodlo && (
        <ZebraniaSzablonModal
          language={language}
          locale={locale}
          userEmail={userEmail}
          rows={rows}
          zrodlo={zrodlo}
          ustawienia={ustawienia}
          onClose={() => setSzablonOpen(false)}
          onDone={() => load(true)}
        />
      )}
    </>
  );

  if (detail) {
    return (
      <>
        <ZebranieScreen
          key={detail.zebranie.id}
          language={language}
          locale={locale}
          userEmail={userEmail}
          zebranie={detail.zebranie}
          dane={detail.dane}
          spotkanie={spotkanieOf(detail.zebranie)}
          adres={detail.dane.adresId != null ? adresy.find((a) => a.id === detail.dane.adresId) ?? null : null}
          jednostki={jednostki}
          busy={busy}
          tab={detailTab}
          onTab={setDetailTab}
          lista={lista}
          wspolnoty={wspolnoty}
          ustawienia={ustawienia}
          szablonPlan={zrodlo?.plan ? { plan: zrodlo.plan, nazwa: zrodlo.dane.adresNazwa } : null}
          onReload={() => reloadEntry(detail.zebranie.id)}
          onOpenUstawienia={() => setUstawieniaOpen(true)}
          onBack={() => navItem.close()}
          onEditData={() => {
            setFormError(null);
            setForm({ editing: detail.zebranie });
          }}
          onOpenSpotkanie={
            onOpenSpotkanie
              ? () => {
                  const s = spotkanieOf(detail.zebranie);
                  if (s) onOpenSpotkanie(s);
                }
              : undefined
          }
          onEditSpotkanie={() => {
            const s = spotkanieOf(detail.zebranie);
            if (s) setEditSpotkanie(s);
          }}
          onShowSpotkanie={() => {
            const s = spotkanieOf(detail.zebranie);
            if (s) setSzczegoly(s);
          }}
          onGotowe={(w, d, gotowe) => void handleGotowe(w, d, gotowe)}
          onAddRevision={() => void handleAddRevision(detail.zebranie)}
          onDeleteWersja={(w) => void handleDeleteWersja(w)}
          onDelete={() => void handleDelete(detail.zebranie, detail.dane)}
          onOpenNotice={(w) => setNotice({ zebranie: detail.zebranie, wersjaId: w.id })}
          onOpenSzablony={onOpenSzablony}
          onOpenSprawozdanie={onOpenSprawozdanie}
          onPowierzchnieAdresu={onPowierzchnieAdresu}
        />
        {modals}
      </>
    );
  }

  return (
    <div className="content-body">
      <div className="zad-head zeb-head">
        <div className="zeb-head__id">
          <MeetingsIllustration className="zeb-head__art" />
          <div>
            <h2 className="page-hero__title">{t.zebraniaTitle}</h2>
            <p className="page-hero__text">{t.zebraniaHint}</p>
          </div>
        </div>
        <div className="zeb-head__actions">
          <button
            type="button"
            className="ksieg-nav-arrow"
            onClick={() => void reloadFromServer(() => load(true))}
            disabled={isRefreshing}
            data-tip={t.zebraniaRefresh}
            aria-label={t.zebraniaRefresh}
          >
            <Icon name="refresh" size={16} />
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setUstawieniaOpen(true)}
          >
            <Icon name="settings" size={14} /> {t.zebraniaSettings}
          </button>
          <button
            className="button button-primary"
            onClick={() => {
              setFormError(null);
              setForm({ editing: null });
            }}
          >
            <Icon name="plus" size={14} /> {t.zebraniaAdd}
          </button>
        </div>
      </div>

      {zebrania.length === 0 ? (
        <div className="zeb-empty">
          <MeetingsIllustration className="zeb-empty__art" />
          <strong>{t.zebraniaEmptyTitle}</strong>
          <p>{t.zebraniaEmptyText}</p>
          <ul>
            <li>{t.zebraniaEmptyWay1}</li>
            <li>{t.zebraniaEmptyWay2}</li>
          </ul>
          <button
            className="button button-primary"
            onClick={() => {
              setFormError(null);
              setForm({ editing: null });
            }}
          >
            <Icon name="plus" size={14} /> {t.zebraniaAdd}
          </button>
        </div>
      ) : (
        <>
          <ZebraniaSzablonSekcja
            language={language}
            locale={locale}
            rows={rows}
            ustawienia={ustawienia}
            zrodlo={zrodlo}
            busy={busy}
            onChange={(n) => void handleSzablon(n)}
            onOpen={openDetail}
            onApply={() => setSzablonOpen(true)}
          />
          <div className="zeb-toolbar">
            <div className="ksieg-search">
              <Icon name="search" size={15} />
              <input
                type="text"
                placeholder={t.zebraniaSearch}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  data-tip={t.close}
                  aria-label={t.close}
                >
                  <Icon name="x" size={14} />
                </button>
              )}
            </div>
            <div className="zad-seg" role="group" aria-label={t.zebraniaFilterStatus}>
              {statusOptions.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  className={`zad-seg__btn${statusFilter === o.key ? ' is-active' : ''}${
                    o.count === 0 ? ' is-empty' : ''
                  }`}
                  aria-pressed={statusFilter === o.key}
                  onClick={() => setStatusFilter(o.key)}
                >
                  {o.label}
                  <span className="zad-seg__count">{o.count}</span>
                </button>
              ))}
            </div>
            <div className="zad-seg" role="group" aria-label={t.zebraniaSort}>
              {sortOptions.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  className={`zad-seg__btn${sortMode === o.key ? ' is-active' : ''}`}
                  aria-pressed={sortMode === o.key}
                  onClick={() => setSortMode(o.key)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="zeb-nomatch">
              <Icon name="search" size={18} /> {t.zebraniaNoMatch}
            </div>
          ) : (
            <ul className="zeb-list">{visible.map(renderRow)}</ul>
          )}
        </>
      )}

      {modals}
    </div>
  );
};

export default Zebrania;
