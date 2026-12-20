import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Adres,
  PodatkiPitImportResult,
  PodatkiPitPlikiResult,
  PodatkiPitPostep,
  PodpisCertyfikat,
  PodpisWybor,
} from '../../shared/types';
import {
  OPIS_ZARZADU,
  PIT_RODZAJE_NR_ID,
  PIT_TYTULY,
  PitDane,
  PitMiesiace,
  PitOsoba,
  PitPit4R,
  PitProblem,
  PitStan,
  PitTytul,
  PodatekPit,
  URZAD_DOMYSLNY,
  dataZPesela,
  dokumentId,
  rozbijDokumentId,
  dokumentyWiersza,
  kluczOsoby,
  kosztyZlecenia,
  limitKosztow,
  maBlad,
  nazwaOsoby,
  normalizeDanePit,
  obliczOsobe,
  obliczPit4R,
  osobyRoku,
  rdzenWspolnoty,
  pitWzor,
  poprzedniaOsoba,
  poprzedniePit4R,
  problemyOsoby,
  problemyPit4R,
  pusteDanePit,
  nazwaPlatnikaZAdresu,
  pustaOsoba,
  pustePit4R,
  stanDokumentu,
  sumyZaliczek,
  tozsamoscOsoby,
  zaliczkaArt13,
} from '../../shared/podatki-pit';
import { urzedyOpcje } from '../../shared/pit-urzedy';
import {
  PodatekZusPlatnik,
  PodatekZusRozliczenie,
  ZusSkladkiRoczne,
  skladkiRoczneZus,
} from '../../shared/podatki-zus';
import { foldText } from '../../shared/plan-gospodarczy';
import { formatStamp } from '../../shared/calendar';
import { tylkoCyfry } from '../../shared/podatki';
import { Language, translations } from '../translations';
import { ipcErrorMessage } from '../ipcError';
import { plural } from '../plural';
import { useNotify } from '../components/Notifications';
import { FormField, FormRow, FormSection } from '../components/FormSection';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import { PodpisKartaModal, PodpiszTezPdf, bezPrefiksu } from '../components/PodpisKarta';
import {
  WyslijOpcja,
  WysylkiLista,
  WysylkiTeksty,
  etapWysylki,
  potwierdzKorektyDokumentow,
} from '../components/podatki-cit/Wysylki';
import { EDeklaracjeWysylka, czekaNaUpo, ostatniaWysylka } from '../../shared/e-deklaracje';
import ScreenTitle from '../components/ScreenTitle';
import { useLeaveGuard, useNavItem } from '../navigation';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { structuralEqual } from '../structuralEqual';
import Icon from '../components/Icon';
import PodatkiPozostale, { PodatkiPozostaleGrupa } from '../components/PodatkiPozostale';
import Loader, { BusyOverlay } from '../components/Loader';
import Select from '../components/Select';
import SearchableSelect from '../components/SearchableSelect';
import { DomSlot, LiczbaInput, baseName, etapWysylkiText, klasaEtapu } from './PodatkiNieruchomosci';
import './podatkiPit.css';

/* ================================== Helpers =================================== */

type T = (typeof translations)['pl'];

const zl0 = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const zl2 = (n: number) => `${n.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`;
const sub = (s: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(String(v)), s);

type Filtr = 'all' | 'errors' | 'ready' | 'waiting' | 'filed';
const FILTRY: Filtr[] = ['all', 'errors', 'ready', 'waiting', 'filed'];

interface Ocena {
  problemy: PitProblem[];
  stan: PitStan;
}

/** Everything the list needs to know about each document of a row, worked out once per render of the year. */
function ocenDokumenty(wiersz: PodatekPit): Map<string, Ocena> {
  const m = new Map<string, Ocena>();
  for (const o of wiersz.dane.osoby) {
    const problemy = problemyOsoby(o, wiersz.rok);
    m.set(dokumentId(wiersz.id, o.klucz), { problemy, stan: stanDokumentu(problemy, o.zlozone) });
  }
  if (wiersz.dane.pit4r) {
    const problemy = problemyPit4R(wiersz.dane, wiersz.rok);
    m.set(dokumentId(wiersz.id, null), { problemy, stan: stanDokumentu(problemy, wiersz.dane.pit4r.zlozone) });
  }
  return m;
}

const nazwaWiersza = (w: PodatekPit) => w.dane.nazwa || w.nip;

const sumaZaliczekWiersza = (w: PodatekPit) => sumyZaliczek(w.dane.osoby).razem;

/** The sends of a document of a row: the person's PIT-11, or the PIT-4R (`klucz` null). */
const wysylkiDokumentu = (w: PodatekPit, klucz: string | null): EDeklaracjeWysylka[] =>
  klucz === null ? (w.dane.pit4r?.wysylki ?? []) : (w.dane.osoby.find((o) => o.klucz === klucz)?.wysylki ?? []);

/** The settling texts of a PIT document (the CIT-8's speak of a return). */
const tekstyWysylek = (t: T): WysylkiTeksty => ({
  resolveHint: t.pitResolveHint,
  resolveNotArrivedConfirm: t.pitResolveNotArrivedConfirm,
  resolveArrivedConfirm: t.pitResolveArrivedConfirm,
  resolveAbandonConfirm: t.pitResolveAbandonConfirm,
});

/** "Sprawdź UPO" of PIT documents (the year's, or the rows of `ids`): the result as one toast. */
async function sprawdzUpoPit(t: T, notify: ReturnType<typeof useNotify>, rok: number, ids?: string[]): Promise<void> {
  try {
    const r = await window.electronAPI.sprawdzUpoPit(rok, ids);
    if (r.wyniki.length === 0 && r.bledy.length === 0) {
      notify.info(t.citUpoNothing);
      return;
    }
    const upo = r.wyniki.filter((w) => w.status === 200).length;
    const toku = r.wyniki.filter((w) => w.status !== null && w.status >= 300 && w.status < 400).length;
    const odrz = r.wyniki.length - upo - toku;
    const msg = t.citUpoDone
      .replace('{n}', String(r.wyniki.length))
      .replace('{upo}', String(upo))
      .replace('{toku}', String(toku))
      .replace('{odrz}', String(odrz));
    const bledy = r.bledy.length > 0 ? ` ${t.citUpoErrors.replace('{list}', r.bledy.map((b) => `${b.nazwa} — ${b.powod}`).join('; '))}` : '';
    if (odrz > 0 || r.bledy.length > 0) notify.warning(msg + bledy, r.folder ? { file: r.folder } : undefined);
    else notify.success(msg, r.folder ? { file: r.folder } : undefined);
  } catch (err: unknown) {
    notify.error(bezPrefiksu(err), t.citUpoError);
  }
}

/** A document's sends to e-Deklaracje inside its card: the list, and "Sprawdź UPO" while one waits. */
const WysylkiPit: React.FC<{ t: T; locale: string; rok: number; dokument: string; wysylki: EDeklaracjeWysylka[]; onZmiana: () => void }> = ({
  t,
  locale,
  rok,
  dokument,
  wysylki,
  onZmiana,
}) => {
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  return (
    <div className="pit-wysylki">
      <div className="pit-wysylki__head">
        <Icon name="mail" size={14} /> <strong>{t.pitSendsTitle}</strong>
        {wysylki.some(czekaNaUpo) && (
          <button
            type="button"
            className="button button-small button-secondary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void sprawdzUpoPit(t, notify, rok, [dokument]).then(() => {
                setBusy(false);
                onZmiana();
              });
            }}
          >
            <Icon name={busy ? 'loader' : 'refresh'} size={13} /> {t.citCheckUpo}
          </button>
        )}
      </div>
      <WysylkiLista
        t={t}
        locale={locale}
        wysylki={wysylki}
        onZmiana={onZmiana}
        teksty={tekstyWysylek(t)}
        akcje={{
          pobierzUpo: (refId) => window.electronAPI.pobierzUpoPit(dokument, refId),
          rozstrzygnij: (at, jak) => window.electronAPI.rozstrzygnijWysylkePit(dokument, at, jak),
        }}
      />
    </div>
  );
};

/* ============================== Number / money input ============================== */

/** A money field with last year's value under it. */
const KwotaPole: React.FC<{
  id: string;
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  decimals?: number;
  prev?: { rok: number; wartosc: number | null } | null;
  hint?: string;
  t: T;
  required?: boolean;
}> = ({ id, label, value, onChange, decimals = 2, prev, hint, t, required }) => (
  <FormField
    label={label}
    htmlFor={id}
    required={required}
    hint={
      <>
        {hint && <span>{hint} </span>}
        {prev && (
          <span className="pit-prev" data-tip={sub(t.pitPrevYear, { rok: prev.rok, kwota: '' })}>
            {prev.wartosc === null
              ? sub(t.pitPrevYearNone, { rok: prev.rok })
              : sub(t.pitPrevYear, { rok: prev.rok, kwota: decimals === 0 ? zl0(prev.wartosc) : zl2(prev.wartosc) })}
          </span>
        )}
      </>
    }
  >
    <LiczbaInput id={id} value={value} onChange={onChange} decimals={decimals} unit="zł" />
  </FormField>
);

/* ================================== One person ================================== */

const TYTUL_ETYKIETA = (t: T, k: PitTytul) =>
  ({ zarzad: t.pitTytul_zarzad, zlecenie: t.pitTytul_zlecenie, etat: t.pitTytul_etat, art13: t.pitTytul_art13 })[k];

const maTytul = (o: PitOsoba, k: PitTytul) => o[k] !== null;

const OsobaForm: React.FC<{
  t: T;
  locale: string;
  rok: number;
  osoba: PitOsoba;
  /** The same person in the nearest earlier year, for the "last year" hints. */
  prev: { rok: number; osoba: PitOsoba } | null;
  /** What the community's ZUS settlements of the year withheld from the person (by PESEL); null when none. */
  zus: ZusSkladkiRoczne | null;
  ocena: Ocena | undefined;
  wInnych: number;
  saved: boolean;
  /** Folded on first show (and after "Zwiń wszystkie", which remounts the card). */
  zwinieta: boolean;
  onChange: (patch: Partial<PitOsoba>) => void;
  onRemove: () => void;
  onApply: () => void;
  onFiles: () => void;
  onSign: () => void;
  onFiled: (zlozone: boolean) => void;
  /** The saved document's id — its sends to e-Deklaracje; null before the community is saved. */
  dokument: string | null;
  /** A send was settled or its UPO came — the row is read again. */
  onWysylkaZmiana: () => void;
}> = ({
  t,
  locale,
  rok,
  osoba: o,
  prev,
  zus,
  ocena,
  wInnych,
  saved,
  zwinieta,
  onChange,
  onRemove,
  onApply,
  onFiles,
  onSign,
  onFiled,
  dokument,
  onWysylkaZmiana,
}) => {
  const id = `pit-${o.klucz}`;
  const k = obliczOsobe(o);
  const kp = prev ? obliczOsobe(prev.osoba) : null;
  const prevHint = (wartosc: number | null | undefined) => (prev ? { rok: prev.rok, wartosc: wartosc ?? null } : null);
  const setTytul = (key: PitTytul, on: boolean) => {
    if (key === 'zarzad') onChange({ zarzad: on ? { opis: OPIS_ZARZADU, kwota: null } : null });
    if (key === 'zlecenie') onChange({ zlecenie: on ? { przychod: null, koszty: null, zaliczka: null } : null });
    if (key === 'etat') onChange({ etat: on ? { przychod: null, koszty: null, zaliczka: null } : null });
    if (key === 'art13') onChange({ art13: on ? { przychod: null, zaliczka: null } : null });
  };
  const adres = (key: keyof PitOsoba['adres'], value: string) => onChange({ adres: { ...o.adres, [key]: value } });
  const nazwa = nazwaOsoby(o) || t.pitNewPerson;
  const bledy = (ocena?.problemy ?? []).filter((p) => p.poziom === 'blad');
  // The review-after-import notes have their own callout above the errors.
  const bledyBezPrzegladu = bledy.filter((p) => p.rodzaj !== 'przeglad');
  const uwagi = (ocena?.problemy ?? []).filter((p) => p.poziom === 'uwaga');
  const tytuly = PIT_TYTULY.filter((x) => maTytul(o, x)).map((x) => TYTUL_ETYKIETA(t, x));
  const dataPesel = o.pesel ? dataZPesela(o.pesel) : null;
  const zlecenieRegula = o.zlecenie?.przychod != null ? kosztyZlecenia(o.zlecenie.przychod, o.kosztyPodwyzszone) : null;
  const limit = limitKosztow(o.kosztyPodwyzszone);

  return (
    <FormSection
      icon="users"
      title={nazwa}
      description={tytuly.join(' · ') || undefined}
      badge={
        o.zlozone ? (
          <span className="pit-tone-ok" data-tip={filedTitle(t, o.zlozone, locale)}>
            {t.pitFiledDone}
          </span>
        ) : bledy.length > 0 ? (
          <span className="pit-tone-warn">{t.pitStatusError}</span>
        ) : uwagi.length > 0 ? (
          <span className="pit-tone-info">{t.pitStatusWarn}</span>
        ) : undefined
      }
      aside={
        <span className="pit-aside">
          {saved && (
            <>
              <button type="button" className="button button-small button-secondary" onClick={onFiles}>
                <Icon name="download" size={13} /> {t.pitDocDownload}
              </button>
              <button type="button" className="button button-small button-secondary" onClick={onSign}>
                <Icon name="signature" size={13} /> {t.pitDocSign}
              </button>
              {o.zlozone ? (
                <button type="button" className="button button-small button-ghost" onClick={() => onFiled(false)}>
                  {t.pitFiledUndo}
                </button>
              ) : (
                <button type="button" className="button button-small button-ghost" onClick={() => onFiled(true)}>
                  <Icon name="check-circle" size={13} /> {t.pitFiledMark}
                </button>
              )}
            </>
          )}
          <button type="button" className="button button-small button-ghost icon-danger" onClick={onRemove} data-tip={t.pitPersonRemove} aria-label={t.pitPersonRemove}>
            <Icon name="trash" size={13} />
          </button>
        </span>
      }
      collapsible
      defaultCollapsed={zwinieta}
      collapsedSummary={tytuly.join(' · ') || t.pitNewPerson}
    >
      {dokument && o.wysylki.length > 0 && (
        <WysylkiPit t={t} locale={locale} rok={rok} dokument={dokument} wysylki={o.wysylki} onZmiana={onWysylkaZmiana} />
      )}
      {o.przeglad.length > 0 && (
        <div className="callout callout--danger" role="alert">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">
            <strong>{t.pitReview}.</strong> {t.pitReviewDesc}
            <ul className="pod-problems">
              {o.przeglad.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => onChange({ przeglad: [] })}
          >
            <Icon name="check" size={13} /> {t.pitReviewDone}
          </button>
        </div>
      )}
      {bledyBezPrzegladu.length > 0 && (
        <div className="callout callout--warning">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">
            {t.pitProblemsTitle}
            <ul className="pod-problems">
              {bledyBezPrzegladu.map((p, i) => (
                <li key={i}>{p.tekst}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {uwagi.length > 0 && (
        <div className="callout">
          <Icon name="info" size={16} />
          <div className="callout__body">
            {t.pitWarningsTitle}
            <ul className="pod-problems">
              {uwagi.map((p, i) => (
                <li key={i}>{p.tekst}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="pit-sub">{t.pitIdentitySec}</div>
      <FormRow>
        <FormField label={t.pitNazwisko} htmlFor={`${id}-nazwisko`} required>
          <input id={`${id}-nazwisko`} type="text" value={o.nazwisko} onChange={(e) => onChange({ nazwisko: e.target.value })} />
        </FormField>
        <FormField label={t.pitImie} htmlFor={`${id}-imie`} required>
          <input id={`${id}-imie`} type="text" value={o.imie} onChange={(e) => onChange({ imie: e.target.value })} />
        </FormField>
      </FormRow>
      <FormRow>
        <FormField label={t.pitPesel} htmlFor={`${id}-pesel`} hint={t.pitPeselHint}>
          <input
            id={`${id}-pesel`}
            type="text"
            className="input-mono"
            inputMode="numeric"
            value={o.pesel}
            onChange={(e) => onChange({ pesel: tylkoCyfry(e.target.value).slice(0, 11) })}
          />
        </FormField>
        <FormField label={t.pitNipOsoby} htmlFor={`${id}-nip`}>
          <input
            id={`${id}-nip`}
            type="text"
            className="input-mono"
            inputMode="numeric"
            value={o.nip}
            onChange={(e) => onChange({ nip: tylkoCyfry(e.target.value).slice(0, 10) })}
          />
        </FormField>
        <FormField
          label={t.pitDataUr}
          htmlFor={`${id}-data`}
          action={
            dataPesel && dataPesel !== o.dataUrodzenia ? (
              <button type="button" className="button button-small button-ghost" onClick={() => onChange({ dataUrodzenia: dataPesel })}>
                {t.pitDataFromPesel}
              </button>
            ) : undefined
          }
        >
          <input
            id={`${id}-data`}
            type="date"
            value={o.dataUrodzenia ?? ''}
            onChange={(e) => onChange({ dataUrodzenia: e.target.value || null })}
          />
        </FormField>
      </FormRow>
      <FormField label={t.pitUrzadOsoby} hint={t.pitUrzadOsobyHint}>
        <SearchableSelect
          overlay
          value={o.urzad}
          placeholder={t.pitUrzadPick}
          options={urzedyOpcje(false)}
          onChange={(v) => onChange({ urzad: v })}
          ariaLabel={t.pitUrzadOsoby}
                  searchPlaceholder={t.pitPickSearch}
                  emptyText={t.pitPickEmpty}
        />
      </FormField>
      <details className="pit-details" open={o.nrId !== ''}>
        <summary>{t.pitForeign}</summary>
        <FormRow>
          <FormField label={t.pitNrId} htmlFor={`${id}-nrid`}>
            <input id={`${id}-nrid`} type="text" value={o.nrId} onChange={(e) => onChange({ nrId: e.target.value })} />
          </FormField>
          <FormField label={t.pitRodzajNrId}>
            <Select
              overlay
              value={o.rodzajNrId === null ? '' : String(o.rodzajNrId)}
              options={[{ value: '', label: '—' }, ...PIT_RODZAJE_NR_ID.map((r) => ({ value: String(r.id), label: `${r.id} — ${r.opis}` }))]}
              onChange={(v) => onChange({ rodzajNrId: v === '' ? null : Number(v) })}
              ariaLabel={t.pitRodzajNrId}
            />
          </FormField>
          <FormField label={t.pitKrajWydania} htmlFor={`${id}-kraj`}>
            <input
              id={`${id}-kraj`}
              type="text"
              className="input-mono"
              maxLength={2}
              value={o.krajWydania}
              onChange={(e) => onChange({ krajWydania: e.target.value.toUpperCase() })}
            />
          </FormField>
        </FormRow>
      </details>

      <div className="pit-sub">{t.pitAddressSec}</div>
      <FormRow>
        <FormField label={t.pitUlica} htmlFor={`${id}-ulica`}>
          <input id={`${id}-ulica`} type="text" value={o.adres.ulica} onChange={(e) => adres('ulica', e.target.value)} />
        </FormField>
        <FormField label={t.pitNrDomu} htmlFor={`${id}-dom`}>
          <input id={`${id}-dom`} type="text" value={o.adres.nrDomu} onChange={(e) => adres('nrDomu', e.target.value)} />
        </FormField>
        <FormField label={t.pitNrLokalu} htmlFor={`${id}-lok`}>
          <input id={`${id}-lok`} type="text" value={o.adres.nrLokalu} onChange={(e) => adres('nrLokalu', e.target.value)} />
        </FormField>
      </FormRow>
      <FormRow>
        <FormField label={t.pitMiejscowosc} htmlFor={`${id}-msc`}>
          <input id={`${id}-msc`} type="text" value={o.adres.miejscowosc} onChange={(e) => adres('miejscowosc', e.target.value)} />
        </FormField>
        <FormField label={t.pitKod} htmlFor={`${id}-kod`}>
          <input
            id={`${id}-kod`}
            type="text"
            className="input-mono"
            value={o.adres.kodPocztowy}
            onChange={(e) => adres('kodPocztowy', e.target.value)}
          />
        </FormField>
      </FormRow>
      {wInnych > 0 && (
        <div className="pit-apply">
          <button type="button" className="button button-small button-ghost" onClick={onApply} data-tip={sub(t.pitApplyHint, { n: wInnych })}>
            <Icon name="copy" size={13} /> {t.pitApply}
          </button>
        </div>
      )}

      <div className="pit-sub">{t.pitTitlesSec}</div>
      <p className="pod-note">{t.pitTitlesDesc}</p>
      <div className="pit-tytuly" role="group" aria-label={t.pitTitlesSec}>
        {PIT_TYTULY.map((key) => (
          <label key={key} className={`pit-tytul${maTytul(o, key) ? ' is-on' : ''}`}>
            <input type="checkbox" checked={maTytul(o, key)} onChange={(e) => setTytul(key, e.target.checked)} />
            <span>{TYTUL_ETYKIETA(t, key)}</span>
          </label>
        ))}
      </div>

      {o.zarzad && (
        <div className="pit-title-block">
          <FormRow>
            <FormField label={t.pitZarzadOpis} htmlFor={`${id}-zopis`}>
              <input
                id={`${id}-zopis`}
                type="text"
                value={o.zarzad.opis}
                onChange={(e) => onChange({ zarzad: { ...o.zarzad!, opis: e.target.value } })}
              />
            </FormField>
            <KwotaPole
              t={t}
              id={`${id}-zkwota`}
              label={t.pitZarzadKwota}
              required
              value={o.zarzad.kwota}
              onChange={(v) => onChange({ zarzad: { ...o.zarzad!, kwota: v } })}
              prev={prevHint(kp?.zarzad)}
            />
          </FormRow>
        </div>
      )}

      {o.zlecenie && (
        <div className="pit-title-block">
          <div className="pit-title-block__name">{t.pitTytul_zlecenie}</div>
          <FormRow>
            <KwotaPole
              t={t}
              id={`${id}-zl-przychod`}
              label={t.pitPrzychod}
              required
              value={o.zlecenie.przychod}
              onChange={(v) => onChange({ zlecenie: { ...o.zlecenie!, przychod: v } })}
              prev={prevHint(kp?.zlecenie?.przychod)}
            />
            <KwotaPole
              t={t}
              id={`${id}-zl-koszty`}
              label={t.pitKoszty}
              value={o.zlecenie.koszty}
              onChange={(v) => onChange({ zlecenie: { ...o.zlecenie!, koszty: v } })}
              hint={zlecenieRegula !== null ? sub(t.pitKosztyHint, { kwota: zl2(zlecenieRegula), limit }) : undefined}
            />
            <KwotaPole
              t={t}
              id={`${id}-zl-zaliczka`}
              label={t.pitZaliczka}
              required
              decimals={0}
              value={o.zlecenie.zaliczka}
              onChange={(v) => onChange({ zlecenie: { ...o.zlecenie!, zaliczka: v === null ? null : Math.round(v) } })}
              hint={t.pitZaliczkaHintPayroll}
              prev={prevHint(kp?.zlecenie?.zaliczka)}
            />
          </FormRow>
          {k.zlecenie && <p className="pod-note">{sub(t.pitDochodLine, { koszty: zl2(k.zlecenie.koszty), dochod: zl2(k.zlecenie.dochod) })}</p>}
        </div>
      )}

      {o.etat && (
        <div className="pit-title-block">
          <div className="pit-title-block__name">{t.pitTytul_etat}</div>
          <FormRow>
            <KwotaPole
              t={t}
              id={`${id}-et-przychod`}
              label={t.pitPrzychod}
              required
              value={o.etat.przychod}
              onChange={(v) => onChange({ etat: { ...o.etat!, przychod: v } })}
              prev={prevHint(kp?.etat?.przychod)}
            />
            <KwotaPole
              t={t}
              id={`${id}-et-koszty`}
              label={t.pitKoszty}
              value={o.etat.koszty}
              onChange={(v) => onChange({ etat: { ...o.etat!, koszty: v } })}
              hint={sub(t.pitKosztyHintEtat, { limit })}
            />
            <KwotaPole
              t={t}
              id={`${id}-et-zaliczka`}
              label={t.pitZaliczka}
              required
              decimals={0}
              value={o.etat.zaliczka}
              onChange={(v) => onChange({ etat: { ...o.etat!, zaliczka: v === null ? null : Math.round(v) } })}
              hint={t.pitZaliczkaHintPayroll}
              prev={prevHint(kp?.etat?.zaliczka)}
            />
          </FormRow>
          {k.etat && <p className="pod-note">{sub(t.pitDochodLine, { koszty: zl2(k.etat.koszty), dochod: zl2(k.etat.dochod) })}</p>}
        </div>
      )}

      {o.art13 && (
        <div className="pit-title-block">
          <div className="pit-title-block__name">{t.pitTytul_art13}</div>
          <FormRow>
            <KwotaPole
              t={t}
              id={`${id}-a13-przychod`}
              label={t.pitPrzychod}
              required
              value={o.art13.przychod}
              onChange={(v) => onChange({ art13: { ...o.art13!, przychod: v } })}
              prev={prevHint(kp?.art13?.przychod)}
            />
            <KwotaPole
              t={t}
              id={`${id}-a13-zaliczka`}
              label={t.pitZaliczka}
              decimals={0}
              value={o.art13.zaliczka}
              onChange={(v) => onChange({ art13: { ...o.art13!, zaliczka: v === null ? null : Math.round(v) } })}
              hint={k.art13 ? sub(t.pitZaliczkaHintArt13, { kwota: zaliczkaArt13(k.art13.dochod) }) : undefined}
              prev={prevHint(kp?.art13?.zaliczka)}
            />
          </FormRow>
          {k.art13 && <p className="pod-note">{sub(t.pitDochodLine, { koszty: zl2(k.art13.koszty), dochod: zl2(k.art13.dochod) })}</p>}
        </div>
      )}

      {(o.zlecenie || o.etat) && (
        <div className="pit-title-block">
          <FormRow>
            <KwotaPole
              t={t}
              id={`${id}-skladki`}
              label={t.pitSkladki}
              value={o.skladki}
              onChange={(v) => onChange({ skladki: v })}
              prev={prevHint(kp?.skladki)}
            />
            <KwotaPole
              t={t}
              id={`${id}-zdrowotna`}
              label={t.pitZdrowotna}
              value={o.zdrowotna}
              onChange={(v) => onChange({ zdrowotna: v })}
              prev={prevHint(kp?.zdrowotna)}
            />
          </FormRow>
          {zus && (
            <div className="pit-fill">
              <span className="pod-note">
                {sub(t.pitZusLine, {
                  n: zus.miesiace.length,
                  rok,
                  spol: zl2(zus.spoleczne),
                  zdr: zl2(zus.zdrowotna),
                })}
              </span>
              {o.skladki === zus.spoleczne && o.zdrowotna === zus.zdrowotna ? (
                <span className="pit-ok">
                  <Icon name="check-circle" size={13} /> {t.pitZusSame}
                </span>
              ) : (
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => onChange({ skladki: zus.spoleczne, zdrowotna: zus.zdrowotna })}
                >
                  <Icon name="copy" size={13} /> {t.pitZusApply}
                </button>
              )}
            </div>
          )}
          <label className="pit-check">
            <input type="checkbox" checked={o.kosztyPodwyzszone} onChange={(e) => onChange({ kosztyPodwyzszone: e.target.checked })} />
            <span>{t.pitPodwyzszone}</span>
          </label>
        </div>
      )}

      <div className="pit-sub">{t.pitCorrectionSec}</div>
      <FormRow>
        <FormField label={t.pitCel}>
          <div className="zad-seg" role="radiogroup" aria-label={t.pitCel}>
            {([1, 2] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={o.cel === c}
                className={`zad-seg__btn${o.cel === c ? ' is-active' : ''}`}
                onClick={() => onChange({ cel: c })}
              >
                {c === 1 ? t.pitCel1 : t.pitCel2}
              </button>
            ))}
          </div>
        </FormField>
      </FormRow>
      {o.cel === 2 && (
        <FormField label={t.pitPrzyczyna} htmlFor={`${id}-przyczyna`} hint={t.pitPrzyczynaHint} required>
          <textarea
            id={`${id}-przyczyna`}
            rows={2}
            maxLength={1000}
            value={o.przyczyna}
            onChange={(e) => onChange({ przyczyna: e.target.value })}
          />
        </FormField>
      )}
      <FormField label={t.pitUwagi} htmlFor={`${id}-uwagi`}>
        <input id={`${id}-uwagi`} type="text" value={o.uwagi} onChange={(e) => onChange({ uwagi: e.target.value })} />
      </FormField>
      {o.pobrania.length > 0 && (
        <div className="pod-pdf-history">
          <span className="pod-pdf-history__title">{t.pitHistoryTitle}</span>
          <ul>
            {[...o.pobrania]
              .reverse()
              .slice(0, 3)
              .map((p, i) => (
                <li key={i} data-tip={p.plik}>
                  {sub(t.pitHistoryItem, { when: formatStamp(p.at, locale), who: p.by || '—', plik: p.plik })}
                </li>
              ))}
          </ul>
        </div>
      )}
    </FormSection>
  );
};

const filedTitle = (t: T, z: { at: string; by: string; numerRef: string }, locale: string) =>
  sub(t.pitFiledBy, {
    when: formatStamp(z.at, locale),
    who: z.by || '—',
    ref: z.numerRef ? sub(t.pitFiledRef, { ref: z.numerRef }) : '',
  });

/* ================================== PIT-4R grid ================================== */

const Pit4RForm: React.FC<{
  t: T;
  locale: string;
  rok: number;
  dane: PitDane;
  prev: { rok: number; pit4r: PitPit4R } | null;
  saved: boolean;
  zlozone: boolean;
  onChange: (p: PitPit4R | null) => void;
  onFiles: () => void;
  onSign: () => void;
  onFiled: (zlozone: boolean) => void;
  /** The saved PIT-4R's id — its sends to e-Deklaracje; null before the community is saved. */
  dokument: string | null;
  onWysylkaZmiana: () => void;
}> = ({ t, locale, rok, dane, prev, saved, onChange, onFiles, onSign, onFiled, dokument, onWysylkaZmiana }) => {
  const p = dane.pit4r;
  const sumy = sumyZaliczek(dane.osoby);
  const k = p ? obliczPit4R(p) : null;
  const kPrev = prev ? obliczPit4R(prev.pit4r) : null;
  // The declaration's rows are the grid's columns: `label` heads it, `opis` (the form's own wording) is its tip.
  const wiersze: { key: 'etatLiczba' | 'etatKwota' | 'art41' | 'inne'; label: string; opis: string; liczba: boolean }[] = [
    { key: 'etatLiczba', label: t.pitPit4rColEtatLiczba, opis: t.pitPit4rRowEtatLiczba, liczba: true },
    { key: 'etatKwota', label: t.pitPit4rColEtatKwota, opis: t.pitPit4rRowEtatKwota, liczba: false },
    { key: 'art41', label: t.pitPit4rColArt41, opis: t.pitPit4rRowArt41, liczba: false },
    { key: 'inne', label: t.pitPit4rColInne, opis: t.pitPit4rRowInne, liczba: false },
  ];
  const miesiace = Array.from({ length: 12 }, (_, i) => {
    const nazwa = new Date(2000, i, 1).toLocaleString(locale, { month: 'long' });
    return nazwa.charAt(0).toUpperCase() + nazwa.slice(1);
  });
  const ustaw = (key: 'etatLiczba' | 'etatKwota' | 'art41' | 'inne', mies: number, v: number | null) => {
    if (!p) return;
    const nowe: PitMiesiace = [...p[key]];
    nowe[mies] = v === null ? null : Math.round(v);
    onChange({ ...p, [key]: nowe });
  };
  const razem = (a: PitMiesiace) => a.reduce<number>((s, v) => s + (v ?? 0), 0);
  const roznicaEtat = k ? k.rokEtat - sumy.etat : 0;
  const roznicaArt41 = k ? k.rokArt41 - sumy.art41 : 0;
  const [miesiacWstaw, setMiesiacWstaw] = useState('');

  return (
    <FormSection
      icon="table"
      title={t.pitPit4rSec}
      description={t.pitPit4rDesc}
      badge={
        p?.zlozone ? (
          <span className="pit-tone-ok" data-tip={filedTitle(t, p.zlozone, locale)}>
            {t.pitFiledDone}
          </span>
        ) : undefined
      }
      aside={
        <span className="pit-aside">
          {p && saved && (
            <>
              <button type="button" className="button button-small button-secondary" onClick={onFiles}>
                <Icon name="download" size={13} /> {t.pitDocDownload}
              </button>
              <button type="button" className="button button-small button-secondary" onClick={onSign}>
                <Icon name="signature" size={13} /> {t.pitDocSign}
              </button>
              {p.zlozone ? (
                <button type="button" className="button button-small button-ghost" onClick={() => onFiled(false)}>
                  {t.pitFiledUndo}
                </button>
              ) : (
                <button type="button" className="button button-small button-ghost" onClick={() => onFiled(true)}>
                  <Icon name="check-circle" size={13} /> {t.pitFiledMark}
                </button>
              )}
            </>
          )}
          {p ? (
            <button type="button" className="button button-small button-ghost icon-danger" onClick={() => onChange(null)}>
              <Icon name="trash" size={13} /> {t.pitPit4rRemove}
            </button>
          ) : (
            <button type="button" className="button button-small button-secondary" onClick={() => onChange(pustePit4R())}>
              <Icon name="plus" size={13} /> {t.pitPit4rAdd}
            </button>
          )}
        </span>
      }
      collapsible
      persistKey="podatki-pit-pit4r"
      collapsedSummary={p && k ? sub(t.pitRowPit4r, { kwota: zl0(k.rokSuma) }) : t.pitPit4rNone}
    >
      {!p || !k ? (
        <p className="pod-note">{t.pitPit4rNone}</p>
      ) : (
        <>
          {dokument && p.wysylki.length > 0 && (
            <WysylkiPit t={t} locale={locale} rok={rok} dokument={dokument} wysylki={p.wysylki} onZmiana={onWysylkaZmiana} />
          )}
          {p.przeglad.length > 0 && (
            <div className="callout callout--danger" role="alert">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">
                <strong>{t.pitReview}.</strong> {t.pitReviewDesc}
                <ul className="pod-problems">
                  {p.przeglad.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => onChange({ ...p, przeglad: [] })}
              >
                <Icon name="check" size={13} /> {t.pitReviewDone}
              </button>
            </div>
          )}
          <div className="table-scroll form-table-frame">
            <table className="form-table form-table--edit pit-mies">
              <thead>
                <tr>
                  <th>{t.pitPit4rColMonth}</th>
                  {wiersze.map((w) => (
                    <th key={w.key} className="form-table__num" data-tip={w.opis}>
                      {w.label}
                    </th>
                  ))}
                  <th className="form-table__num" data-tip={t.pitPit4rRowSuma}>
                    {t.pitPit4rColSuma}
                  </th>
                </tr>
              </thead>
              <tbody>
                {miesiace.map((nazwa, i) => (
                  <tr key={i}>
                    <td className="cell-title">{nazwa}</td>
                    {wiersze.map((w) => (
                      <td key={w.key} className="form-table__num">
                        <LiczbaInput
                          value={p[w.key][i]}
                          onChange={(x) => ustaw(w.key, i, x)}
                          decimals={0}
                          ariaLabel={`${w.opis}, ${nazwa}`}
                        />
                      </td>
                    ))}
                    <td className="form-table__num pit-mies__sum">
                      {k.suma[i] === 0 ? '—' : k.suma[i].toLocaleString('pl-PL')}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t.pitPit4rTotal}</td>
                  {wiersze.map((w) => (
                    <td key={w.key} className="form-table__num">
                      {w.liczba ? '' : zl0(razem(p[w.key]))}
                    </td>
                  ))}
                  <td className="form-table__num pit-mies__sum">{zl0(k.rokSuma)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {prev && kPrev && <p className="pod-note">{sub(t.pitPit4rPrev, { rok: prev.rok, kwota: zl0(kPrev.rokSuma) })}</p>}

          <div className="pit-check-box">
            <strong>{t.pitPit4rCheckTitle}</strong>
            {roznicaEtat === 0 && roznicaArt41 === 0 ? (
              <p className="pit-ok">
                <Icon name="check-circle" size={14} /> {t.pitPit4rCheckOk}
              </p>
            ) : (
              <ul className="pod-problems">
                {roznicaEtat !== 0 && <li>{sub(t.pitPit4rCheckEtat, { pit4r: k.rokEtat, pit11: sumy.etat })}</li>}
                {roznicaArt41 !== 0 && <li>{sub(t.pitPit4rCheckArt41, { pit4r: k.rokArt41, pit11: sumy.art41 })}</li>}
              </ul>
            )}
            <div className="pit-fill">
              <span className="pit-fill__label">{t.pitPit4rFill}</span>
              <Select
                overlay
                value={miesiacWstaw}
                placeholder={t.pitPit4rFillMonth}
                options={miesiace.map((m, i) => ({ value: String(i), label: m }))}
                onChange={setMiesiacWstaw}
                ariaLabel={t.pitPit4rFill}
                className="pit-fill__select"
              />
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={miesiacWstaw === ''}
                onClick={() => {
                  const i = Number(miesiacWstaw);
                  const nowe: PitPit4R = { ...p, art41: [...p.art41], etatKwota: [...p.etatKwota] };
                  nowe.art41[i] = sumy.art41;
                  nowe.etatKwota[i] = sumy.etat;
                  onChange(nowe);
                }}
              >
                {t.pitPit4rFillDo}
              </button>
            </div>
          </div>

          <div className="pit-sub">{t.pitCorrectionSec}</div>
          <FormRow>
            <FormField label={t.pitCel}>
              <div className="zad-seg" role="radiogroup" aria-label={t.pitCel}>
                {([1, 2] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={p.cel === c}
                    className={`zad-seg__btn${p.cel === c ? ' is-active' : ''}`}
                    onClick={() => onChange({ ...p, cel: c })}
                  >
                    {c === 1 ? t.pitCel1 : t.pitCel2}
                  </button>
                ))}
              </div>
            </FormField>
          </FormRow>
          {p.cel === 2 && (
            <FormField label={t.pitPrzyczyna} htmlFor="pit4r-przyczyna" hint={t.pitPrzyczynaHint} required>
              <textarea
                id="pit4r-przyczyna"
                rows={2}
                maxLength={1000}
                value={p.przyczyna}
                onChange={(e) => onChange({ ...p, przyczyna: e.target.value })}
              />
            </FormField>
          )}
          {p.pobrania.length > 0 && (
            <div className="pod-pdf-history">
              <span className="pod-pdf-history__title">{t.pitHistoryTitle}</span>
              <ul>
                {[...p.pobrania]
                  .reverse()
                  .slice(0, 3)
                  .map((x, i) => (
                    <li key={i} data-tip={x.plik}>
                      {sub(t.pitHistoryItem, { when: formatStamp(x.at, locale), who: x.by || '—', plik: x.plik })}
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </>
      )}
    </FormSection>
  );
};

/* ================================= One community ================================= */

/** What "unsaved changes" ignores on a person and on PIT-4R: the filing mark, the downloads and the sends, written at once by their own calls. */
const PIT_NIE_EDYCJA = ['zlozone', 'pobrania', 'wysylki'] as const;

/**
 * Whether the form holds what was last loaded or saved. Walks only what an
 * edit replaced (see structuralEqual) instead of serializing every person of
 * the community on each render.
 */
const takieSame = (nipA: string, a: PitDane, nipB: string, b: PitDane): boolean => {
  if (nipA !== nipB) return false;
  if (a === b) return true;
  if (!structuralEqual(a, b, ['osoby', 'pit4r'])) return false;
  if (a.osoby.length !== b.osoby.length) return false;
  if (!a.osoby.every((o, i) => structuralEqual(o, b.osoby[i], PIT_NIE_EDYCJA))) return false;
  if (!a.pit4r || !b.pit4r) return !a.pit4r && !b.pit4r;
  return structuralEqual(a.pit4r, b.pit4r, PIT_NIE_EDYCJA);
};

/** A community of the Adresy list — the app's register of communities. */
interface Rejestr {
  /** The address's name ("Gotarda 8"). */
  nazwa: string;
  /** The payer's name as the forms print it. */
  platnik: string;
  /** Folded names (its own and the alternative ones) that tell it apart from the PIT rows' names. */
  rdzenie: string[];
  /** The NIP the community's PIT rows of other years carry; '' when it has none yet. */
  nip: string;
  /** The community's tax office code kept in Adresy; '' when none is set. */
  kodUrzedu: string;
}

const maPitRoku = (r: Rejestr, wiersze: PodatekPit[]) => wiersze.some((w) => r.rdzenie.includes(rdzenWspolnoty(w.dane.nazwa)));

const WspolnotaScreen: React.FC<{
  t: T;
  locale: string;
  rok: number;
  rekord: PodatekPit | null;
  wszystkie: PodatekPit[];
  rejestr: Rejestr[];
  /** A community picked from the list's "no PIT yet" section — the new screen starts with it. */
  wstepnie: Rejestr | null;
  /** The ZUS module's register and sets (null when ZUS is not set up) — for the poz. 95 / 122 hints. */
  zus: { platnicy: PodatekZusPlatnik[]; rozliczenia: PodatekZusRozliczenie[] } | null;
  onBack: () => void;
  onSaved: (rek: PodatekPit) => void;
  onDeleted: () => void;
  onChangedElsewhere: () => void;
  onFiles: (ids: string[]) => void;
  onSign: (ids: string[]) => void;
  onFiled: (ids: string[], zlozone: boolean) => void;
}> = ({ t, locale, rok, rekord, wszystkie, rejestr, wstepnie, zus, onBack, onSaved, onDeleted, onChangedElsewhere, onFiles, onSign, onFiled }) => {
  const notify = useNotify();
  const [nip, setNip] = useState(rekord?.nip ?? wstepnie?.nip ?? '');
  const [dane, setDane] = useState<PitDane>(
    rekord?.dane ?? { ...pusteDanePit(), nazwa: wstepnie?.platnik ?? '', urzadPlatnika: wstepnie?.kodUrzedu || URZAD_DOMYSLNY },
  );
  /** What was last loaded or saved; null for a community without a row yet — always unsaved. */
  const [baseline, setBaseline] = useState<{ nip: string; dane: PitDane } | null>(() =>
    rekord ? { nip: rekord.nip, dane: rekord.dane } : null,
  );
  const [busy, setBusy] = useState<null | 'save' | 'delete' | 'apply'>(null);
  const [pickOsoba, setPickOsoba] = useState('');
  /** People start folded; "Rozwiń / Zwiń wszystkie" bumps `wersja`, which remounts the cards in the new state. */
  const [zwin, setZwin] = useState<{ wersja: number; wszystkie: boolean }>({ wersja: 0, wszystkie: true });
  /** People added on this screen start open — somebody is about to fill them in. */
  const noweKlucze = useRef<Set<string>>(new Set());

  // Filing marks, downloads and sends are written at once by their own calls, into the
  // record the list holds — carry them into the draft, so the screen shows them
  // without touching what is being edited (`takieSame` ignores both).
  useEffect(() => {
    if (!rekord) return;
    const zRekordu = new Map(rekord.dane.osoby.map((o) => [o.klucz, o]));
    const p4r = rekord.dane.pit4r;
    setDane((d) => ({
      ...d,
      osoby: d.osoby.map((o) => {
        const r = zRekordu.get(o.klucz);
        return r ? { ...o, zlozone: r.zlozone, pobrania: r.pobrania, wysylki: r.wysylki } : o;
      }),
      pit4r: d.pit4r && p4r ? { ...d.pit4r, zlozone: p4r.zlozone, pobrania: p4r.pobrania, wysylki: p4r.wysylki } : d.pit4r,
    }));
  }, [rekord]);

  const dirty = useMemo(
    () => !baseline || !takieSame(nip, dane, baseline.nip, baseline.dane),
    [nip, dane, baseline],
  );
  const canAdd = nip.length === 10 && dane.nazwa.trim() !== '';
  // Derived once per change of what they read, not on every render of the form.
  const wiersz = useMemo<PodatekPit | null>(() => (rekord ? { ...rekord, nip, dane } : null), [rekord, nip, dane]);
  const oceny = useMemo(() => (wiersz ? ocenDokumenty(wiersz) : new Map<string, Ocena>()), [wiersz]);
  const prev4r = useMemo(() => (wiersz ? poprzedniePit4R(wszystkie, wiersz) : null), [wszystkie, wiersz]);
  const innych = useMemo(() => osobyRoku(wszystkie, rok, rekord?.id), [wszystkie, rok, rekord?.id]);
  const doWyboru = useMemo(() => {
    const jestWTejWspolnocie = new Set(dane.osoby.map(kluczOsoby));
    return innych.filter((o) => !jestWTejWspolnocie.has(kluczOsoby(o)));
  }, [innych, dane.osoby]);
  const wzor = pitWzor(rok);
  const zusRoku = useMemo(
    () =>
      zus
        ? skladkiRoczneZus(
            zus.platnicy.find((p) => p.nip === nip),
            zus.rozliczenia,
            rok
          )
        : new Map<string, ZusSkladkiRoczne>(),
    [zus, nip, rok]
  );

  const setOsoba = (klucz: string, patch: Partial<PitOsoba>) =>
    setDane((d) => ({ ...d, osoby: d.osoby.map((o) => (o.klucz === klucz ? { ...o, ...patch } : o)) }));

  const dodajOsobe = (z?: PitOsoba) => {
    const nowa = z ? { ...pustaOsoba(), ...tozsamoscOsoby(z) } : { ...pustaOsoba(), urzad: URZAD_DOMYSLNY, adres: { ...pustaOsoba().adres, miejscowosc: 'Warszawa' } };
    noweKlucze.current.add(nowa.klucz);
    setDane((d) => ({ ...d, osoby: [...d.osoby, nowa] }));
  };
  /** Unsaved edits: save, leave without saving, or stay — resolves false to stay. */
  const confirmLeave = async (): Promise<boolean> => {
    if (!dirty) return true;
    const canSave = !!rekord || canAdd;
    const choice = await notify.unsaved(canSave ? t.pitUnsavedConfirm : t.pitUnsavedNoSave, {
      saveLabel: t.pitUnsavedSave,
      discardLabel: t.pitUnsavedDiscard,
      keepLabel: t.pitUnsavedKeep,
      canSave,
    });
    if (choice === 'keep') return false;
    return choice === 'discard' || (await save());
  };
  // The sidebar, Back/Forward and links to other modules ask the same.
  useLeaveGuard(dirty ? confirmLeave : null);
  const back = async () => {
    if (await confirmLeave()) onBack();
  };

  const save = async () => {
    setBusy('save');
    try {
      const saved = rekord
        ? await window.electronAPI.setPodatekPit(rekord.id, nip, dane)
        : await window.electronAPI.addPodatekPit(nip, rok, dane);
      setNip(saved.nip);
      setDane(saved.dane);
      setBaseline({ nip: saved.nip, dane: saved.dane });
      notify.success(t.pitSaved);
      onSaved(saved);
      return true;
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitSaveError);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!rekord) return;
    if (
      !(await notify.confirm(sub(t.pitDeleteConfirm, { name: dane.nazwa || rekord.nip, rok }), {
        danger: true,
        confirmLabel: t.pitDelete,
      }))
    ) {
      return;
    }
    setBusy('delete');
    try {
      await window.electronAPI.deletePodatekPit(rekord.id);
      notify.success(t.pitDeleted);
      onDeleted();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected));
      setBusy(null);
    }
  };

  /** One person's identity copied into the same person of the year's other communities — one save each. */
  const zastosuj = async (osoba: PitOsoba) => {
    setBusy('apply');
    try {
      const klucz = kluczOsoby(osoba);
      let n = 0;
      for (const w of wszystkie.filter((x) => x.rok === rok && x.id !== rekord?.id)) {
        if (!w.dane.osoby.some((o) => kluczOsoby(o) === klucz)) continue;
        await window.electronAPI.setPodatekPit(
          w.id,
          w.nip,
          normalizeDanePit({
            ...w.dane,
            osoby: w.dane.osoby.map((o) => (kluczOsoby(o) === klucz ? { ...o, ...tozsamoscOsoby(osoba) } : o)),
          }),
        );
        n += 1;
      }
      notify.success(sub(t.pitApplied, { n }));
      onChangedElsewhere();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitApplyError);
    } finally {
      setBusy(null);
    }
  };

  const wInnych = (o: PitOsoba) =>
    wszystkie.filter((w) => w.rok === rok && w.id !== rekord?.id && w.dane.osoby.some((x) => kluczOsoby(x) === kluczOsoby(o))).length;

  const wszystkieDokumenty = wiersz ? dokumentyWiersza(wiersz).map((d) => d.id) : [];
  const note =
    !rekord && !canAdd ? (
      <span className="action-note">
        <Icon name="info" size={13} /> {t.pitNewNeeds}
      </span>
    ) : dirty ? (
      <span className="action-note action-note--warning">
        <Icon name="alert-triangle" size={13} /> {t.pitUnsaved}
      </span>
    ) : (
      <span className="action-note">
        <Icon name="check" size={13} /> {t.pitAllSaved}
      </span>
    );
  const zablokowane = dirty || !rekord ? t.pitSaveFirst : null;

  return (
    <>
      <div className="zeb-screen-head">
        <div className="zeb-screen-head__row">
          <ScreenTitle
            backLabel={t.pitBack}
            crumb={`PIT · ${rok}`}
            onBack={() => void back()}
            title={dane.nazwa || t.pitNew}
            meta={
              <>
                <span>
                  <Icon name="calendar" size={13} /> {sub(t.pitMetaYear, { rok })}
                </span>
                {nip && (
                  <span>
                    <Icon name="file-text" size={13} /> {sub(t.pitRowNip, { nip })}
                  </span>
                )}
                <span>
                  <Icon name="users" size={13} /> {sub(t.pitRowPeople, { n: dane.osoby.length })}
                </span>
              </>
            }
          />
          {rekord && (
            <div className="pod-head-actions">
              <button
                type="button"
                className="button button-small button-ghost icon-danger"
                onClick={() => void remove()}
                disabled={busy !== null}
              >
                <Icon name="trash" size={13} /> {t.pitDelete}
              </button>
              <span className="toolbar-divider" aria-hidden="true" />
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => onFiles(wszystkieDokumenty)}
                disabled={zablokowane !== null || busy !== null}
                data-tip={zablokowane ?? undefined}
              >
                <Icon name="download" size={13} /> {t.pitDownloadAll}
              </button>
              <button
                type="button"
                className="button button-small button-primary"
                onClick={() => onSign(wszystkieDokumenty)}
                disabled={zablokowane !== null || busy !== null}
                data-tip={zablokowane ?? undefined}
              >
                <Icon name="signature" size={13} /> {sub(t.pitBatchSign, { n: wszystkieDokumenty.length })}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="content-body">
        <div className="page-form">
          {!wzor && (
            <div className="callout callout--danger" role="alert">
              <Icon name="alert-circle" size={16} />
              <div className="callout__body">{sub(t.pitFormMissing, { rok })}</div>
            </div>
          )}

          <FormSection icon="landmark" title={t.pitPlatnikTitle} description={t.pitPlatnikDesc}>
            {!rekord && rejestr.length > 0 && (
              <FormField label={t.pitPlatnikPick}>
                <SearchableSelect
                  overlay
                  value=""
                  placeholder={t.pitPlatnikPickPlaceholder}
                  options={rejestr
                    .filter((r) => !maPitRoku(r, wszystkie.filter((w) => w.rok === rok)))
                    .map((r) => ({ value: r.nazwa, label: r.nazwa }))}
                  onChange={(v) => {
                    const r = rejestr.find((x) => x.nazwa === v);
                    if (!r) return;
                    if (r.nip) setNip(r.nip);
                    setDane((d) => ({ ...d, nazwa: r.platnik, urzadPlatnika: r.kodUrzedu || d.urzadPlatnika }));
                  }}
                  ariaLabel={t.pitPlatnikPick}
                  searchPlaceholder={t.pitPickSearch}
                  emptyText={t.pitPickEmpty}
                />
              </FormField>
            )}
            <FormRow>
              <FormField label={t.pitNip} htmlFor="pit-nip" required>
                <input
                  id="pit-nip"
                  type="text"
                  className="input-mono"
                  inputMode="numeric"
                  value={nip}
                  disabled={!!rekord}
                  onChange={(e) => setNip(tylkoCyfry(e.target.value).slice(0, 10))}
                />
              </FormField>
              <FormField label={t.pitNazwa} htmlFor="pit-nazwa" required hint={t.pitNazwaHint}>
                <input id="pit-nazwa" type="text" value={dane.nazwa} onChange={(e) => setDane((d) => ({ ...d, nazwa: e.target.value }))} />
              </FormField>
            </FormRow>
            <FormField label={t.pitUrzadPlatnika}>
              <SearchableSelect
                overlay
                value={dane.urzadPlatnika}
                options={urzedyOpcje(true)}
                onChange={(v) => setDane((d) => ({ ...d, urzadPlatnika: v }))}
                ariaLabel={t.pitUrzadPlatnika}
                  searchPlaceholder={t.pitPickSearch}
                  emptyText={t.pitPickEmpty}
              />
            </FormField>
          </FormSection>

          <FormSection
            icon="users"
            title={t.pitOsobyTitle}
            description={t.pitOsobyDesc}
            aside={
              <span className="pit-aside">
                {doWyboru.length > 0 && (
                  <SearchableSelect
                    overlay
                    value={pickOsoba}
                    placeholder={t.pitAddPersonFromPlaceholder}
                    options={doWyboru.map((o) => ({ value: kluczOsoby(o), label: nazwaOsoby(o) }))}
                    onChange={(v) => {
                      const o = doWyboru.find((x) => kluczOsoby(x) === v);
                      setPickOsoba('');
                      if (o) dodajOsobe(o);
                    }}
                    ariaLabel={t.pitAddPersonFrom}
                  searchPlaceholder={t.pitPickSearch}
                  emptyText={t.pitPickEmpty}
                  />
                )}
                {dane.osoby.length > 1 && (
                  <>
                    <button type="button" className="button button-small button-ghost" onClick={() => setZwin((z) => ({ wersja: z.wersja + 1, wszystkie: false }))}>
                      <Icon name="chevron-down" size={13} /> {t.pitExpandAll}
                    </button>
                    <button type="button" className="button button-small button-ghost" onClick={() => {
                        noweKlucze.current.clear();
                        setZwin((z) => ({ wersja: z.wersja + 1, wszystkie: true }));
                      }}>
                      <Icon name="chevron-right" size={13} /> {t.pitCollapseAll}
                    </button>
                  </>
                )}
                <button type="button" className="button button-small button-secondary" onClick={() => dodajOsobe()}>
                  <Icon name="plus" size={13} /> {t.pitAddPerson}
                </button>
              </span>
            }
          >
            {dane.osoby.length === 0 && <p className="pod-note">{t.pitNoPeople}</p>}
          </FormSection>

          {[...dane.osoby]
            .sort((a, b) => nazwaOsoby(a).localeCompare(nazwaOsoby(b), 'pl'))
            .map((o) => {
              const id = rekord ? dokumentId(rekord.id, o.klucz) : '';
              return (
                <OsobaForm
                  key={`${o.klucz}-${zwin.wersja}`}
                  t={t}
                  locale={locale}
                  rok={rok}
                  osoba={o}
                  prev={wiersz ? poprzedniaOsoba(wszystkie, wiersz, o) : null}
                  zus={(o.pesel && zusRoku.get(o.pesel)) || null}
                  ocena={oceny.get(id)}
                  wInnych={wInnych(o)}
                  saved={!!rekord && !dirty}
                  zwinieta={zwin.wszystkie && !noweKlucze.current.has(o.klucz)}
                  onChange={(patch) => setOsoba(o.klucz, patch)}
                  onRemove={async () => {
                    if (await notify.confirm(sub(t.pitPersonRemoveConfirm, { name: nazwaOsoby(o) || t.pitNewPerson }), { danger: true, confirmLabel: t.pitDelete })) {
                      setDane((d) => ({ ...d, osoby: d.osoby.filter((x) => x.klucz !== o.klucz) }));
                    }
                  }}
                  onApply={() => void zastosuj(o)}
                  onFiles={() => onFiles([id])}
                  onSign={() => onSign([id])}
                  onFiled={(z) => onFiled([id], z)}
                  dokument={rekord ? id : null}
                  onWysylkaZmiana={onChangedElsewhere}
                />
              );
            })}

          <Pit4RForm
            t={t}
            locale={locale}
            rok={rok}
            dane={dane}
            prev={prev4r}
            saved={!!rekord && !dirty}
            zlozone={!!dane.pit4r?.zlozone}
            onChange={(p) => setDane((d) => ({ ...d, pit4r: p }))}
            onFiles={() => rekord && onFiles([dokumentId(rekord.id, null)])}
            onSign={() => rekord && onSign([dokumentId(rekord.id, null)])}
            onFiled={(z) => rekord && onFiled([dokumentId(rekord.id, null)], z)}
            dokument={rekord ? dokumentId(rekord.id, null) : null}
            onWysylkaZmiana={onChangedElsewhere}
          />

          <ModalFooter
            className="page-action-bar"
            note={note}
            onSubmit={() => void save()}
            submitLabel={rekord ? t.pitSave : t.pitAdd}
            submitIcon={rekord ? 'save' : 'plus'}
            submitDisabled={!dirty || (!rekord && !canAdd)}
            submitTitle={!rekord && !canAdd ? t.pitNewNeeds : undefined}
            busy={busy === 'save'}
          />
        </div>
      </div>
      {busy === 'apply' && <BusyOverlay label={t.loading} />}
    </>
  );
};

/* ================================ Result window ================================ */

const Licznik: React.FC<{ value: number; label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = ({ value, label, tone }) => (
  <div className={`podpis-sum__stat is-${value > 0 ? tone : 'neutral'}`}>
    <span className="podpis-sum__stat-value">{value}</span>
    <span className="podpis-sum__stat-label">{label}</span>
  </div>
);

/** After "Pobierz" or "Podpisz": what was written — each file one click from opening — and what was held back and why. */
const Podsumowanie: React.FC<{
  t: T;
  rok: number;
  podpisano: boolean;
  wynik: PodatkiPitPlikiResult;
  onZaznacz: (ids: string[]) => void;
  onClose: () => void;
}> = ({ t, rok, podpisano, wynik, onZaznacz, onClose }) => {
  const notify = useNotify();
  const { folder, zapisane, pominiete, niepodpisane, przerwano, podpis, wysylki } = wynik;
  const reszta = [...pominiete, ...niepodpisane].map((x) => x.id);
  const otworz = async (sciezka: string) => {
    if (!(await window.electronAPI.openFile(sciezka))) notify.error(t.pitSumFileMissing);
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader
          icon={zapisane.length > 0 && reszta.length === 0 ? 'check-circle' : 'alert-triangle'}
          tone={zapisane.length === 0 ? 'danger' : 'accent'}
          title={podpisano ? t.pitSumSigned : t.pitSumFiles}
          subtitle={podpisano && podpis ? sub(t.pitSumSignedSub, { rok, kto: podpis.podmiot }) : sub(t.pitSumFilesSub, { rok })}
        />
        <div className="modal-body modal-body--sectioned">
          <div className="podpis-sum__stats">
            <Licznik value={zapisane.length} label={t.pitSumSaved} tone="success" />
            <Licznik value={pominiete.length} label={t.pitSumSkipped} tone="warning" />
            {podpisano && <Licznik value={niepodpisane.length} label={t.pitSumUnsigned} tone="danger" />}
          </div>
          {zapisane.length === 0 && (
            <div className="callout callout--danger" role="alert">
              <Icon name="alert-circle" size={16} />
              <div className="callout__body">{t.pitSumNothing}</div>
            </div>
          )}
          {przerwano && (
            <div className="callout callout--warning">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">{sub(t.pitSumStopped, { reason: przerwano })}</div>
            </div>
          )}
          {zapisane.length > 0 && (
            <FormSection icon={podpisano ? 'signature' : 'download'} title={sub(t.pitSumSavedList, { n: zapisane.length })}>
              {folder && <div className="podpis-sum__folder">{sub(t.pitSumFolder, { folder })}</div>}
              <ul className="podpis-sum__list">
                {zapisane.slice(0, 60).map((p, i) => (
                  <li key={`${p.id}${i}`}>
                    <span className="podpis-sum__name">{p.nazwa}</span>
                    <button type="button" className="podpis-sum__file" onClick={() => void otworz(p.sciezka)}>
                      <Icon name="file-text" size={13} /> {baseName(p.sciezka)}
                    </button>
                  </li>
                ))}
                {zapisane.length > 60 && <li className="podpis-sum__name">{sub(t.pitSignMore, { n: zapisane.length - 60 })}</li>}
              </ul>
            </FormSection>
          )}
          {pominiete.length > 0 && (
            <FormSection icon="alert-triangle" title={sub(t.pitSumSkippedList, { n: pominiete.length })}>
              <ul className="podpis-sum__list">
                {pominiete.map((p) => (
                  <li key={p.id}>
                    <span className="podpis-sum__name">{p.nazwa}</span>
                    <span className="podpis-sum__reason">{p.powod}</span>
                  </li>
                ))}
              </ul>
            </FormSection>
          )}
          {wysylki && wysylki.length > 0 && (
            <FormSection
              icon="mail"
              title={t.podSumSentTitle
                .replace('{env}', wysylki[0].srodowisko === 'prod' ? t.citEnvProd : t.citEnvTest)
                .replace('{n}', String(wysylki.length))}
              description={t.podSumSentDesc}
            >
              {wysylki.some((w) => w.niezapisana) && (
                <div className="callout callout--danger" role="alert">
                  <Icon name="alert-circle" size={16} />
                  <div className="callout__body">{t.pitSendNotRecorded}</div>
                </div>
              )}
              <ul className="podpis-sum__list">
                {wysylki.map((w) => (
                  <li key={w.id}>
                    <span className="podpis-sum__name">{w.nazwa}</span>
                    <span className={`status-badge ${klasaEtapu(w.status, w.refId, w.niepewna)}`}>
                      {etapWysylkiText(t, w.status, w.refId, w.niepewna)}
                    </span>
                    {w.refId && <span className="podpis-sum__reason">{t.citSendRef.replace('{ref}', w.refId)}</span>}
                    {w.opis && <span className="podpis-sum__reason">{w.opis}</span>}
                  </li>
                ))}
              </ul>
            </FormSection>
          )}
          {niepodpisane.length > 0 && (
            <FormSection icon="clock" title={sub(t.pitSumUnsignedList, { n: niepodpisane.length })}>
              <ul className="podpis-sum__list">
                {niepodpisane.map((p) => (
                  <li key={p.id}>
                    <span className="podpis-sum__name">{p.nazwa}</span>
                  </li>
                ))}
              </ul>
            </FormSection>
          )}
        </div>
        <ModalFooter
          onCancel={onClose}
          cancelLabel={t.close}
          secondaryAction={
            reszta.length > 0 ? (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  onZaznacz(reszta);
                  onClose();
                }}
              >
                <Icon name="check-circle" size={14} /> {sub(t.pitSumSelectRest, { n: reszta.length })}
              </button>
            ) : undefined
          }
          onSubmit={folder ? () => void otworz(folder) : undefined}
          submitLabel={t.pitSumOpenFolder}
          submitIcon="folder"
          autoFocus={folder ? 'submit' : 'cancel'}
        />
      </div>
    </div>
  );
};

/** "Oznacz jako złożone": the gateway's reference number, one for the whole selection (or none). */
const ZlozoneModal: React.FC<{ t: T; n: number; onSubmit: (ref: string) => void; onClose: () => void }> = ({
  t,
  n,
  onSubmit,
  onClose,
}) => {
  const [ref, setRef] = useState('');
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--sm" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader icon="check-circle" tone="accent" title={t.pitFiledTitle} subtitle={sub(t.pitFiledSubtitle, { n })} />
        <div className="modal-body">
          <p className="pod-note">{t.pitFiledDesc}</p>
          <FormField label={t.pitFiledRefLabel} htmlFor="pit-ref" hint={t.pitFiledRefHint}>
            <input id="pit-ref" type="text" className="input-mono" value={ref} onChange={(e) => setRef(e.target.value)} autoFocus />
          </FormField>
        </div>
        <ModalFooter onCancel={onClose} cancelLabel={t.close} onSubmit={() => onSubmit(ref.trim())} submitLabel={t.pitFiledSubmit} submitIcon="check" />
      </div>
    </div>
  );
};

/** "Zasil z XML": the year of the files to load, then the folder is picked. */
const ZasilModal: React.FC<{ t: T; rok: number; onSubmit: (zRoku: number) => void; onClose: () => void }> = ({
  t,
  rok,
  onSubmit,
  onClose,
}) => {
  const [zRoku, setZRoku] = useState(String(Math.min(rok, 2024)));
  const wartosc = Number(zRoku);
  const ok = Number.isInteger(wartosc) && wartosc >= 2024 && wartosc <= rok;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--sm" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader icon="upload" tone="accent" title={sub(t.pitSeedTitle, { rok })} />
        <div className="modal-body">
          <p className="pod-note">{sub(t.pitSeedDesc, { rok })}</p>
          <FormField label={t.pitSeedYear} htmlFor="pit-seed-rok">
            <input id="pit-seed-rok" type="text" inputMode="numeric" className="input-mono" value={zRoku} onChange={(e) => setZRoku(tylkoCyfry(e.target.value).slice(0, 4))} />
          </FormField>
        </div>
        <ModalFooter
          onCancel={onClose}
          cancelLabel={t.close}
          onSubmit={() => onSubmit(wartosc)}
          submitLabel={t.pitSeedSubmit}
          submitIcon="upload"
          submitDisabled={!ok}
        />
      </div>
    </div>
  );
};

/* ================================== The tab ================================== */

const domyslnyRok = (lata: number[]) => (lata.length > 0 ? Math.max(...lata) : new Date().getFullYear());

const PodatkiPit: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const notify = useNotify();
  const locale = language === 'en' ? 'en-GB' : 'pl-PL';

  const [lista, setLista] = useState<PodatekPit[]>([]);
  const [adresy, setAdresy] = useState<Adres[]>([]);
  const [zus, setZus] = useState<{
    platnicy: PodatekZusPlatnik[];
    rozliczenia: PodatekZusRozliczenie[];
  } | null>(null);
  /** The community picked in the "no PIT yet" section, carried into the new-community screen. */
  const [nowaZ, setNowaZ] = useState<Rejestr | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busy, setBusy] = useState<null | 'import' | 'carry' | 'files' | 'excel' | 'filed' | 'upo'>(null);
  const [rokWybrany, setRokWybrany] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [filtr, setFiltr] = useState<Filtr>('all');
  const [rozwiniete, setRozwiniete] = useState<Set<number>>(new Set());
  const navItem = useNavItem();
  const detail: number | 'nowy' | null =
    navItem.item === 'nowy' ? 'nowy' : navItem.item && /^\d+$/.test(navItem.item) ? Number(navItem.item) : null;
  const openDetail = (w: PodatekPit, nazwa: string) => navItem.open(String(w.id), nazwa);
  /** Ticked documents by id (`dokumentId`) — what the batch bar acts on. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [podpisIds, setPodpisIds] = useState<string[] | null>(null);
  const [pdfPodpisany, setPdfPodpisany] = useState(false);
  /** "Wyślij do e-Deklaracji" in the signing window. */
  const [wyslij, setWyslij] = useState(false);
  const [postep, setPostep] = useState<PodatkiPitPostep | null>(null);
  const [podsumowanie, setPodsumowanie] = useState<{ rok: number; podpisano: boolean; wynik: PodatkiPitPlikiResult } | null>(null);
  const [zlozoneIds, setZlozoneIds] = useState<string[] | null>(null);
  const [zasilOtwarte, setZasilOtwarte] = useState(false);
  const lastTickedRef = useRef<string | null>(null);
  useEffect(() => window.electronAPI.onPodatkiPitPostep(setPostep), []);
  // UPOs the automat fetched in the background: the rows swapped in, and a word about it.
  useEffect(
    () =>
      window.electronAPI.onPitUpo((wynik) => {
        const poId = new Map(wynik.rekordy.map((r) => [r.id, r]));
        setLista((prev) => prev.map((r) => poId.get(r.id) ?? r));
        const upo = wynik.wyniki.filter((w) => w.status === 200).length;
        const odrzucone = wynik.wyniki.filter((w) => w.status !== null && w.status >= 400);
        const msg = sub(t.pitUpoPush, { upo, odrz: odrzucone.length });
        if (odrzucone.length > 0) {
          notify.warning(`${msg} ${sub(t.pitUpoPushRejected, { list: odrzucone.map((w) => w.nazwa).join('; ') })}`, wynik.folder ? { file: wynik.folder } : undefined);
        } else if (upo > 0) {
          notify.success(msg, wynik.folder ? { file: wynik.folder } : undefined);
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language],
  );

  /** Overlapping reloads (a save, an automatic refresh): only the newest answer lands. */
  const loadSeq = useRequestSeq();
  const load = async (silent = false) => {
    const ticket = loadSeq.next();
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      const [rows, adr, zusDane] = await Promise.all([
        window.electronAPI.getPodatkiPit(),
        window.electronAPI.getAdresy().catch(() => []),
        // Without the ZUS tables (SQL not run yet) PIT simply shows no ZUS hints.
        window.electronAPI.getPodatkiZus().catch(() => null),
      ]);
      if (!loadSeq.isLatest(ticket)) return;
      setLista(rows);
      setAdresy(adr);
      setZus(zusDane);
    } catch (err: unknown) {
      if (!loadSeq.isLatest(ticket)) return;
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitLoadError);
    } finally {
      // An older load ending must not end the newer one's loader.
      if (loadSeq.isLatest(ticket)) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The register of communities is the Adresy list; a NIP is borrowed from the community's PIT rows of other years. */
  const rejestr = useMemo<Rejestr[]>(
    () =>
      adresy
        .map((a) => {
          const rdzenie = [a.nazwa, ...(a.alternativeNames ?? [])].map(rdzenWspolnoty).filter((x) => x !== '');
          return {
            nazwa: a.nazwa,
            platnik: nazwaPlatnikaZAdresu(a.nazwa),
            rdzenie,
            nip: lista.find((w) => rdzenie.includes(rdzenWspolnoty(w.dane.nazwa)))?.nip ?? '',
            kodUrzedu: a.identyfikacja?.kodUrzedu ?? '',
          };
        })
        .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl', { numeric: true })),
    [adresy, lista],
  );

  const lataZDanymi = useMemo(() => [...new Set(lista.map((r) => r.rok))], [lista]);
  const rok = rokWybrany ?? domyslnyRok(lataZDanymi);
  const lata = useMemo(() => {
    const nastepny = (lataZDanymi.length > 0 ? Math.max(...lataZDanymi) : new Date().getFullYear()) + 1;
    return [...new Set<number>([...lataZDanymi, nastepny, rok])].sort((a, b) => b - a);
  }, [lataZDanymi, rok]);

  const wRoku = useMemo(() => lista.filter((r) => r.rok === rok), [lista, rok]);
  /** The nearest earlier year that has data — "last year" may be several years back (2024 → 2026). */
  const rokPoprzedni = useMemo(() => {
    const wczesniejsze = lataZDanymi.filter((r) => r < rok);
    return wczesniejsze.length > 0 ? Math.max(...wczesniejsze) : null;
  }, [lataZDanymi, rok]);
  const brakujace = useMemo(() => {
    if (rokPoprzedni === null) return [];
    const nips = new Set(wRoku.map((r) => r.nip));
    return lista.filter((r) => r.rok === rokPoprzedni && !nips.has(r.nip));
  }, [lista, wRoku, rokPoprzedni]);
  const wzor = pitWzor(rok);
  /** Communities of the Adresy list that have no PIT in the year on screen. */
  const bezPit = useMemo(() => rejestr.filter((r) => !maPitRoku(r, wRoku)), [rejestr, wRoku]);

  const oceny = useMemo(() => {
    const m = new Map<string, Ocena>();
    for (const w of wRoku) for (const [k, v] of ocenDokumenty(w)) m.set(k, v);
    return m;
  }, [wRoku]);

  const dokumentyRoku = useMemo(() => wRoku.flatMap((w) => dokumentyWiersza(w).map((d) => d.id)), [wRoku]);

  const stanWiersza = (w: PodatekPit): { blad: boolean; wszystkoZlozone: boolean; doPrzegladu: boolean; wszystkieGotowe: boolean } => {
    const dok = dokumentyWiersza(w);
    const o = dok.map((d) => oceny.get(d.id));
    return {
      blad: o.some((x) => x?.stan === 'blad'),
      wszystkoZlozone: dok.length > 0 && o.every((x) => x?.stan === 'zlozone'),
      doPrzegladu: w.dane.osoby.some((x) => x.przeglad.length > 0) || (w.dane.pit4r?.przeglad.length ?? 0) > 0,
      wszystkieGotowe: o.every((x) => x?.stan !== 'blad'),
    };
  };

  const wFiltrze = (w: PodatekPit, f: Filtr): boolean => {
    const s = stanWiersza(w);
    switch (f) {
      case 'all':
        return true;
      case 'errors':
        return s.blad;
      case 'ready':
        return !s.blad && !s.wszystkoZlozone;
      case 'waiting':
        return !s.wszystkoZlozone;
      case 'filed':
        return s.wszystkoZlozone;
    }
  };

  const liczniki = useMemo(() => {
    const c: Record<Filtr, number> = { all: 0, errors: 0, ready: 0, waiting: 0, filed: 0 };
    for (const w of wRoku) for (const f of FILTRY) if (wFiltrze(w, f)) c[f] += 1;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wRoku, oceny]);

  const visible = useMemo(() => {
    const query = foldText(search.trim());
    const digits = query.replace(/\D/g, '');
    return wRoku
      .filter((w) => wFiltrze(w, filtr))
      .filter(
        (w) =>
          !query ||
          foldText(nazwaWiersza(w)).includes(query) ||
          (digits !== '' && w.nip.includes(digits)) ||
          w.dane.osoby.some((o) => foldText(nazwaOsoby(o)).includes(query)),
      )
      .sort((a, b) => nazwaWiersza(a).localeCompare(nazwaWiersza(b), 'pl', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wRoku, search, filtr, oceny]);

  /* ----------------------------- Ticking documents ----------------------------- */

  const widoczneDokumenty = useMemo(() => visible.flatMap((w) => dokumentyWiersza(w).map((d) => d.id)), [visible]);
  // Ticks belong to the year on screen: a tick in another year would be acted on unseen.
  const zaznaczone = dokumentyRoku.filter((id) => selected.has(id));
  const wszystkieZaznaczone = widoczneDokumenty.length > 0 && widoczneDokumenty.every((id) => selected.has(id));
  const czesciowo = widoczneDokumenty.some((id) => selected.has(id)) && !wszystkieZaznaczone;

  const toggle = (ids: string[], range = false, kotwica?: string) => {
    const turnOn = !ids.every((id) => selected.has(id));
    setSelected((prev) => {
      const next = new Set(prev);
      let cel = ids;
      if (range && kotwica && lastTickedRef.current) {
        const od = widoczneDokumenty.indexOf(lastTickedRef.current);
        const doo = widoczneDokumenty.indexOf(kotwica);
        if (od >= 0 && doo >= 0) cel = widoczneDokumenty.slice(Math.min(od, doo), Math.max(od, doo) + 1);
      }
      for (const id of cel) {
        if (turnOn) next.add(id);
        else next.delete(id);
      }
      return next;
    });
    lastTickedRef.current = kotwica ?? ids[0] ?? null;
  };

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of widoczneDokumenty) {
        if (wszystkieZaznaczone) next.delete(id);
        else next.add(id);
      }
      return next;
    });
    lastTickedRef.current = null;
  };

  const zmienRok = (r: number) => {
    setRokWybrany(r);
    setSelected(new Set());
    lastTickedRef.current = null;
  };

  const ileWspolnot = (n: number) => plural(n, language, ['wspólnota', 'wspólnoty', 'wspólnot'], ['community', 'communities']);
  const ileWspolnotBiernik = (n: number) => plural(n, language, ['wspólnotę', 'wspólnoty', 'wspólnot'], ['community', 'communities']);
  const ileDokumentow = (n: number) => plural(n, language, ['dokument', 'dokumenty', 'dokumentów'], ['document', 'documents']);

  /* --------------------------------- Actions ---------------------------------- */

  const importXml = async () => {
    setBusy('import');
    try {
      const wynik: PodatkiPitImportResult | null = await window.electronAPI.importPitXml(rok);
      if (!wynik) return;
      const { folder, dodane, istniejace, osoby, plikow, doPrzegladu, pominiete } = wynik;
      if (dodane === 0) {
        notify.info(sub(t.pitImportedNothing, { folder, n: ileWspolnot(istniejace) }));
      } else {
        notify.success(
          [
            sub(t.pitImported, { folder, n: ileWspolnotBiernik(dodane), osoby: `${osoby} PIT-11`, pliki: `${plikow} plików` }),
            doPrzegladu > 0 ? sub(t.pitImportedReview, { n: doPrzegladu }) : '',
            pominiete.length > 0 ? sub(t.pitImportedSkipped, { n: pominiete.length }) : '',
          ]
            .filter(Boolean)
            .join(' '),
        );
      }
      setRokWybrany(rok);
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitImportError);
    } finally {
      setBusy(null);
    }
  };

  const carry = async () => {
    if (rokPoprzedni === null) return;
    setBusy('carry');
    try {
      const n = await window.electronAPI.przeniesPitNaRok(rokPoprzedni, rok);
      notify.success(sub(t.pitCarried, { rok, n: ileWspolnotBiernik(n) }));
      setRokWybrany(rok);
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitCarryError);
    } finally {
      setBusy(null);
    }
  };

  /** Loads the XML files as `zRoku` (a folder is picked), then carries the whole year over to the one on screen. */
  const zasil = async (zRoku: number) => {
    setZasilOtwarte(false);
    setBusy('import');
    try {
      const wynik = await window.electronAPI.importPitXml(zRoku);
      if (!wynik) return;
      if (zRoku !== rok) await window.electronAPI.przeniesPitNaRok(zRoku, rok);
      notify.success(sub(t.pitSeedDone, { zrok: zRoku, rok, n: ileWspolnotBiernik(wynik.dodane + wynik.istniejace) }));
      if (wynik.doPrzegladu > 0) notify.warning(sub(t.pitImportedReview, { n: wynik.doPrzegladu }));
      setRokWybrany(rok);
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitSeedError);
    } finally {
      setBusy(null);
    }
  };

  const excelSzablon = async () => {
    setBusy('excel');
    try {
      const r = await window.electronAPI.pitExcelSzablon(rok);
      if (r) notify.success(sub(t.pitExcelSaved, { file: baseName(r.filePath) }), { file: r.filePath });
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitExcelTemplateError);
    } finally {
      setBusy(null);
    }
  };

  const excelWczytaj = async () => {
    setBusy('excel');
    try {
      const r = await window.electronAPI.pitExcelWczytaj(rok);
      if (!r) return;
      const czesci = [
        r.zmienione > 0 ? sub(t.pitExcelRead_ok, { file: r.plikNazwa, n: r.zmienione }) : sub(t.pitExcelRead_none, { file: r.plikNazwa }),
        r.pominiete.length > 0 ? sub(t.pitExcelRead_skipped, { n: r.pominiete.length }) : '',
        r.ostrzezenia.length > 0 ? sub(t.pitExcelRead_warn, { list: r.ostrzezenia.slice(0, 3).join('; ') }) : '',
      ].filter(Boolean);
      const tekst = czesci.join(' ');
      if (r.pominiete.length > 0 || r.ostrzezenia.length > 0) notify.warning(tekst);
      else notify.success(tekst);
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitExcelReadError);
    } finally {
      setBusy(null);
    }
  };

  /** Writes the XML and / or PDF of documents; the result window says what was held back and why. */
  const pliki = async (ids: string[], tryb: 'xml' | 'pdf' | 'oba' = 'oba') => {
    if (ids.length === 0) return;
    setBusy('files');
    try {
      const wynik = await window.electronAPI.pitPliki(rok, ids, tryb);
      setPodsumowanie({ rok, podpisano: false, wynik });
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitFilesError);
    } finally {
      setBusy(null);
    }
  };

  const podpiszWiele = async (wybor: PodpisWybor) => {
    if (!podpisIds) return;
    setPostep(null);
    // On production, a correction an earlier send holds back is named and confirmed before anything is signed.
    const wiersze = new Map(lista.filter((w) => w.rok === rok).map((w) => [w.id, w]));
    const potwierdzoneKorekty = await potwierdzKorektyDokumentow(
      t,
      notify,
      podpisIds.flatMap((id) => {
        const r = rozbijDokumentId(id);
        const w = r ? wiersze.get(r.wierszId) : undefined;
        if (!r || !w) return [];
        const osoba = r.klucz === null ? null : w.dane.osoby.find((o) => o.klucz === r.klucz);
        const doc = r.klucz === null ? w.dane.pit4r : osoba;
        if (!doc) return [];
        return [
          {
            klucz: id,
            nazwa: `${nazwaWiersza(w)} — ${osoba ? nazwaOsoby(osoba) : 'PIT-4R'}`,
            cel: doc.cel,
            wysylki: doc.wysylki,
            zlozone: doc.zlozone,
          },
        ];
      }),
      wyslij,
    );
    const wynik = await window.electronAPI.podpiszPit(rok, podpisIds, wybor, { pdfPodpisany, wyslij, potwierdzoneKorekty });
    setPodpisIds(null);
    setPostep(null);
    setPodsumowanie({ rok, podpisano: true, wynik });
    if (wynik.zapisane.length > 0) setSelected(new Set());
    await load(true);
  };

  const ustawZlozone = async (ids: string[], zlozone: boolean, numerRef: string) => {
    setBusy('filed');
    try {
      const rows = await window.electronAPI.setPitZlozone(ids, zlozone, numerRef);
      const poId = new Map(rows.map((r) => [r.id, r]));
      setLista((prev) => prev.map((r) => poId.get(r.id) ?? r));
      notify.success(sub(zlozone ? t.pitFiledMarked : t.pitFiledUnmarked, { n: ids.length }));
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.pitFiledError);
      await load(true);
    } finally {
      setBusy(null);
    }
  };

  const zadajZlozone = (ids: string[], zlozone: boolean) => {
    if (zlozone) setZlozoneIds(ids);
    else void ustawZlozone(ids, false, '');
  };

  if (isLoading) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  /** The community open on its own screen; one that is gone by now shows the list. */
  const otwarty = typeof detail === 'number' ? lista.find((r) => r.id === detail) ?? null : null;

  const okna = (
    <>
      {podpisIds && (
        <PodpisKartaModal
          language={language}
          title={t.pitSignTitle}
          subtitle={sub(t.pitSignSubtitle, { rok, n: ileDokumentow(podpisIds.length) })}
          extra={(_cert: PodpisCertyfikat | null) => {
            const wiersze = new Map(lista.filter((w) => w.rok === rok).map((w) => [w.id, w]));
            const braki: string[] = [];
            let gotowe = 0;
            for (const id of podpisIds) {
              const o = oceny.get(id);
              if (o && !maBlad(o.problemy)) gotowe += 1;
              else {
                const wiersz = wiersze.get(Number(id.split(':')[0]));
                const osoba = wiersz?.dane.osoby.find((x) => dokumentId(wiersz.id, x.klucz) === id);
                braki.push(
                  `${wiersz ? nazwaWiersza(wiersz) : id}${osoba ? ` — ${nazwaOsoby(osoba)}` : ' — PIT-4R'}: ${(o?.problemy ?? [])
                    .filter((p) => p.poziom === 'blad')
                    .map((p) => p.tekst)
                    .join(' ')}`,
                );
              }
            }
            return (
              <FormSection icon="file-check" title={sub(t.pitSignReady, { n: gotowe })} description={t.pitSignXmlNote}>
                {gotowe === 0 && (
                  <div className="callout callout--danger" role="alert">
                    <Icon name="alert-circle" size={16} />
                    <div className="callout__body">{t.pitSignNothing}</div>
                  </div>
                )}
                {braki.length > 0 && (
                  <div className="callout callout--warning">
                    <Icon name="alert-triangle" size={16} />
                    <div className="callout__body">
                      {sub(t.pitSignSkipped, { n: braki.length })}
                      <ul className="podpis-gotowosc__list">
                        {(braki.length <= 6 ? braki : [...braki.slice(0, 5), sub(t.pitSignMore, { n: braki.length - 5 })]).map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                <PodpiszTezPdf checked={pdfPodpisany} onChange={setPdfPodpisany} label={t.pitSignPdfOption} hint={t.pitSignPdfOptionHint} />
                <WyslijOpcja t={t} checked={wyslij} onChange={setWyslij} hint={t.pitSendOptionHint} />
              </FormSection>
            );
          }}
          submitLabel={sub(t.pitSignSubmit, {
            n: ileDokumentow(podpisIds.filter((id) => oceny.has(id) && !maBlad(oceny.get(id)!.problemy)).length),
          })}
          submitDisabled={podpisIds.every((id) => !oceny.has(id) || maBlad(oceny.get(id)!.problemy))}
          pinHint={sub(t.pitSignPinHint, { n: ileDokumentow(podpisIds.length) })}
          postep={postep}
          onPrzerwij={() => void window.electronAPI.przerwijPodpisPit()}
          onPodpisz={podpiszWiele}
          onClose={() => setPodpisIds(null)}
        />
      )}
      {zasilOtwarte && <ZasilModal t={t} rok={rok} onSubmit={(z) => void zasil(z)} onClose={() => setZasilOtwarte(false)} />}
      {zlozoneIds && (
        <ZlozoneModal
          t={t}
          n={zlozoneIds.length}
          onClose={() => setZlozoneIds(null)}
          onSubmit={(ref) => {
            const ids = zlozoneIds;
            setZlozoneIds(null);
            void ustawZlozone(ids, true, ref);
          }}
        />
      )}
      {podsumowanie && (
        <Podsumowanie
          t={t}
          rok={podsumowanie.rok}
          podpisano={podsumowanie.podpisano}
          wynik={podsumowanie.wynik}
          onZaznacz={(ids) => {
            setSelected(new Set(ids));
            lastTickedRef.current = null;
          }}
          onClose={() => setPodsumowanie(null)}
        />
      )}
      {busy === 'import' && <BusyOverlay label={t.pitImporting} />}
      {busy === 'files' && <BusyOverlay label={t.pitDownloadingAll} />}
      {busy === 'excel' && <BusyOverlay label={t.pitExcelReading} />}
    </>
  );

  if (detail === 'nowy' || otwarty) {
    return (
      <>
        <WspolnotaScreen
          key={detail}
          t={t}
          locale={locale}
          rok={otwarty?.rok ?? rok}
          rekord={otwarty}
          wszystkie={lista}
          rejestr={rejestr}
          wstepnie={nowaZ}
          zus={zus}
          onBack={() => navItem.close()}
          onSaved={(saved) => {
            setLista((prev) => [...prev.filter((r) => r.id !== saved.id), saved]);
            navItem.replace(String(saved.id), saved.dane.nazwa || saved.nip);
          }}
          onDeleted={() => {
            navItem.close();
            void load(true);
          }}
          onChangedElsewhere={() => void load(true)}
          onFiles={(ids) => void pliki(ids)}
          onSign={(ids) => setPodpisIds(ids)}
          onFiled={zadajZlozone}
        />
        {okna}
      </>
    );
  }

  /* ------------------------------------ List ------------------------------------ */

  const renderDokument = (w: PodatekPit, dok: { id: string; osoba: PitOsoba | null }) => {
    const o = oceny.get(dok.id);
    const stan: PitStan = o?.stan ?? 'gotowe';
    const zlozone = dok.osoba ? dok.osoba.zlozone : w.dane.pit4r?.zlozone ?? null;
    const wyslana = ostatniaWysylka(wysylkiDokumentu(w, dok.osoba?.klucz ?? null));
    const k = dok.osoba ? obliczOsobe(dok.osoba) : null;
    const k4 = !dok.osoba && w.dane.pit4r ? obliczPit4R(w.dane.pit4r) : null;
    const korekta = dok.osoba ? dok.osoba.cel === 2 : w.dane.pit4r?.cel === 2;
    const doPrzegladu = dok.osoba ? dok.osoba.przeglad.length > 0 : (w.dane.pit4r?.przeglad.length ?? 0) > 0;
    const zaliczki = k ? (k.etat?.zaliczka ?? 0) + (k.art13?.zaliczka ?? 0) + (k.zlecenie?.zaliczka ?? 0) : (k4?.rokSuma ?? 0);
    const przychod = k ? (k.zarzad ?? 0) + (k.etat?.przychod ?? 0) + (k.art13?.przychod ?? 0) + (k.zlecenie?.przychod ?? 0) : null;
    const tytuly = dok.osoba ? PIT_TYTULY.filter((x) => maTytul(dok.osoba!, x)).map((x) => TYTUL_ETYKIETA(t, x)) : [];
    const isSelected = selected.has(dok.id);
    return (
      <li key={dok.id} className={`pit-doc${isSelected ? ' is-selected' : ''} pit-doc--${stan}`}>
        <span className="ksieg-row__select">
          <label
            className={`ks-check${isSelected ? ' is-on' : ''}`}
            data-tip={t.pitSelectFor}
            onMouseDown={(e) => {
              if (e.shiftKey) e.preventDefault();
            }}
          >
            <input
              type="checkbox"
              className="ks-check__input"
              checked={isSelected}
              onChange={(e) => toggle([dok.id], (e.nativeEvent as MouseEvent).shiftKey === true, dok.id)}
              aria-label={`${t.pitSelectFor}: ${dok.osoba ? nazwaOsoby(dok.osoba) : 'PIT-4R'}`}
            />
            <span className="ks-check__box" aria-hidden="true">
              <Icon name="check" size={12} strokeWidth={3} />
            </span>
          </label>
        </span>
        <div
          className="pit-doc__main"
          role="button"
          tabIndex={0}
          onClick={() => openDetail(w, nazwaWiersza(w))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openDetail(w, nazwaWiersza(w));
            }
          }}
        >
          <span className="pit-doc__kind">{dok.osoba ? t.pitDocPit11 : t.pitDocPit4r}</span>
          <span className="pit-doc__name">{dok.osoba ? nazwaOsoby(dok.osoba) || t.pitNewPerson : sub(t.pitRowPit4r, { kwota: zl0(zaliczki) })}</span>
          <span className="pit-doc__meta">
            {tytuly.join(' · ')}
            {przychod !== null && przychod > 0 && <> · {zl2(przychod)}</>}
            {dok.osoba && zaliczki > 0 && <> · {t.pitRowAdvances} {zl0(zaliczki)}</>}
            {korekta && <> · {t.pitDocCorrection}</>}
            {doPrzegladu && (
              <span className="pod-meta-warning">
                {' '}
                · <Icon name="alert-triangle" size={12} /> {t.pitRowReview}
              </span>
            )}
          </span>
        </div>
        <span
          className={`status-badge ${stan === 'blad' ? 'status-pending' : stan === 'uwagi' ? 'status-info' : 'status-neutral'}`}
          data-tip={(o?.problemy ?? []).map((p) => p.tekst).join('\n') || undefined}
          hidden={stan === 'zlozone'}
        >
          {stan === 'blad' ? t.pitStatusError : stan === 'uwagi' ? t.pitStatusWarn : t.pitStatusReady}
        </span>
        {wyslana && (
          <span
            className={`status-badge ${etapWysylki(t, wyslana).klasa}`}
            data-tip={[wyslana.refId ? t.citSendRef.replace('{ref}', wyslana.refId) : '', wyslana.opis].filter(Boolean).join('\n') || undefined}
          >
            {wyslana.srodowisko === 'test' ? `${t.citEnvTest} · ` : ''}
            {etapWysylki(t, wyslana).text}
          </span>
        )}
        <div className="pod-row__dom">
          <DomSlot
            t={t}
            locale={locale}
            dom={zlozone ? { at: zlozone.at, by: zlozone.by } : null}
            busy={busy === 'filed'}
            onSet={(z) => zadajZlozone([dok.id], z)}
            labels={{
              done: t.pitFiledDone,
              mark: t.pitFiledMark,
              undo: t.pitFiledUndo,
              doneBy: zlozone ? filedTitle(t, zlozone, locale) : '',
            }}
          />
        </div>
      </li>
    );
  };

  const renderWiersz = (w: PodatekPit) => {
    const s = stanWiersza(w);
    const dok = dokumentyWiersza(w);
    const idy = dok.map((d) => d.id);
    const wszystkie = idy.every((id) => selected.has(id));
    const czesc = !wszystkie && idy.some((id) => selected.has(id));
    const rozw = rozwiniete.has(w.id);
    const nazwa = nazwaWiersza(w);
    const sumaZal = sumaZaliczekWiersza(w);
    const k4 = w.dane.pit4r ? obliczPit4R(w.dane.pit4r) : null;
    const stanKlasa = s.blad ? 'braki' : s.wszystkoZlozone ? 'zlozone' : 'gotowa';
    const zlozoneN = dok.filter((d) => oceny.get(d.id)?.stan === 'zlozone').length;
    return (
      <li key={w.id} className="pit-wsp">
        <div className="pod-item">
          <span className="ksieg-row__select">
            <label className={`ks-check${wszystkie ? ' is-on' : ''}${czesc ? ' is-mixed' : ''}`} data-tip={t.pitSelectFor}>
              <input
                type="checkbox"
                className="ks-check__input"
                checked={wszystkie}
                ref={(el) => {
                  if (el) el.indeterminate = czesc;
                }}
                onChange={() => toggle(idy)}
                aria-label={`${t.pitSelectFor}: ${nazwa}`}
              />
              <span className="ks-check__box" aria-hidden="true">
                <Icon name={czesc ? 'minus' : 'check'} size={12} strokeWidth={3} />
              </span>
            </label>
          </span>
          <div className={`zeb-row pod-row pod-row--${stanKlasa}${wszystkie ? ' is-selected' : ''}`}>
            <div
              className="pod-row__open"
              role="button"
              tabIndex={0}
              onClick={() => openDetail(w, nazwa)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openDetail(w, nazwa);
                }
              }}
            >
              <div className="zeb-date pod-kwota" data-tip={t.pitRowAdvances}>
                <span className="pod-kwota__label">{t.pitRowAdvances}</span>
                <span className={`pod-kwota__value${sumaZal >= 100000 ? ' is-s' : sumaZal >= 10000 ? ' is-m' : ''}`}>
                  {Math.round(sumaZal).toLocaleString('pl-PL').replace(/\s/g, ' ')}
                  <span className="pod-kwota__unit">zł</span>
                </span>
              </div>
              <div className="zeb-row__main">
                <span className="zeb-row__name">{nazwa}</span>
                <span className="zeb-row__meta">
                  <span>
                    <Icon name="file-text" size={13} /> {sub(t.pitRowNip, { nip: w.nip })}
                  </span>
                  <span>
                    <Icon name="users" size={13} /> {sub(t.pitRowPeople, { n: w.dane.osoby.length })}
                  </span>
                  <span>
                    <Icon name="table" size={13} /> {k4 ? sub(t.pitRowPit4r, { kwota: zl0(k4.rokSuma) }) : t.pitRowNoPit4r}
                  </span>
                  {s.doPrzegladu && (
                    <span className="pod-meta-warning">
                      <Icon name="alert-triangle" size={13} /> {t.pitRowReview}
                    </span>
                  )}
                </span>
              </div>
              <div className="zeb-row__side">
                <span className={`status-badge ${s.blad ? 'status-pending' : s.wszystkoZlozone ? 'status-success' : 'status-neutral'}`}>
                  {s.blad ? t.pitStatusError : s.wszystkoZlozone ? t.pitFiledDone : `${zlozoneN}/${dok.length} ${t.pitFilterFiled.toLowerCase()}`}
                </span>
              </div>
            </div>
            <div className="pod-row__dom">
              <button
                type="button"
                className="button button-small button-ghost"
                onClick={() =>
                  setRozwiniete((prev) => {
                    const next = new Set(prev);
                    if (next.has(w.id)) next.delete(w.id);
                    else next.add(w.id);
                    return next;
                  })
                }
                data-tip={rozw ? t.pitRowCollapse : t.pitRowExpand}
                aria-expanded={rozw}
              >
                <Icon name={rozw ? 'chevron-down' : 'chevron-right'} size={14} /> {sub(t.pitRowDocsButton, { n: dok.length })}
              </button>
            </div>
          </div>
        </div>
        {rozw && <ul className="pit-docs">{dok.map((d) => renderDokument(w, { id: d.id, osoba: d.klucz ? w.dane.osoby.find((o) => o.klucz === d.klucz) ?? null : null }))}</ul>}
      </li>
    );
  };

  const filtrEtykieta: Record<Filtr, string> = {
    all: t.pitFilterAll,
    errors: t.pitFilterErrors,
    ready: t.pitFilterReady,
    waiting: t.pitFilterWaiting,
    filed: t.pitFilterFiled,
  };
  const minRok = Math.min(...lata);
  const maxRok = Math.max(...lata);
  const zaliczkiRazem = wRoku.reduce((s, w) => s + sumaZaliczekWiersza(w), 0);
  const osoby = wRoku.reduce((n, w) => n + w.dane.osoby.length, 0);
  const doPrzegladu = wRoku.filter((w) => stanWiersza(w).doPrzegladu).length;
  const dokZlozone = dokumentyRoku.filter((id) => oceny.get(id)?.stan === 'zlozone').length;
  /** A send of the year the gateway has not answered for good — "Sprawdź UPO" shows while there is one. */
  const czekaUpo = wRoku.some(
    (w) => w.dane.osoby.some((o) => o.wysylki.some(czekaNaUpo)) || (w.dane.pit4r?.wysylki.some(czekaNaUpo) ?? false),
  );
  const procent = dokumentyRoku.length > 0 ? Math.round((dokZlozone / dokumentyRoku.length) * 100) : 0;
  const fakty =
    wRoku.length === 0
      ? [t.pitHeroEmpty]
      : [
          sub(t.pitHeroCount, { n: wRoku.length }),
          sub(t.pitHeroPeople, { n: osoby }),
          sub(t.pitHeroAdvances, { kwota: zl0(zaliczkiRazem) }),
          ...(doPrzegladu > 0 ? [sub(t.pitHeroReview, { n: doPrzegladu })] : []),
        ];
  const zaznaczoneZlozone = zaznaczone.filter((id) => oceny.get(id)?.stan === 'zlozone');
  const zaznaczoneNiezlozone = zaznaczone.filter((id) => oceny.get(id)?.stan !== 'zlozone');

  return (
    <div className="content-body">
      <header className="ksieg-hero pod-hero">
        <div className="ksieg-hero__art">
          <span className="pod-hero__art" aria-hidden="true">
            <Icon name="briefcase" size={40} />
          </span>
        </div>
        <div className="ksieg-hero__id">
          <span className="ksieg-hero__eyebrow">
            <Icon name="briefcase" size={13} /> {t.pitTitle}
          </span>
          <h1 className="ksieg-hero__month">
            {rok}
            <span>{t.pitHeroYear}</span>
          </h1>
          <p className="ksieg-hero__facts">{fakty.join(' · ')}</p>
        </div>
        <div className="ksieg-hero__nav">
          <button type="button" className="ksieg-nav-arrow" onClick={() => zmienRok(rok - 1)} disabled={rok <= minRok} data-tip={t.pitYearPrev} aria-label={t.pitYearPrev}>
            <Icon name="chevron-left" size={17} />
          </button>
          <Select
            overlay
            value={String(rok)}
            options={lata.map((r) => ({ value: String(r), label: lataZDanymi.includes(r) ? String(r) : sub(t.pitYearNew, { rok: r }) }))}
            onChange={(v) => zmienRok(Number(v))}
            ariaLabel={t.pitYear}
            className="ksieg-nav-select"
          />
          <button type="button" className="ksieg-nav-arrow" onClick={() => zmienRok(rok + 1)} disabled={rok >= maxRok} data-tip={t.pitYearNext} aria-label={t.pitYearNext}>
            <Icon name="chevron-right" size={17} />
          </button>
          <button
            type="button"
            className="ksieg-scan-btn"
            onClick={() => void pliki(dokumentyRoku)}
            disabled={busy !== null || wRoku.length === 0}
            data-tip={sub(t.pitDownloadAllHint, { rok })}
          >
            <Icon name={busy === 'files' ? 'loader' : 'download'} size={15} />
            <span>{t.pitDownloadAll}</span>
          </button>
          {czekaUpo && (
            <button
              type="button"
              className="ksieg-scan-btn"
              onClick={() => {
                setBusy('upo');
                void sprawdzUpoPit(t, notify, rok).then(async () => {
                  setBusy(null);
                  await load(true);
                });
              }}
              disabled={busy !== null}
              data-tip={t.pitUpoCheckHint}
            >
              <Icon name={busy === 'upo' ? 'loader' : 'refresh'} size={15} />
              <span>{t.citCheckUpo}</span>
            </button>
          )}
          <button type="button" className="ksieg-nav-arrow" onClick={() => void load(true)} disabled={isRefreshing} data-tip={t.pitRefresh} aria-label={t.pitRefresh}>
            <Icon name="refresh" size={16} />
          </button>
        </div>
        {wRoku.length > 0 && (
          <div className="ksieg-hero__progress">
            <div className="ksieg-progress__head">
              <span className="ksieg-progress__label">{t.pitFilterFiled}</span>
              <span className="ksieg-progress__value">
                {sub(t.pitHeroFiled, { done: dokZlozone, total: dokumentyRoku.length })}
                <strong>{procent}%</strong>
              </span>
            </div>
            <div className="ksieg-progress__track">
              <div className="ksieg-progress__fill" style={{ width: `${procent}%` }} />
            </div>
          </div>
        )}
      </header>

      <div className="zeb-toolbar">
        <div className="ksieg-search">
          <Icon name="search" size={15} />
          <input type="text" placeholder={t.pitSearch} value={search} onChange={(e) => setSearch(e.target.value)} />
          {search.trim() && (
            <button type="button" onClick={() => setSearch('')} data-tip={t.close} aria-label={t.close}>
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
        {wRoku.length > 0 && (
          <div className="zad-seg" role="group" aria-label={t.pitFilterLabel}>
            {FILTRY.map((f) => (
              <button
                key={f}
                type="button"
                className={`zad-seg__btn${filtr === f ? ' is-active' : ''}${liczniki[f] === 0 ? ' is-empty' : ''}`}
                aria-pressed={filtr === f}
                onClick={() => setFiltr(f)}
              >
                {filtrEtykieta[f]}
                <span className="zad-seg__count">{liczniki[f]}</span>
              </button>
            ))}
          </div>
        )}
        <div className="pod-toolbar-end">
          <button type="button" className="button button-secondary" onClick={() => void importXml()} disabled={busy !== null} data-tip={t.pitImportXmlHint}>
            <Icon name={busy === 'import' ? 'loader' : 'upload'} size={14} /> {t.pitImportXml}
          </button>
          <button type="button" className="button button-secondary" onClick={() => void excelSzablon()} disabled={busy !== null || wRoku.length === 0} data-tip={t.pitExcelTemplateHint}>
            <Icon name="table" size={14} /> {t.pitExcelTemplate}
          </button>
          <button type="button" className="button button-secondary" onClick={() => void excelWczytaj()} disabled={busy !== null || wRoku.length === 0} data-tip={t.pitExcelReadHint}>
            <Icon name="upload" size={14} /> {t.pitExcelRead}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setNowaZ(null);
              navItem.open('nowy', t.pitNew);
            }}
          >
            <Icon name="plus" size={14} /> {t.pitAdd}
          </button>
        </div>
      </div>

      <div className="page-form pod-list-page">
        {!wzor && (
          <div className="callout callout--danger" role="alert">
            <Icon name="alert-circle" size={16} />
            <div className="callout__body">{sub(t.pitFormMissing, { rok })}</div>
          </div>
        )}

        {wRoku.length === 0 ? (
          <div className="zeb-empty">
            <span className="zeb-tab-empty__icon">
              <Icon name="briefcase" size={22} />
            </span>
            <strong>{sub(t.pitEmptyTitle, { rok })}</strong>
            {rokPoprzedni !== null ? (
              <>
                <p>{sub(t.pitEmptyCarry, { prev: rokPoprzedni, rok })}</p>
                <button type="button" className="button button-primary" onClick={() => void carry()} disabled={busy !== null}>
                  <Icon name={busy === 'carry' ? 'loader' : 'copy'} size={14} /> {sub(t.pitEmptyCarryBtn, { prev: rokPoprzedni })}
                </button>
              </>
            ) : (
              <>
                <p>{t.pitEmptyText}</p>
                <button type="button" className="button button-primary" onClick={() => setZasilOtwarte(true)} disabled={busy !== null}>
                  <Icon name={busy === 'import' ? 'loader' : 'upload'} size={14} /> {sub(t.pitSeedBtn, { rok })}
                </button>
                <button type="button" className="button button-secondary" onClick={() => void importXml()} disabled={busy !== null}>
                  <Icon name="upload" size={14} /> {t.pitImportXml}
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {brakujace.length > 0 && rokPoprzedni !== null && (
              <div className="callout">
                <Icon name="info" size={16} />
                <div className="callout__body">{sub(t.pitCarryMissing, { prev: rokPoprzedni, n: ileWspolnot(brakujace.length), rok })}</div>
                <button type="button" className="button button-small button-secondary" onClick={() => void carry()} disabled={busy !== null}>
                  <Icon name={busy === 'carry' ? 'loader' : 'copy'} size={13} /> {t.pitCarryMissingBtn}
                </button>
              </div>
            )}
            {visible.length === 0 ? (
              <div className="zeb-nomatch">
                <Icon name="search" size={18} /> {t.pitNoMatch}
              </div>
            ) : (
              <>
                <div className="ksieg-selall pod-selall">
                  <span className="ksieg-row__select">
                    <label className={`ks-check${wszystkieZaznaczone ? ' is-on' : ''}${czesciowo ? ' is-mixed' : ''}`}>
                      <input
                        type="checkbox"
                        className="ks-check__input"
                        checked={wszystkieZaznaczone}
                        ref={(el) => {
                          if (el) el.indeterminate = czesciowo;
                        }}
                        onChange={toggleAllVisible}
                        aria-label={t.ksSelectAll}
                      />
                      <span className="ks-check__box" aria-hidden="true">
                        <Icon name={czesciowo ? 'minus' : 'check'} size={12} strokeWidth={3} />
                      </span>
                    </label>
                  </span>
                  <button type="button" className="ksieg-selall__label" onClick={toggleAllVisible}>
                    {wszystkieZaznaczone ? t.ksSelectNone : t.ksSelectAll}
                  </button>
                  <span className="ksieg-selall__hint">{t.ksSelectRangeHint}</span>
                  <span className="pit-selall__expand">
                    <button type="button" className="button button-small button-ghost" onClick={() => setRozwiniete(new Set(visible.map((w) => w.id)))}>
                      <Icon name="chevron-down" size={13} /> {t.pitExpandAll}
                    </button>
                    <button type="button" className="button button-small button-ghost" onClick={() => setRozwiniete(new Set())}>
                      <Icon name="chevron-right" size={13} /> {t.pitCollapseAll}
                    </button>
                  </span>
                </div>
                <ul className="zeb-list">{visible.map(renderWiersz)}</ul>
              </>
            )}
            {bezPit.length > 0 && (
              <PodatkiPozostaleGrupa label={t.podRest}>
                <PodatkiPozostale
                  icon="users"
                  title={sub(t.pitAdresyBezPit, { rok })}
                  description={t.pitAdresyBezPitHint}
                  persistKey="podatki-pit-bez-pit"
                  wpisy={bezPit.map((r) => ({ key: r.nazwa, nazwa: r.nazwa }))}
                  actionLabel={t.pitAdresyDodaj}
                  actionIcon="plus"
                  onAction={(nazwa) => {
                    const r = bezPit.find((x) => x.nazwa === nazwa);
                    if (!r) return;
                    setNowaZ(r);
                    navItem.open('nowy', r.nazwa);
                  }}
                />
              </PodatkiPozostaleGrupa>
            )}
          </>
        )}

        {zaznaczone.length > 0 && (
          <div className="ksieg-selbar">
            <Icon name="check-circle" size={16} />
            <span className="ksieg-selbar__text">{sub(t.pitSelectionBar, { n: zaznaczone.length })}</span>
            <button
              type="button"
              className="ksieg-selbar__clear"
              onClick={() => {
                setSelected(new Set());
                lastTickedRef.current = null;
              }}
            >
              {t.ksSelectClear}
            </button>
            {zaznaczoneZlozone.length > 0 && (
              <button type="button" className="button button-small button-ghost" disabled={busy !== null} onClick={() => void ustawZlozone(zaznaczoneZlozone, false, '')}>
                {sub(t.pitBatchUnfiled, { n: zaznaczoneZlozone.length })}
              </button>
            )}
            <button type="button" className="button button-secondary" disabled={busy !== null} onClick={() => void pliki(zaznaczone)}>
              <Icon name="download" size={14} /> {sub(t.pitBatchFiles, { n: zaznaczone.length })}
            </button>
            <button type="button" className="button button-secondary" disabled={busy !== null || podpisIds !== null} onClick={() => setPodpisIds(zaznaczone)}>
              <Icon name="signature" size={14} /> {sub(t.pitBatchSign, { n: zaznaczone.length })}
            </button>
            {zaznaczoneNiezlozone.length > 0 && (
              <button type="button" className="ksieg-book ksieg-book--sm" disabled={busy !== null} onClick={() => setZlozoneIds(zaznaczoneNiezlozone)}>
                <Icon name="check-circle" size={14} />
                <span>{sub(t.pitBatchFiled, { n: zaznaczoneNiezlozone.length })}</span>
              </button>
            )}
          </div>
        )}
      </div>
      {okna}
    </div>
  );
};

export default PodatkiPit;
