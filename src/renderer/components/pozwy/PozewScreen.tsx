import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Adres, PodatekAdres } from '../../../shared/types';
import {
  DZIEN_PLATNOSCI_DOMYSLNY,
  POZEW_STATUSY,
  POZEW_TRYBY,
  Pozew,
  PozewDane,
  PozewHistoria,
  PozewHistoriaUzycie,
  PozewPlik,
  PozewRoznicaRodzaj,
  PozewStatus,
  PozewTryb,
  PozewWierzyciel,
  PozewWycofane,
  PozwyHistoriaPostep,
  PozwyXlsPlik,
  dataLabel,
  domyslnyTerminMediow,
  formatGr,
  duplikatPozwu,
  kluczRoku,
  miesiacKey,
  miesiacLabel,
  MiesiacKey,
  nicNieWycofano,
  obliczPozew,
  poprawnaData,
  poprawnyPesel,
  pustyPozew,
  roznicePlikow,
  uporzadkujDecyzje,
  uzycieHistorii,
  wejscieZPozwu,
} from '../../../shared/pozwy';
import { kartaPozwu, nazwaPozycji as nazwaPozycjiKarty, TRYB_ETYKIETA } from '../../../shared/pozwy-karta';
import { useAsystentEkran } from '../../asystent/AsystentContext';
import { opisPozwu } from '../../../shared/asystent/ekran-pozwu';
import { ulicaZNumerem } from '../../../shared/podatki';
import { formatStamp, toDayKey } from '../../../shared/calendar';
import { useNotify } from '../Notifications';
import { useLeaveGuard } from '../../navigation';
import { ipcErrorMessage } from '../../ipcError';
import { structuralEqual } from '../../structuralEqual';
import { FormField, FormRow, FormSection, RequiredNote } from '../FormSection';
import { ModalFooter } from '../Modal';
import ScreenTitle from '../ScreenTitle';
import Icon from '../Icon';
import Loader from '../Loader';
import Select from '../Select';
import SearchableSelect from '../SearchableSelect';
import Tip from '../Tip';
import { KartaPodgladModal } from './KartaPodglad';
import { HistoriaPostepModal } from './HistoriaPostep';
import { CelWyboru, WplatyMiesiac } from './Wplaty';
import { STATUS_WIDOK, StawkiStan, T, kwota, miesiac, problemText, tabelaStawek, trybLabel, zrodloStawek } from './pozwyShared';
import TableScroll from '../TableScroll';

/**
 * What "unsaved changes" ignores: the saved result is rebuilt on every save; downloads and the status are
 * written on their own (the save keeps the stored ones).
 */
const NIE_EDYCJA = ['wynik', 'pobrania', 'status', 'statusy'] as const;
// The local day: toISOString() gives yesterday between midnight and 1:00 (2:00 in summer).
const dzisiaj = () => toDayKey(new Date());
const cyfry = (v: string) => v.replace(/\D/g, '');

function adresSiedziby(s: PodatekAdres | undefined): string {
  if (!s) return '';
  const miasto = [s.kodPocztowy, s.miejscowosc].filter(Boolean).join(' ');
  return [ulicaZNumerem(s), miasto].filter(Boolean).join(', ');
}

/** The debtor's address: the community's building and the flat. */
function adresLokalu(s: PodatekAdres | undefined, lokal: string): string {
  if (!s) return '';
  const nr = [s.nrDomu, lokal.trim()].filter(Boolean).join('/');
  const ulica = [s.ulica, nr].filter(Boolean).join(' ');
  const miasto = [s.kodPocztowy, s.miejscowosc].filter(Boolean).join(' ');
  return [ulica, miasto].filter(Boolean).join(', ');
}

/** The creditor as Adresy knows the community — empty where Adresy has nothing. */
function wierzycielZAdresu(a: Adres | undefined): PozewWierzyciel {
  const id = a?.identyfikacja;
  return {
    nazwa: id?.nazwaPelna?.trim() || a?.nazwa || '',
    adres: adresSiedziby(id?.siedziba),
    nip: cyfry(id?.nip ?? ''),
    regon: cyfry(id?.regon ?? ''),
  };
}

/** Wraps a button in the app's tooltip when it says why the button is off. */
const Powod: React.FC<{ tresc: string | null; children: React.ReactNode }> = ({ tresc, children }) =>
  tresc ? <Tip content={tresc}>{children}</Tip> : <>{children}</>;

type Busy = null | 'save' | 'docx' | 'pdf' | 'status' | 'delete' | 'dup' | 'xls' | 'ks' | 'historia';

/**
 * A file whose year is not settled: its name carries none, or several files chosen
 * together carry the same one (`zNazwy`). It waits for the user to type the year.
 */
interface BezRoku {
  plik: PozwyXlsPlik;
  kto: string;
  rok: string;
  /** The year the name gave, when other files of the same pick gave it too. */
  zNazwy?: number;
}

/**
 * One entry of Pozwy sądowe on its own screen: the community, the debtor, the
 * flat's account files, the reading of every gap, where each payment goes, and
 * the result with the rates it used. A new entry (`id` null) is created on its
 * first save.
 */
export const PozewScreen: React.FC<{
  t: T;
  locale: string;
  id: number | null;
  adresy: Adres[];
  stawki: StawkiStan;
  onStawkiRetry: () => void;
  onUzyjZapisanych: () => void;
  onBack: () => void;
  /** After a save; `nowy` when it created the entry. */
  onSaved: (pozew: Pozew, nowy: boolean) => void;
  onDeleted: () => void;
  /** Open another entry (a duplicate just made) as a new step. */
  onOpen: (pozew: Pozew) => void;
  /** Something the list shows changed without a save (a download). */
  onChanged: () => void;
}> = ({ t, locale, id, adresy, stawki, onStawkiRetry, onUzyjZapisanych, onBack, onSaved, onDeleted, onOpen, onChanged }) => {
  const notify = useNotify();
  const [loading, setLoading] = useState(id !== null);
  const [rekord, setRekord] = useState<Pozew | null>(null);
  const [adresNazwa, setAdresNazwa] = useState('');
  const [adresBaseline, setAdresBaseline] = useState('');
  const [dane, setDane] = useState<PozewDane>(() => pustyPozew(dzisiaj()));
  const [baseline, setBaseline] = useState<PozewDane>(dane);
  const [busy, setBusy] = useState<Busy>(null);
  const [podglad, setPodglad] = useState(false);
  const [bezRoku, setBezRoku] = useState<BezRoku[]>([]);
  const [wycofane, setWycofane] = useState<PozewWycofane | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [dragOverHist, setDragOverHist] = useState(false);
  // The latest state, for handlers that finish after an await (an edit made meanwhile is kept).
  const daneRef = useRef(dane);
  daneRef.current = dane;
  const adresRef = useRef(adresNazwa);
  adresRef.current = adresNazwa;

  useEffect(() => {
    if (id === null) return;
    let zywy = true;
    window.electronAPI
      .pozwyGet(id)
      .then((p) => {
        if (!zywy) return;
        setRekord(p);
        setAdresNazwa(p.adresNazwa);
        setAdresBaseline(p.adresNazwa);
        setDane(p.dane);
        setBaseline(p.dane);
      })
      .catch((err: unknown) => {
        if (!zywy) return;
        notify.error(ipcErrorMessage(err, t.pozLoadError));
        onBack();
      })
      .finally(() => zywy && setLoading(false));
    return () => {
      zywy = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const adres = adresy.find((a) => a.nazwa === adresNazwa);
  const tabela = tabelaStawek(stawki);
  const wynik = useMemo(
    () => (tabela ? obliczPozew(wejscieZPozwu(dane, tabela.stawki)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dane.pliki, dane.dzienPlatnosci, dane.odsetkiNaDzien, dane.odMiesiaca, dane.terminyMediow, dane.roznice, dane.przypisania, dane.wplatyDopisane, dane.ksiegowania, dane.historie, tabela],
  );
  const pozycje = useMemo(() => new Map((wynik?.pozycje ?? []).map((p) => [p.id, p] as const)), [wynik]);
  /** Months the claim may start from: every month with a charge, plus the chosen one if the files no longer hold it. */
  const miesiaceOd = useMemo(() => {
    const set = new Set((wynik?.pozycje ?? []).filter((p) => p.naliczenie > 0).map((p) => p.miesiac));
    if (dane.odMiesiaca) set.add(dane.odMiesiaca);
    return [...set].sort();
  }, [wynik, dane.odMiesiaca]);
  const nazwaPozycji = (pid: string) => {
    const p = pozycje.get(pid);
    return p ? nazwaPozycjiKarty(p) : pid;
  };

  const dirty = adresNazwa !== adresBaseline || !structuralEqual(dane, baseline, NIE_EDYCJA);
  const zapisanyWynik = rekord?.dane.wynik ?? null;
  /** The result now differs from the saved one with the inputs unchanged — new NBP rates, typically. */
  const wynikNieaktualny = !!rekord && !!wynik && !structuralEqual(zapisanyWynik?.wynik ?? null, wynik);
  const canSave = !!adresNazwa && !!dane.dluznik.imieNazwisko.trim();
  const peselZly = (p: string) => !!p && !poprawnyPesel(p);
  const peselBlad = dane.dluznik.pesele.some(peselZly) ? t.pozPeselInvalid : null;
  const ustawPesele = (zmiana: (pesele: string[]) => string[]) =>
    ustaw((d) => {
      const pesele = zmiana(d.dluznik.pesele);
      return { ...d, dluznik: { ...d.dluznik, pesele: pesele.length > 0 ? pesele : [''] } };
    });

  /** An edit after which the decisions resting on the old state are checked (files, Księgowania, flat, community). */
  const zmienZKontrola = (zmiana: (d: PozewDane) => PozewDane, nowyAdres = adresRef.current) => {
    const przed = daneRef.current;
    const { dane: po, wycofane: w } = uporzadkujDecyzje(przed, zmiana(przed), nowyAdres);
    setDane(po);
    if (!nicNieWycofano(w)) setWycofane(w);
  };
  const ustaw = (zmiana: (d: PozewDane) => PozewDane) => setDane((d) => zmiana(d));
  const ostatniaZmiana = dane.statusy[dane.statusy.length - 1];
  /**
   * A status picked on the cards. A saved entry takes it at once, on its own (as
   * the list's dropdown does) — the form's unsaved edits stay as they are and are
   * not saved with it. A new entry keeps it in the form until it is created.
   */
  const zmienStatus = async (status: PozewStatus) => {
    if (status === dane.status) return;
    if (!rekord) {
      ustaw((d) => ({ ...d, status, statusy: [{ status, at: new Date().toISOString(), by: '' }] }));
      return;
    }
    setBusy('status');
    try {
      const swiezy = await window.electronAPI.pozwyStatus(rekord.id, status);
      const { status: s, statusy } = swiezy.dane;
      setRekord(swiezy);
      setDane((d) => ({ ...d, status: s, statusy }));
      setBaseline((b) => ({ ...b, status: s, statusy }));
      notify.success(t.pozStatusSaved.replace('{status}', STATUS_WIDOK[s].label(t)));
      onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozStatusError));
    } finally {
      setBusy(null);
    }
  };

  /* ------------------------------- Save and leave ------------------------------- */

  const save = async (): Promise<boolean> => {
    if (!canSave) return false;
    setBusy('save');
    try {
      const teraz = new Date().toISOString();
      const zrodlo = zrodloStawek(stawki, teraz);
      // The result goes with exactly the inputs it was made from. Without confirmed rates
      // (still loading, NBP down) there is no new one: the saved result stays when its
      // inputs are unchanged — a note or a court reference does not undo a ready card —
      // and is dropped only when the inputs it was made from changed.
      const wejscie = wejscieZPozwu(dane, []);
      const wejscieBezZmian = !!rekord && structuralEqual(wejscie, wejscieZPozwu(rekord.dane, []));
      const doZapisu: PozewDane = {
        ...dane,
        wynik:
          wynik && zrodlo
            ? { obliczono: teraz, stawkiZrodlo: zrodlo, wynik }
            : wejscieBezZmian
              ? (rekord?.dane.wynik ?? null)
              : null,
      };
      const saved = rekord
        ? await window.electronAPI.pozwyZapisz(rekord.id, adresNazwa, doZapisu, rekord.updatedAt)
        : await window.electronAPI.pozwyDodaj(adresNazwa, doZapisu);
      setRekord(saved);
      setAdresBaseline(saved.adresNazwa);
      setBaseline(saved.dane);
      // An edit typed while the save was running is kept (the form stays dirty): only what the save
      // itself produces — the result, downloads, status — is taken from the stored pozew.
      const adresZmieniony = adresRef.current !== adresNazwa;
      if (!adresZmieniony) setAdresNazwa(saved.adresNazwa);
      if (daneRef.current === dane) {
        setDane(saved.dane);
      } else {
        const { wynik: sWynik, pobrania, status, statusy } = saved.dane;
        setDane((d) => ({ ...d, wynik: sWynik, pobrania, status, statusy }));
      }
      notify.success(t.pozSaved);
      onSaved(saved, !rekord);
      return true;
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozSaveError));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const confirmLeave = async (): Promise<boolean> => {
    if (!dirty) return true;
    const choice = await notify.unsaved(canSave ? t.pozUnsavedConfirm : t.pozUnsavedNoSave, {
      saveLabel: t.podUnsavedSave,
      discardLabel: t.podUnsavedDiscard,
      keepLabel: t.podUnsavedKeep,
      canSave,
    });
    if (choice === 'keep') return false;
    return choice === 'discard' || (await save());
  };
  useLeaveGuard(dirty ? confirmLeave : null);
  const back = async () => {
    if (await confirmLeave()) onBack();
  };

  /* --------------------------------- Row actions --------------------------------- */

  const remove = async () => {
    if (!rekord) return;
    const kto = rekord.dane.dluznik.imieNazwisko.trim() || t.pozNoName;
    if (!(await notify.confirm(t.pozDeleteConfirm.replace('{name}', kto), { danger: true, confirmLabel: t.delete }))) return;
    setBusy('delete');
    try {
      await window.electronAPI.pozwyUsun(rekord.id);
      notify.success(t.pozDeleted);
      onDeleted();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozDeleteError));
      setBusy(null);
    }
  };

  const duplicate = async () => {
    if (!rekord) return;
    if (dirty && !(await confirmLeave())) return;
    setBusy('dup');
    try {
      const zrodlo = await window.electronAPI.pozwyGet(rekord.id);
      const kopia = await window.electronAPI.pozwyDodaj(zrodlo.adresNazwa, duplikatPozwu(zrodlo.dane));
      notify.success(t.pozDuplicated);
      onOpen(kopia);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozDuplicateError));
    } finally {
      setBusy(null);
    }
  };

  /** The saved card, as DOCX or PDF. */
  const pobierz = async (format: 'docx' | 'pdf') => {
    if (!rekord) return;
    setBusy(format);
    try {
      const plik = await (format === 'pdf' ? window.electronAPI.pozwyPdf(rekord.id) : window.electronAPI.pozwyDocx(rekord.id));
      if (!plik) return;
      notify.success(t.pozDocxSaved.replace('{file}', plik.split(/[\\/]/).pop() ?? plik), { file: plik });
      // The download is noted on the stored row; take its list without touching the form.
      const swiezy = await window.electronAPI.pozwyGet(rekord.id);
      setRekord(swiezy);
      setDane((d) => ({ ...d, pobrania: swiezy.dane.pobrania }));
      setBaseline((b) => ({ ...b, pobrania: swiezy.dane.pobrania }));
      onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozDocxError));
    } finally {
      setBusy(null);
    }
  };

  /* ----------------------------------- Files ----------------------------------- */

  /** Adds the files under their years; false when the user declined to replace a year already loaded. */
  const dolacz = async (pliki: { plik: PozwyXlsPlik; rok: number }[], kto: string): Promise<boolean> => {
    if (pliki.length === 0) return true;
    const obecne = new Set(daneRef.current.pliki.map((p) => p.rok));
    const zastepowane = [...new Set(pliki.filter((p) => obecne.has(p.rok)).map((p) => p.rok))].sort();
    if (
      zastepowane.length > 0 &&
      !(await notify.confirm(t.pozXlsReplaceConfirm.replace('{lata}', zastepowane.join(', ')), {
        confirmLabel: t.pozXlsReplace,
      }))
    ) {
      return false;
    }
    const teraz = new Date().toISOString();
    zmienZKontrola((d) => {
      const wg = new Map<number, PozewPlik>(d.pliki.map((p) => [p.rok, p]));
      for (const { plik, rok } of pliki) {
        wg.set(rok, { nazwa: plik.nazwa, rok, wiersze: plik.wiersze, podsumowanie: plik.podsumowanie, wczytano: teraz, wczytal: kto });
      }
      return { ...d, pliki: [...wg.values()].sort((a, b) => a.rok - b.rok) };
    });
    return true;
  };

  const dodajXls = async (sciezki?: string[]) => {
    setBusy('xls');
    try {
      const res = await window.electronAPI.pozwyXls(sciezki);
      if (!res) return;
      if (res.bledy.length > 0) notify.error(res.bledy.join('\n'), t.pozXlsErrorTitle);
      // The name's stamp may be the export's date, not the year the sheet covers: files
      // of one pick that share a year would replace one another, so each is asked for.
      const ileWRoku = new Map<number, number>();
      for (const p of res.pliki) if (p.rok !== null) ileWRoku.set(p.rok, (ileWRoku.get(p.rok) ?? 0) + 1);
      const pewne = res.pliki.filter((p) => p.rok !== null && ileWRoku.get(p.rok) === 1);
      const doPytania: BezRoku[] = res.pliki
        .filter((p) => !pewne.includes(p))
        .map((plik) =>
          plik.rok === null ? { plik, kto: res.kto, rok: '' } : { plik, kto: res.kto, rok: String(plik.rok), zNazwy: plik.rok },
        );
      if (doPytania.length > 0) setBezRoku((prev) => [...prev, ...doPytania]);
      await dolacz(
        pewne.map((p) => ({ plik: p, rok: p.rok as number })),
        res.kto,
      );
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozXlsError));
    } finally {
      setBusy(null);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const sciezki = Array.from(e.dataTransfer.files)
      .filter((f) => /\.xlsx?$/i.test(f.name))
      .map((f) => window.electronAPI.getPathForFile(f))
      .filter(Boolean);
    if (sciezki.length > 0) void dodajXls(sciezki);
  };

  const dodajZRokiem = async (i: number) => {
    const b = bezRoku[i];
    const rok = Number(b.rok);
    if (!Number.isInteger(rok) || rok < 2000 || rok > 2100) return;
    // Taken off the list only once added: a declined "replace?" leaves it waiting.
    if (await dolacz([{ plik: b.plik, rok }], b.kto)) setBezRoku((prev) => prev.filter((x) => x !== b));
  };

  const usunPlik = async (p: PozewPlik) => {
    if (!(await notify.confirm(t.pozXlsRemoveConfirm.replace('{rok}', String(p.rok)), { danger: true, confirmLabel: t.remove }))) return;
    zmienZKontrola((d) => ({ ...d, pliki: d.pliki.filter((x) => x.rok !== p.rok) }));
  };

  /* --------------------------------- Księgowania --------------------------------- */

  const lata = [...new Set(dane.pliki.map((p) => p.rok))].sort();
  const ksBlocked = !adresNazwa
    ? t.pozKsNeedsCommunity
    : !dane.dluznik.lokal.trim()
      ? t.pozKsNeedsFlat
      : lata.length === 0
        ? t.pozKsNeedsFiles
        : null;
  const sprawdzKsiegowania = async () => {
    if (ksBlocked) return;
    setBusy('ks');
    try {
      const ks = await window.electronAPI.pozwyKsiegowania(adresNazwa, dane.dluznik.lokal.trim(), lata);
      zmienZKontrola((d) => ({ ...d, ksiegowania: ks }));
      notify.success(t.pozKsDone.replace('{n}', String(ks.przelewy.length)).replace('{m}', String(ks.miesiace.length)));
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozKsError));
    } finally {
      setBusy(null);
    }
  };
  const ks = dane.ksiegowania;
  const ksBrakLat = ks ? lata.filter((r) => !ks.lata.includes(r)) : [];

  /* ------------------------------- The bank's history ------------------------------- */

  // Where reading histories has got to — the progress window shows from the first step (after the file dialog).
  const [historiaPostep, setHistoriaPostep] = useState<PozwyHistoriaPostep | null>(null);
  useEffect(() => window.electronAPI.onPozwyHistoriaPostep(setHistoriaPostep), []);

  /** Reads bank history PDFs; one of the same name already attached is replaced. */
  const dodajHistorie = async (sciezki?: string[]) => {
    setBusy('historia');
    setHistoriaPostep(null);
    try {
      const res = await window.electronAPI.pozwyHistoria(sciezki);
      if (!res) return;
      if (res.bledy.length > 0) notify.error(res.bledy.join('\n'), t.pozHistErrorTitle);
      if (res.historie.length === 0) return;
      zmienZKontrola((d) => {
        const nowe = new Set(res.historie.map((h) => h.plik));
        return { ...d, historie: [...d.historie.filter((h) => !nowe.has(h.plik)), ...res.historie] };
      });
      const n = res.historie.reduce((s, h) => s + h.przelewy.length, 0);
      const pominiete = res.historie.reduce((s, h) => s + h.pominiete, 0);
      notify.success(
        (pominiete > 0 ? t.pozHistDoneSkipped.replace('{m}', String(pominiete)) : t.pozHistDone).replace('{n}', String(n)),
      );
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozHistError));
    } finally {
      setHistoriaPostep(null);
      setBusy(null);
    }
  };

  const onDropHistorie = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverHist(false);
    if (busy !== null) return;
    const sciezki = Array.from(e.dataTransfer.files)
      .filter((f) => /\.pdf$/i.test(f.name))
      .map((f) => window.electronAPI.getPathForFile(f))
      .filter(Boolean);
    if (sciezki.length > 0) void dodajHistorie(sciezki);
  };

  const usunHistorie = async (h: PozewHistoria) => {
    if (!(await notify.confirm(t.pozHistRemoveConfirm.replace('{file}', h.plik), { danger: true, confirmLabel: t.remove }))) return;
    zmienZKontrola((d) => ({ ...d, historie: d.historie.filter((x) => x.plik !== h.plik) }));
  };

  /* ---------------------------------- Decisions ---------------------------------- */

  const luki = roznicePlikow(dane.pliki);
  const ustawRoznice = (klucz: string, kwotaLuki: number, rodzaj: PozewRoznicaRodzaj | '') =>
    ustaw((d) => {
      const roznice = { ...d.roznice };
      if (!rodzaj) delete roznice[klucz];
      else roznice[klucz] = { rodzaj, kwota: kwotaLuki, nazwa: roznice[klucz]?.nazwa ?? '', termin: roznice[klucz]?.termin ?? '' };
      return { ...d, roznice };
    });
  const ustawRozniceTekst = (klucz: string, pole: 'nazwa' | 'termin', v: string) =>
    ustaw((d) => (d.roznice[klucz] ? { ...d, roznice: { ...d.roznice, [klucz]: { ...d.roznice[klucz], [pole]: v } } } : d));
  const nierozstrzygniete = luki.filter((l) => dane.roznice[l.klucz]?.kwota !== l.kwota).length;

  const media = dane.pliki.flatMap((p) =>
    p.wiersze.filter((w) => w.mies > 0 && w.wnR > 0).map((w) => ({ rok: p.rok, mies: w.mies, kwota: Math.round(w.wnR * 100) })),
  );
  const ustawTermin = (klucz: string, v: string, domyslny: string) =>
    ustaw((d) => {
      const terminyMediow = { ...d.terminyMediow };
      if (!v || v === domyslny) delete terminyMediow[klucz];
      else terminyMediow[klucz] = v;
      return { ...d, terminyMediow };
    });

  const przypisz = (wid: string, wybor: CelWyboru) =>
    ustaw((d) => {
      const przypisania = { ...d.przypisania };
      if (wybor === 'auto') delete przypisania[wid];
      else przypisania[wid] = wybor;
      return { ...d, przypisania };
    });

  // A month's payments change with the added one, and so do its parts: its targets go back to automatic.
  const dopisz = (miesiacKlucz: MiesiacKey, grosze: number) =>
    ustaw((d) => {
      const wplatyDopisane = { ...d.wplatyDopisane };
      if (grosze > 0) wplatyDopisane[miesiacKlucz] = grosze;
      else delete wplatyDopisane[miesiacKlucz];
      const przypisania = Object.fromEntries(
        Object.entries(d.przypisania).filter(([wid]) => wid.split('#')[0] !== miesiacKlucz),
      );
      return { ...d, wplatyDopisane, przypisania };
    });

  const ustawUchwale = (klucz: string, v: string) =>
    ustaw((d) => {
      const uchwaly = { ...d.uchwaly };
      if (v.trim()) uchwaly[klucz] = v;
      else delete uchwaly[klucz];
      return { ...d, uchwaly };
    });

  /* ----------------------------------- Community ----------------------------------- */

  const wybierzWspolnote = (nazwa: string) => {
    const a = adresy.find((x) => x.nazwa === nazwa);
    setAdresNazwa(nazwa);
    zmienZKontrola(
      (d) => ({
        ...d,
        wierzyciel: wierzycielZAdresu(a),
        dluznik: d.dluznik.adres.trim() ? d.dluznik : { ...d.dluznik, adres: adresLokalu(a?.identyfikacja?.siedziba, d.dluznik.lokal) },
      }),
      nazwa,
    );
  };
  const zAdresow = wierzycielZAdresu(adres);
  const brakWAdresach = (pole: keyof PozewWierzyciel) => (adres && !zAdresow[pole] ? t.pozMissingInAdresy : undefined);

  /* --------------------------------- What blocks --------------------------------- */

  const blokujace = wynik?.problemy.filter((p) => p.blokuje) ?? [];
  const ostrzezenia = wynik?.problemy.filter((p) => !p.blokuje) ?? [];
  const docxBlocked =
    !rekord || dirty
      ? t.pozDocxSaveFirst
      : !tabela
        ? t.pozDocxNoRates
        : wynikNieaktualny
          ? t.pozDocxStale
          : !zapisanyWynik || !zapisanyWynik.wynik.gotowy
            ? `${t.pozDocxBlocked} ${blokujace.map((p) => problemText(t, p, nazwaPozycji)).join(' ')}`
            : null;
  const podgladBlocked = !wynik ? t.pozDocxNoRates : null;

  const model = useMemo(
    () =>
      podglad && wynik
        ? kartaPozwu({ adresNazwa, dane, wynik, stawkiZrodlo: zrodloStawek(stawki, new Date().toISOString()), teraz: new Date().toISOString() })
        : null,
    [podglad, wynik, adresNazwa, dane, stawki],
  );

  // The assistant reads the open entry when asked (its `biezacy_ekran` tool) — built only then, never on render.
  useAsystentEkran(() => {
    if (loading) return null;
    return {
      tytul: `Pozew sądowy — ${dane.dluznik.imieNazwisko.trim() || 'nowy wpis'}`,
      dane: opisPozwu({
        nowy: !rekord,
        wspolnota: adresNazwa,
        lokal: dane.dluznik.lokal,
        dluznik: dane.dluznik.imieNazwisko.trim(),
        status: STATUS_WIDOK[dane.status].label(t),
        tryb: dane.tryb ? TRYB_ETYKIETA[dane.tryb] : '',
        wezwanieData: poprawnaData(dane.wezwanieData) ? dataLabel(dane.wezwanieData) : '',
        plikow: dane.pliki.length,
        dzienPlatnosci: dane.dzienPlatnosci,
        odsetkiNaDzien: poprawnaData(dane.odsetkiNaDzien) ? dataLabel(dane.odsetkiNaDzien) : '',
        niezapisane: dirty,
        nieaktualne: wynikNieaktualny,
        wynik: wynik
          ? {
              naleznoscGlowna: formatGr(wynik.naleznoscGlowna),
              odsetki: formatGr(wynik.odsetki),
              razem: formatGr(wynik.razem),
              odKiedy: wynik.odKiedy ? miesiacLabel(wynik.odKiedy) : null,
              odMiesiaca: wynik.odMiesiaca ? miesiacLabel(wynik.odMiesiaca) : null,
              pominieto: wynik.pominieto ? formatGr(wynik.pominieto) : null,
              doKiedy: wynik.doKiedy ? miesiacLabel(wynik.doKiedy) : null,
              nadplata: wynik.nadplata > 0 ? formatGr(wynik.nadplata) : null,
              gotowy: wynik.gotowy,
              blokujace: blokujace.map((p) => problemText(t, p, nazwaPozycji)),
              ostrzezenia: ostrzezenia.map((p) => problemText(t, p, nazwaPozycji)),
            }
          : null,
      }),
    };
  });

  if (loading) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  const nazwaDluznika = dane.dluznik.imieNazwisko.trim();
  const note = !canSave ? (
    <RequiredNote label={t.pozNeeds} />
  ) : dirty ? (
    <span className="action-note action-note--warning">
      <Icon name="alert-triangle" size={13} /> {t.podUnsaved}
    </span>
  ) : wynikNieaktualny ? (
    <span className="action-note action-note--warning">
      <Icon name="refresh" size={13} /> {t.pozResultChanged}
    </span>
  ) : (
    <span className="action-note">
      <Icon name="check" size={13} /> {t.podAllSaved}
    </span>
  );

  const zapisany = !!rekord;

  return (
    <>
      <div className="zeb-screen-head">
        <div className="zeb-screen-head__row">
          <ScreenTitle
            backLabel={t.pozBack}
            crumb={t.pozTitle}
            onBack={() => void back()}
            title={nazwaDluznika || (rekord ? t.pozNoName : t.pozNew)}
            meta={
              <>
                {adresNazwa && (
                  <span>
                    <Icon name="building" size={13} /> {adresNazwa}
                  </span>
                )}
                {dane.dluznik.lokal.trim() && (
                  <span>
                    <Icon name="home" size={13} /> {t.pozMetaFlat.replace('{lokal}', dane.dluznik.lokal.trim())}
                  </span>
                )}
                {dane.postepowanie.sadSygnatura.trim() && (
                  <span>
                    <Icon name="scale" size={13} /> {dane.postepowanie.sadSygnatura.trim()}
                  </span>
                )}
                <span className={`status-badge ${STATUS_WIDOK[dane.status].badge}`}>{STATUS_WIDOK[dane.status].label(t)}</span>
                {wynik && dane.status === 'przygotowanie' && (
                  <span className={`status-badge ${wynik.gotowy ? 'status-success' : 'status-pending'}`}>
                    {wynik.gotowy ? t.pozStatusReady : t.pozStatusIncomplete}
                  </span>
                )}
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
                <Icon name="trash" size={13} /> {t.delete}
              </button>
              <span className="toolbar-divider" aria-hidden="true" />
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => void duplicate()}
                disabled={busy !== null}
              >
                <Icon name={busy === 'dup' ? 'loader' : 'copy'} size={13} /> {t.pozDuplicate}
              </button>
              <Powod tresc={podgladBlocked}>
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => setPodglad(true)}
                  disabled={!!podgladBlocked || busy !== null}
                >
                  <Icon name="eye" size={13} /> {t.pozPreview}
                </button>
              </Powod>
              <Powod tresc={docxBlocked}>
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => void pobierz('pdf')}
                  disabled={!!docxBlocked || busy !== null}
                >
                  <Icon name={busy === 'pdf' ? 'loader' : 'download'} size={13} /> {t.pozDownloadPdf}
                </button>
              </Powod>
              <Powod tresc={docxBlocked}>
                <button
                  type="button"
                  className="button button-small button-primary"
                  onClick={() => void pobierz('docx')}
                  disabled={!!docxBlocked || busy !== null}
                >
                  <Icon name={busy === 'docx' ? 'loader' : 'download'} size={13} /> {t.pozDownloadDocx}
                </button>
              </Powod>
            </div>
          )}
        </div>
      </div>

      <div className="content-body">
        <div className="page-form poz-page">
          <StawkiCallout t={t} locale={locale} stawki={stawki} onRetry={onStawkiRetry} onUzyj={onUzyjZapisanych} />

          {wycofane && (
            <div className="callout callout--warning">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">
                <strong>{t.pozWithdrawnTitle}</strong>
                <ul className="poz-list">
                  {wycofane.ksiegowania && <li>{t.pozWithdrawnKs}</li>}
                  {wycofane.przypisania.length > 0 && (
                    <li>{t.pozWithdrawnTargets.replace('{miesiace}', wycofane.przypisania.map(miesiacLabel).join(', '))}</li>
                  )}
                  {wycofane.roznice.length > 0 && (
                    <li>{t.pozWithdrawnGaps.replace('{miesiace}', wycofane.roznice.map(miesiacLabel).join(', '))}</li>
                  )}
                  {wycofane.wplaty.length > 0 && (
                    <li>{t.pozWithdrawnWplaty.replace('{miesiace}', wycofane.wplaty.map(miesiacLabel).join(', '))}</li>
                  )}
                </ul>
              </div>
              <button type="button" className="button button-small button-ghost" onClick={() => setWycofane(null)}>
                {t.close}
              </button>
            </div>
          )}

          {/* ---- The community (creditor) ---- */}
          <FormSection
            icon="building"
            title={t.pozSecCreditor}
            description={t.pozSecCreditorDesc}
            collapsible
            defaultCollapsed={zapisany && !!adresNazwa}
            collapsedSummary={[dane.wierzyciel.nazwa || adresNazwa, dane.wierzyciel.nip && `NIP ${dane.wierzyciel.nip}`].filter(Boolean).join(' · ')}
            aside={
              adres ? (
                <button
                  type="button"
                  className="button button-small button-ghost"
                  onClick={() => zmienZKontrola((d) => ({ ...d, wierzyciel: zAdresow }))}
                >
                  <Icon name="refresh" size={13} /> {t.pozFromAdresy}
                </button>
              ) : undefined
            }
          >
            <FormField label={t.pozCommunity} required hint={t.pozCommunityHint}>
              <SearchableSelect
                value={adresNazwa}
                options={adresy.map((a) => ({
                  value: a.nazwa,
                  label: a.nazwa,
                  hint: a.identyfikacja?.nazwaPelna || undefined,
                  keywords: [a.identyfikacja?.nip, ...(a.alternativeNames ?? [])].filter(Boolean).join(' '),
                }))}
                onChange={wybierzWspolnote}
                placeholder={t.pozCommunityPick}
                searchPlaceholder={t.pozCommunitySearch}
                ariaLabel={t.pozCommunity}
              />
            </FormField>
            {adresNazwa && !adres && (
              <div className="callout callout--warning">
                <Icon name="alert-triangle" size={16} />
                <div className="callout__body">{t.pozCommunityGone}</div>
              </div>
            )}
            <FormField label={t.pozCreditorName} htmlFor="poz-wz-nazwa" hint={brakWAdresach('nazwa')}>
              <input
                id="poz-wz-nazwa"
                type="text"
                value={dane.wierzyciel.nazwa}
                onChange={(e) => ustaw((d) => ({ ...d, wierzyciel: { ...d.wierzyciel, nazwa: e.target.value } }))}
              />
            </FormField>
            <FormField label={t.pozCreditorAddress} htmlFor="poz-wz-adres" hint={brakWAdresach('adres')}>
              <input
                id="poz-wz-adres"
                type="text"
                value={dane.wierzyciel.adres}
                onChange={(e) => ustaw((d) => ({ ...d, wierzyciel: { ...d.wierzyciel, adres: e.target.value } }))}
              />
            </FormField>
            <FormRow>
              <FormField label="NIP" htmlFor="poz-wz-nip" hint={brakWAdresach('nip')}>
                <input
                  id="poz-wz-nip"
                  type="text"
                  className="input-mono"
                  inputMode="numeric"
                  value={dane.wierzyciel.nip}
                  onChange={(e) => ustaw((d) => ({ ...d, wierzyciel: { ...d.wierzyciel, nip: cyfry(e.target.value) } }))}
                />
              </FormField>
              <FormField label="REGON" htmlFor="poz-wz-regon" hint={brakWAdresach('regon')}>
                <input
                  id="poz-wz-regon"
                  type="text"
                  className="input-mono"
                  inputMode="numeric"
                  value={dane.wierzyciel.regon}
                  onChange={(e) => ustaw((d) => ({ ...d, wierzyciel: { ...d.wierzyciel, regon: cyfry(e.target.value) } }))}
                />
              </FormField>
            </FormRow>
          </FormSection>

          {/* ---- The debtor ---- */}
          <FormSection
            icon="users"
            title={t.pozSecDebtor}
            description={t.pozSecDebtorDesc}
            collapsible
            defaultCollapsed={zapisany && !!nazwaDluznika}
            collapsedSummary={[
              nazwaDluznika,
              dane.dluznik.lokal.trim() && t.pozMetaFlat.replace('{lokal}', dane.dluznik.lokal.trim()),
              dane.tryb && trybLabel(t, dane.tryb),
            ]
              .filter(Boolean)
              .join(' · ')}
          >
            <FormRow>
              <FormField label={t.pozDebtorName} htmlFor="poz-dl-nazwa" required>
                <input
                  id="poz-dl-nazwa"
                  type="text"
                  value={dane.dluznik.imieNazwisko}
                  onChange={(e) => ustaw((d) => ({ ...d, dluznik: { ...d.dluznik, imieNazwisko: e.target.value } }))}
                />
              </FormField>
              <FormField
                label="PESEL"
                htmlFor="poz-dl-pesel-0"
                error={peselBlad}
                hint={t.pozPeselHint}
                action={
                  <button type="button" className="button button-small button-ghost" onClick={() => ustawPesele((l) => [...l, ''])}>
                    <Icon name="plus" size={13} /> {t.pozPeselDodaj}
                  </button>
                }
              >
                <div className="poz-pesele">
                  {dane.dluznik.pesele.map((pesel, i) => (
                    <div key={i} className="poz-pesele__row">
                      <input
                        id={`poz-dl-pesel-${i}`}
                        type="text"
                        className="input-mono"
                        inputMode="numeric"
                        maxLength={11}
                        value={pesel}
                        aria-label={i > 0 ? `PESEL ${i + 1}` : undefined}
                        aria-invalid={peselZly(pesel) ? true : undefined}
                        onChange={(e) => {
                          const v = cyfry(e.target.value);
                          ustawPesele((l) => l.map((x, j) => (j === i ? v : x)));
                        }}
                      />
                      {dane.dluznik.pesele.length > 1 && (
                        <button
                          type="button"
                          className="button button-small button-ghost button-icon icon-danger"
                          onClick={() => ustawPesele((l) => l.filter((_, j) => j !== i))}
                          aria-label={`${t.pozPeselUsun}: ${pesel || `PESEL ${i + 1}`}`}
                          data-tip={t.pozPeselUsun}
                        >
                          <Icon name="x" size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </FormField>
            </FormRow>
            <FormRow>
              <FormField label={t.pozFlat} htmlFor="poz-dl-lokal" required hint={t.pozFlatHint}>
                <input
                  id="poz-dl-lokal"
                  type="text"
                  className="input-mono"
                  value={dane.dluznik.lokal}
                  onChange={(e) => {
                    const lokal = e.target.value;
                    zmienZKontrola((d) => ({ ...d, dluznik: { ...d.dluznik, lokal } }));
                  }}
                />
              </FormField>
              <FormField label={t.pozTryb} htmlFor="poz-dl-tryb">
                <Select
                  value={dane.tryb}
                  options={[
                    { value: '', label: t.pozTrybNone },
                    ...POZEW_TRYBY.map((tr) => ({ value: tr, label: trybLabel(t, tr) })),
                  ]}
                  onChange={(v) => ustaw((d) => ({ ...d, tryb: v as PozewTryb }))}
                  ariaLabel={t.pozTryb}
                />
              </FormField>
            </FormRow>
            <FormField
              label={t.pozDebtorAddress}
              htmlFor="poz-dl-adres"
              hint={t.pozDebtorAddressHint}
              action={
                adres?.identyfikacja?.siedziba ? (
                  <button
                    type="button"
                    className="button button-small button-ghost"
                    onClick={() =>
                      ustaw((d) => ({ ...d, dluznik: { ...d.dluznik, adres: adresLokalu(adres.identyfikacja?.siedziba, d.dluznik.lokal) } }))
                    }
                  >
                    <Icon name="map-pin" size={13} /> {t.pozDebtorAddressFill}
                  </button>
                ) : undefined
              }
            >
              <input
                id="poz-dl-adres"
                type="text"
                value={dane.dluznik.adres}
                onChange={(e) => ustaw((d) => ({ ...d, dluznik: { ...d.dluznik, adres: e.target.value } }))}
              />
            </FormField>
            <FormField label={t.pozDemandDate} htmlFor="poz-wezwanie" hint={t.pozDemandDateHint}>
              <input
                id="poz-wezwanie"
                type="date"
                value={dane.wezwanieData}
                onChange={(e) => ustaw((d) => ({ ...d, wezwanieData: e.target.value }))}
              />
            </FormField>
          </FormSection>

          {/* ---- The flat's account (XLS) ---- */}
          <FormSection
            icon="table"
            title={t.pozSecFiles}
            description={t.pozSecFilesDesc}
            collapsible
            defaultCollapsed={zapisany && dane.pliki.length > 0}
            collapsedSummary={
              dane.pliki.length > 0 ? t.pozFilesSummary.replace('{lata}', lata.join(', ')) : t.pozFilesNone
            }
            badge={dane.pliki.length > 0 ? <span className="status-badge status-neutral">{dane.pliki.length}</span> : undefined}
          >
            <div
              className={`drop-zone drop-zone--compact${dragOver ? ' drag-over' : ''}`}
              onDrop={onDrop}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onClick={() => busy === null && void dodajXls()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (busy === null) void dodajXls();
                }
              }}
            >
              <span className="drop-zone-icon">
                <Icon name={busy === 'xls' ? 'loader' : 'upload'} size={20} />
              </span>
              <span className="drop-zone-text">{t.pozFilesDrop}</span>
            </div>
            {bezRoku.map((b, i) => (
              <div key={`${b.plik.nazwa}-${i}`} className="callout callout--warning poz-year-ask">
                <Icon name="calendar" size={16} />
                <div className="callout__body">
                  {b.zNazwy !== undefined
                    ? t.pozFilesSameYear.replace('{rok}', String(b.zNazwy)).replace('{file}', b.plik.nazwa)
                    : t.pozFilesNoYear.replace('{file}', b.plik.nazwa)}
                </div>
                <input
                  type="number"
                  className="poz-year-ask__input"
                  min={2000}
                  max={2100}
                  value={b.rok}
                  aria-label={t.pozFilesYear}
                  placeholder={t.pozFilesYear}
                  onChange={(e) => setBezRoku((prev) => prev.map((x, j) => (j === i ? { ...x, rok: e.target.value } : x)))}
                />
                <button
                  type="button"
                  className="button button-small button-primary"
                  disabled={!/^\d{4}$/.test(b.rok)}
                  onClick={() => void dodajZRokiem(i)}
                >
                  {t.add}
                </button>
                <button
                  type="button"
                  className="button button-small button-ghost"
                  onClick={() => setBezRoku((prev) => prev.filter((_, j) => j !== i))}
                >
                  {t.pozFilesSkip}
                </button>
              </div>
            ))}
            {dane.pliki.length > 0 && (
              <TableScroll className="form-table-frame">
                <table className="form-table">
                  <thead>
                    <tr>
                      <th>{t.pozColYear}</th>
                      <th>{t.pozColFile}</th>
                      <th>{t.pozColTotals}</th>
                      <th>{t.pozColLoaded}</th>
                      <th className="data-table__actions" aria-label={t.actions} />
                    </tr>
                  </thead>
                  <tbody>
                    {dane.pliki.map((p) => {
                      const zle = wynik?.problemy.filter((x) => x.kod === 'podsumowanie' && x.rok === p.rok) ?? [];
                      return (
                        <tr key={p.rok}>
                          <td>
                            <strong>{p.rok}</strong>
                          </td>
                          <td className="poz-file-name">{p.nazwa}</td>
                          <td>
                            {!p.podsumowanie ? (
                              <span className="status-badge status-neutral">{t.pozTotalsNone}</span>
                            ) : zle.length > 0 ? (
                              <span
                                className="status-badge status-error"
                                data-tip={zle.map((x) => problemText(t, x, nazwaPozycji)).join('\n')}
                              >
                                {t.pozTotalsBad}
                              </span>
                            ) : wynik ? (
                              <span className="status-badge status-success">{t.pozTotalsOk}</span>
                            ) : (
                              <span className="cell-empty">—</span>
                            )}
                          </td>
                          <td className="form-table__sub">
                            {p.wczytano ? formatStamp(p.wczytano, locale) : '—'}
                            {p.wczytal && ` · ${p.wczytal}`}
                          </td>
                          <td className="data-table__actions">
                            <button
                              type="button"
                              className="button button-ghost button-icon icon-danger"
                              onClick={() => void usunPlik(p)}
                              data-tip={t.remove}
                              aria-label={`${t.remove}: ${p.rok}`}
                            >
                              <Icon name="trash" size={15} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </FormSection>

          {/* ---- How it is computed ---- */}
          <FormSection
            icon="settings"
            title={t.pozSecSettings}
            description={t.pozSecSettingsDesc}
            collapsible
            defaultCollapsed={zapisany}
            collapsedSummary={t.pozSettingsSummary
              .replace('{dzien}', String(dane.dzienPlatnosci))
              .replace('{data}', poprawnaData(dane.odsetkiNaDzien) ? dataLabel(dane.odsetkiNaDzien) : '—')
              .concat(dane.odMiesiaca ? t.pozSettingsSummaryOd.replace('{miesiac}', miesiacLabel(dane.odMiesiaca)) : '')}
          >
            <FormRow>
              <FormField label={t.pozPaymentDay} htmlFor="poz-dzien" hint={t.pozPaymentDayHint}>
                <input
                  id="poz-dzien"
                  type="number"
                  min={1}
                  max={31}
                  value={dane.dzienPlatnosci}
                  onChange={(e) => {
                    const n = Math.trunc(Number(e.target.value));
                    ustaw((d) => ({ ...d, dzienPlatnosci: n >= 1 && n <= 31 ? n : DZIEN_PLATNOSCI_DOMYSLNY }));
                  }}
                />
              </FormField>
              <FormField label={t.pozInterestTo} htmlFor="poz-na-dzien" hint={t.pozInterestToHint}>
                <input
                  id="poz-na-dzien"
                  type="date"
                  value={dane.odsetkiNaDzien}
                  onChange={(e) => poprawnaData(e.target.value) && ustaw((d) => ({ ...d, odsetkiNaDzien: e.target.value }))}
                />
              </FormField>
              <FormField label={t.pozFromMonth} hint={t.pozFromMonthHint}>
                <Select
                  value={dane.odMiesiaca}
                  options={[
                    { value: '', label: t.pozFromMonthAuto },
                    ...miesiaceOd.map((m) => ({ value: m, label: miesiacLabel(m) })),
                  ]}
                  onChange={(v) => ustaw((d) => ({ ...d, odMiesiaca: v as MiesiacKey | '' }))}
                  ariaLabel={t.pozFromMonth}
                />
              </FormField>
            </FormRow>
            {wynik?.odMiesiaca && !!wynik.pominieto && (
              <p className="form-table__sub">
                {t.pozFromMonthSkipped.replace('{kwota}', kwota(wynik.pominieto)).replace('{miesiac}', miesiacLabel(wynik.odMiesiaca))}
              </p>
            )}
            {media.length > 0 && (
              <>
                <h4 className="poz-sub">{t.pozMediaDue}</h4>
                <p className="form-table__sub">{t.pozMediaDueHint}</p>
                <div className="poz-media">
                  {media.map((m) => {
                    const k = kluczRoku(m.rok, m.mies);
                    const domyslny = domyslnyTerminMediow(m.rok, m.mies, dane.dzienPlatnosci);
                    return (
                      <FormField
                        key={k}
                        label={t.pozMediaRow.replace('{miesiac}', miesiacLabel(miesiacKey(m.rok, m.mies))).replace('{kwota}', kwota(m.kwota))}
                        htmlFor={`poz-media-${k}`}
                      >
                        <input
                          id={`poz-media-${k}`}
                          type="date"
                          value={dane.terminyMediow[k] ?? domyslny}
                          onChange={(e) => ustawTermin(k, e.target.value, domyslny)}
                        />
                      </FormField>
                    );
                  })}
                </div>
              </>
            )}
          </FormSection>

          {/* ---- Gaps the columns do not explain ---- */}
          {luki.length > 0 && (
            <FormSection
              icon="alert-circle"
              title={t.pozSecGaps}
              description={t.pozSecGapsDesc}
              collapsible
              defaultCollapsed={zapisany && nierozstrzygniete === 0}
              collapsedSummary={
                nierozstrzygniete > 0
                  ? t.pozGapsOpen.replace('{n}', String(nierozstrzygniete))
                  : t.pozGapsDone.replace('{n}', String(luki.length))
              }
              badge={
                nierozstrzygniete > 0 ? (
                  <span className="status-badge status-pending">{t.pozGapsOpen.replace('{n}', String(nierozstrzygniete))}</span>
                ) : (
                  <span className="status-badge status-success">{t.pozGapsAllDone}</span>
                )
              }
            >
              <TableScroll className="form-table-frame">
                <table className="form-table form-table--edit">
                  <thead>
                    <tr>
                      <th>{t.pozColMiesiac}</th>
                      <th className="form-table__num">{t.pozColGap}</th>
                      <th>{t.pozColGapKind}</th>
                      <th>{t.pozColGapName}</th>
                      <th>{t.pozColGapDue}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {luki.map((l) => {
                      const d = dane.roznice[l.klucz];
                      const aktualna = d && d.kwota === l.kwota ? d : null;
                      const { rok, mies } = { rok: Number(l.klucz.split('-')[0]), mies: Number(l.klucz.split('-')[1]) };
                      return (
                        <tr key={l.klucz}>
                          <td>{mies === 0 ? t.pozGapOpening.replace('{rok}', String(rok)) : miesiacLabel(l.miesiac)}</td>
                          <td className="form-table__num">{kwota(l.kwota)}</td>
                          <td>
                            <Select
                              size="sm"
                              overlay
                              value={aktualna?.rodzaj ?? ''}
                              options={[
                                { value: '', label: t.pozGapPick },
                                { value: 'odsetki', label: t.pozGapInterest },
                                { value: 'naleznosc', label: t.pozGapCharge },
                              ]}
                              onChange={(v) => ustawRoznice(l.klucz, l.kwota, v as PozewRoznicaRodzaj | '')}
                              ariaLabel={t.pozColGapKind}
                            />
                          </td>
                          <td>
                            {aktualna?.rodzaj === 'naleznosc' ? (
                              <input
                                type="text"
                                value={aktualna.nazwa}
                                placeholder={t.pozGapNamePlaceholder}
                                aria-label={t.pozColGapName}
                                onChange={(e) => ustawRozniceTekst(l.klucz, 'nazwa', e.target.value)}
                              />
                            ) : (
                              <span className="cell-empty">—</span>
                            )}
                          </td>
                          <td>
                            {aktualna?.rodzaj === 'naleznosc' ? (
                              <input
                                type="date"
                                value={aktualna.termin}
                                aria-label={t.pozColGapDue}
                                onChange={(e) => ustawRozniceTekst(l.klucz, 'termin', e.target.value)}
                              />
                            ) : (
                              <span className="cell-empty">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableScroll>
            </FormSection>
          )}

          {/* ---- Payments, month by month ---- */}
          <FormSection
            icon="wallet"
            title={t.pozSecPayments}
            description={t.pozSecPaymentsDesc}
            aside={
              <div className="form-section__actions">
                <Powod tresc={ksBlocked}>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => void sprawdzKsiegowania()}
                    disabled={!!ksBlocked || busy !== null}
                  >
                    <Icon name={busy === 'ks' ? 'loader' : 'book'} size={13} /> {ks ? t.pozKsRecheck : t.pozKsCheck}
                  </button>
                </Powod>
              </div>
            }
          >
            {!ks ? (
              <div className="callout callout--muted">
                <Icon name="info" size={16} />
                <div className="callout__body">{t.pozKsNone}</div>
              </div>
            ) : (
              <>
                <p className="form-table__sub">
                  {t.pozKsChecked
                    .replace('{when}', formatStamp(ks.sprawdzono, locale))
                    .replace('{who}', ks.sprawdzil || '—')
                    .replace('{n}', String(ks.przelewy.length))
                    .replace('{lata}', ks.lata.join(', '))}
                </p>
                {ksBrakLat.length > 0 && (
                  <div className="callout callout--warning">
                    <Icon name="alert-triangle" size={16} />
                    <div className="callout__body">{t.pozKsMissingYears.replace('{lata}', ksBrakLat.join(', '))}</div>
                  </div>
                )}
                {ks.nieczytelne.length > 0 && (
                  <div className="callout callout--warning">
                    <Icon name="alert-triangle" size={16} />
                    <div className="callout__body">
                      {t.pozKsUnreadable.replace('{miesiace}', ks.nieczytelne.map(miesiacLabel).join(', '))}
                    </div>
                  </div>
                )}
              </>
            )}
            <div
              className={`drop-zone drop-zone--compact${dragOverHist ? ' drag-over' : ''}`}
              onDrop={onDropHistorie}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverHist(true);
              }}
              onDragLeave={() => setDragOverHist(false)}
              onClick={() => busy === null && void dodajHistorie()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (busy === null) void dodajHistorie();
                }
              }}
              data-tip={t.pozHistAddTip}
            >
              <span className="drop-zone-icon">
                <Icon name={busy === 'historia' ? 'loader' : 'paperclip'} size={20} />
              </span>
              <span className="drop-zone-text">{t.pozHistDrop}</span>
            </div>
            {dane.historie.length > 0 && (
              <TableScroll className="form-table-frame">
                <table className="form-table">
                  <thead>
                    <tr>
                      <th>{t.pozHistTitle}</th>
                      <th>{t.pozHistColTransfers}</th>
                      <th>{t.pozHistColUse}</th>
                      <th>{t.pozColLoaded}</th>
                      <th className="data-table__actions" aria-label={t.actions} />
                    </tr>
                  </thead>
                  <tbody>
                    {dane.historie.map((h) => (
                      <tr key={h.plik}>
                        <td className="poz-file-name">{h.plik}</td>
                        <td>
                          {t.pozHistRow.replace('{n}', String(h.przelewy.length))}
                          {h.pominiete > 0 && (
                            <>
                              {' '}
                              <span className="status-badge status-pending" data-tip={t.pozHistSkippedTip}>
                                {t.pozHistSkipped.replace('{n}', String(h.pominiete))}
                              </span>
                            </>
                          )}
                        </td>
                        <td>
                          <UzycieHistorii t={t} uzycie={wynik ? uzycieHistorii(wynik, h) : null} />
                        </td>
                        <td className="form-table__sub">
                          {h.wczytano ? formatStamp(h.wczytano, locale) : '—'}
                          {h.wczytal && ` · ${h.wczytal}`}
                        </td>
                        <td className="data-table__actions">
                          <button
                            type="button"
                            className="button button-ghost button-icon icon-danger"
                            onClick={() => void usunHistorie(h)}
                            disabled={busy !== null}
                            data-tip={t.remove}
                            aria-label={`${t.remove}: ${h.plik}`}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
            {wynik && wynik.miesiace.length > 0 ? (
              <WplatyMiesiac
                t={t}
                wynik={wynik}
                przypisania={dane.przypisania}
                nazwaPozycji={nazwaPozycji}
                onPrzypisz={przypisz}
                onDopisz={dopisz}
                disabled={busy !== null}
                sprawdzono={!!ks}
              />
            ) : (
              <div className="form-empty">
                <Icon name="table" size={16} />
                {!wynik ? t.pozWaitingRates : t.pozFilesNone}
              </div>
            )}
          </FormSection>

          {/* ---- The result ---- */}
          <FormSection
            icon="coins"
            title={t.pozSecResult}
            description={t.pozSecResultDesc}
            badge={
              wynik ? (
                <span className={`status-badge ${wynik.gotowy ? 'status-success' : 'status-pending'}`}>
                  {wynik.gotowy ? t.pozStatusReady : t.pozStatusIncomplete}
                </span>
              ) : undefined
            }
            aside={
              <Powod tresc={podgladBlocked}>
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => setPodglad(true)}
                  disabled={!!podgladBlocked}
                >
                  <Icon name="eye" size={13} /> {t.pozPreview}
                </button>
              </Powod>
            }
          >
            {!wynik ? (
              <div className="form-empty">
                <Icon name="coins" size={16} />
                {t.pozWaitingRates}
              </div>
            ) : (
              <Rozliczenie
                t={t}
                locale={locale}
                wynik={wynik}
                stawki={stawki}
                uchwaly={dane.uchwaly}
                onUchwala={ustawUchwale}
                blokujace={blokujace.map((p) => problemText(t, p, nazwaPozycji))}
                ostrzezenia={ostrzezenia.map((p) => problemText(t, p, nazwaPozycji))}
              />
            )}
          </FormSection>

          {/* ---- The case ---- */}
          <FormSection
            icon="scale"
            title={t.pozSecCase}
            description={t.pozSecCaseDesc}
            collapsible
            defaultCollapsed={zapisany}
            collapsedSummary={
              [dane.postepowanie.sadSygnatura.trim(), dane.postepowanie.dataPozwu && dataLabel(dane.postepowanie.dataPozwu)]
                .filter(Boolean)
                .join(' · ') || t.pozCaseEmpty
            }
          >
            <FormRow>
              <FormField label={t.pozCaseSignature} htmlFor="poz-sygn">
                <input
                  id="poz-sygn"
                  type="text"
                  value={dane.postepowanie.sadSygnatura}
                  placeholder={t.pozCaseSignaturePlaceholder}
                  onChange={(e) => ustaw((d) => ({ ...d, postepowanie: { ...d.postepowanie, sadSygnatura: e.target.value } }))}
                />
              </FormField>
              <FormField label={t.pozCaseFiled} htmlFor="poz-data-pozwu">
                <input
                  id="poz-data-pozwu"
                  type="date"
                  value={dane.postepowanie.dataPozwu}
                  onChange={(e) => ustaw((d) => ({ ...d, postepowanie: { ...d.postepowanie, dataPozwu: e.target.value } }))}
                />
              </FormField>
            </FormRow>
            <FormRow>
              {(
                [
                  ['wystawienieNoty', t.pozCaseNote],
                  ['nakazZaplaty', t.pozCaseOrder],
                  ['wowe', t.pozCaseWowe],
                ] as const
              ).map(([pole, label]) => (
                <FormField key={pole} label={label} htmlFor={`poz-${pole}`} hint={t.pozCaseDateOrText}>
                  <input
                    id={`poz-${pole}`}
                    type="text"
                    value={dane.postepowanie[pole]}
                    onChange={(e) => ustaw((d) => ({ ...d, postepowanie: { ...d.postepowanie, [pole]: e.target.value } }))}
                  />
                </FormField>
              ))}
            </FormRow>
            <FormField label={t.pozCaseNotes} htmlFor="poz-notatki">
              <textarea
                id="poz-notatki"
                rows={3}
                value={dane.postepowanie.notatki}
                onChange={(e) => ustaw((d) => ({ ...d, postepowanie: { ...d.postepowanie, notatki: e.target.value } }))}
              />
            </FormField>
            {dane.pobrania.length > 0 && (
              <div className="poz-downloads">
                <h4 className="poz-sub">{t.pozDownloads}</h4>
                <ul className="poz-list">
                  {[...dane.pobrania]
                    .sort((a, b) => b.at.localeCompare(a.at))
                    .map((p) => (
                      <li key={`${p.at}-${p.plik}`}>
                        {t.pozDownloadRow
                          .replace('{when}', formatStamp(p.at, locale))
                          .replace('{who}', p.by || '—')
                          .replace('{file}', p.plik)}
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </FormSection>

          {/* ---- The case's status: its own section, as a meeting document's status in Zebrania ---- */}
          <FormSection
            icon="flag"
            title={t.pozCaseStatus}
            description={
              !rekord
                ? t.pozCaseStatusNew
                : ostatniaZmiana
                  ? t.pozCaseStatusChanged
                      .replace('{when}', formatStamp(ostatniaZmiana.at, locale))
                      .replace('{who}', ostatniaZmiana.by || '—')
                  : t.pozCaseStatusHint
            }
          >
            <div className="zeb-status-cards poz-status-cards" role="radiogroup" aria-label={t.pozCaseStatus}>
              {POZEW_STATUSY.map((s) => {
                const active = dane.status === s;
                const w = STATUS_WIDOK[s];
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`zeb-status-card poz-status-card--${s}${active ? ' is-active' : ''}`}
                    disabled={busy !== null}
                    onClick={() => void zmienStatus(s)}
                  >
                    <span className="zeb-status-card__icon">
                      <Icon name={w.icon} size={18} />
                    </span>
                    <span className="zeb-status-card__text">
                      <strong>{w.label(t)}</strong>
                      <span>{w.opis(t)}</span>
                    </span>
                    <span className="zeb-status-card__check" aria-hidden="true">
                      {active && <Icon name="check" size={14} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </FormSection>

          <ModalFooter
            className="page-action-bar"
            note={note}
            onSubmit={() => void save()}
            submitLabel={rekord ? t.save : t.pozCreate}
            submitIcon={rekord ? 'save' : 'plus'}
            submitDisabled={!canSave || (!!rekord && !dirty && !wynikNieaktualny)}
            submitTitle={!canSave ? t.pozNeeds : undefined}
            busy={busy === 'save'}
          />
        </div>
      </div>

      {busy === 'historia' && historiaPostep && <HistoriaPostepModal t={t} postep={historiaPostep} />}

      {podglad && model && (
        <KartaPodgladModal
          t={t}
          model={model}
          onDocx={rekord ? () => void pobierz('docx') : undefined}
          onPdf={rekord ? () => void pobierz('pdf') : undefined}
          zablokowane={docxBlocked ?? (wynik && !wynik.gotowy ? t.pozDraft : null)}
          onClose={() => setPodglad(false)}
        />
      )}
    </>
  );
};

/**
 * What became of an attached history: the months its transfers stand for, the months
 * Księgowania already explained, and the months where they did not add up to the
 * flat's payments (left out — most likely a whole account's statement).
 */
const UzycieHistorii: React.FC<{ t: T; uzycie: PozewHistoriaUzycie | null }> = ({ t, uzycie }) => {
  if (!uzycie) return <span className="cell-empty">—</span>;
  const lista = (m: string[]) => m.map(miesiacLabel).join(', ');
  const { uzyte, zKsiegowan, niepasujace } = uzycie;
  if (uzyte.length + zKsiegowan.length + niepasujace.length === 0) {
    return (
      <span className="status-badge status-neutral" data-tip={t.pozHistOutsideTip}>
        {t.pozHistOutside}
      </span>
    );
  }
  return (
    <span className="poz-hist-use">
      {uzyte.length > 0 && (
        <span className="status-badge status-success" data-tip={t.pozHistUsedTip.replace('{miesiace}', lista(uzyte))}>
          {t.pozHistUsed.replace('{n}', String(uzyte.length))}
        </span>
      )}
      {niepasujace.length > 0 && (
        <span className="status-badge status-pending" data-tip={t.pozHistMismatchTip.replace('{miesiace}', lista(niepasujace))}>
          {t.pozHistMismatch.replace('{n}', String(niepasujace.length))}
        </span>
      )}
      {zKsiegowan.length > 0 && (
        <span className="status-badge status-neutral" data-tip={t.pozHistNotNeededTip.replace('{miesiace}', lista(zKsiegowan))}>
          {t.pozHistNotNeeded.replace('{n}', String(zKsiegowan.length))}
        </span>
      )}
    </span>
  );
};

/** Where the rates stand, when they need the user: NBP did not answer, or the table cannot be had. */
const StawkiCallout: React.FC<{
  t: T;
  locale: string;
  stawki: StawkiStan;
  onRetry: () => void;
  onUzyj: () => void;
}> = ({ t, locale, stawki, onRetry, onUzyj }) => {
  if (stawki.stan === 'laduje') {
    return (
      <div className="callout callout--muted">
        <Icon name="loader" size={16} className="icon-spin" />
        <div className="callout__body">{t.pozRatesLoading}</div>
      </div>
    );
  }
  if (stawki.stan === 'brakNbp') {
    const z = stawki.zapisane;
    return (
      <div className="callout callout--danger">
        <Icon name="alert-triangle" size={16} />
        <div className="callout__body">
          <strong>{t.pozRatesNbpDown}</strong> {stawki.powod}{' '}
          {z && z.stawki.length > 0
            ? t.pozRatesStoredOffer.replace('{when}', z.sprawdzono ? formatStamp(z.sprawdzono, locale) : '—')
            : t.pozRatesNoneStored}
        </div>
        <button type="button" className="button button-small button-secondary" onClick={onRetry}>
          <Icon name="refresh" size={13} /> {t.pozRatesRetry}
        </button>
        {z && z.stawki.length > 0 && (
          <button type="button" className="button button-small button-primary" onClick={onUzyj}>
            {t.pozRatesUseStored}
          </button>
        )}
      </div>
    );
  }
  if (stawki.stan === 'blad') {
    return (
      <div className="callout callout--danger">
        <Icon name="alert-triangle" size={16} />
        <div className="callout__body">
          <strong>{t.pozRatesError}</strong> {stawki.powod}
        </div>
        <button type="button" className="button button-small button-secondary" onClick={onRetry}>
          <Icon name="refresh" size={13} /> {t.pozRatesRetry}
        </button>
      </div>
    );
  }
  if (stawki.stan === 'zapisane') {
    return (
      <div className="callout callout--warning">
        <Icon name="alert-triangle" size={16} />
        <div className="callout__body">
          {t.pozRatesUsingStored.replace(
            '{when}',
            stawki.tabela.sprawdzono ? formatStamp(stawki.tabela.sprawdzono, locale) : '—',
          )}
        </div>
        <button type="button" className="button button-small button-secondary" onClick={onRetry}>
          <Icon name="refresh" size={13} /> {t.pozRatesRetry}
        </button>
      </div>
    );
  }
  return null;
};

/** The result: problems first, then the three figures, the rent table, the other charges and the rates used. */
const Rozliczenie: React.FC<{
  t: T;
  locale: string;
  wynik: NonNullable<ReturnType<typeof obliczPozew>>;
  stawki: StawkiStan;
  uchwaly: Record<string, string>;
  onUchwala: (klucz: string, v: string) => void;
  blokujace: string[];
  ostrzezenia: string[];
}> = ({ t, locale, wynik, stawki, uchwaly, onUchwala, blokujace, ostrzezenia }) => {
  const tabela = tabelaStawek(stawki);
  const zakres = (od: string, doM: string) => (od === doM ? miesiac(od) : `${miesiac(od)} – ${miesiac(doM)}`);
  return (
    <div className="poz-result">
      {blokujace.length > 0 && (
        <div className="callout callout--danger">
          <Icon name="x-circle" size={16} />
          <div className="callout__body">
            <strong>{t.pozBlockingTitle}</strong>
            <ul className="poz-list">
              {blokujace.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {ostrzezenia.length > 0 && (
        <div className="callout callout--warning">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">
            <strong>{t.pozWarningsTitle}</strong>
            <ul className="poz-list">
              {ostrzezenia.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="poz-tiles">
        <div className="poz-tile">
          <span>{t.pozPrincipal}</span>
          <strong>{kwota(wynik.naleznoscGlowna)}</strong>
        </div>
        <div className="poz-tile">
          <span>{t.pozInterestOn.replace('{data}', dataLabel(wynik.odsetkiNaDzien))}</span>
          <strong>{kwota(wynik.odsetki)}</strong>
        </div>
        <div className="poz-tile is-main">
          <span>{t.pozTotal}</span>
          <strong>{kwota(wynik.razem)}</strong>
        </div>
      </div>

      <dl className="facts">
        <dt>{t.pozSince}</dt>
        <dd>{miesiac(wynik.odKiedy)}</dd>
        <dt>{t.pozCountedTo}</dt>
        <dd>{miesiac(wynik.doKiedy)}</dd>
        {wynik.odMiesiaca && !!wynik.pominieto && (
          <>
            <dt>{t.pozSkipped.replace('{miesiac}', miesiacLabel(wynik.odMiesiaca))}</dt>
            <dd>{kwota(wynik.pominieto)}</dd>
          </>
        )}
        <dt>{t.pozClosingBalance}</dt>
        <dd>{kwota(wynik.saldoKoncowe)}</dd>
        {wynik.odsetkiZaksiegowane !== 0 && (
          <>
            <dt>{t.pozBookedInterest}</dt>
            <dd>{kwota(wynik.odsetkiZaksiegowane)}</dd>
          </>
        )}
        {wynik.nadplata > 0 && (
          <>
            <dt>{t.pozOverpayment}</dt>
            <dd>{kwota(wynik.nadplata)}</dd>
          </>
        )}
      </dl>

      {wynik.grupy.length > 0 && (
        <>
          <h4 className="poz-sub">{t.pozRentTable}</h4>
          <TableScroll className="form-table-frame">
            <table className="form-table form-table--edit">
              <thead>
                <tr>
                  <th>{t.pozColPeriod}</th>
                  <th className="form-table__num">{t.pozColMonths}</th>
                  <th className="form-table__num">{t.pozColRent}</th>
                  <th className="form-table__num">{t.pozColBase}</th>
                  <th className="form-table__num">{t.pozColInterest}</th>
                  <th>{t.pozColResolution}</th>
                </tr>
              </thead>
              <tbody>
                {wynik.grupy.map((g) => (
                  <tr key={`${g.od}-${g.do}-${g.zaleglosc}`}>
                    <td>{zakres(g.od, g.do)}</td>
                    <td className="form-table__num">{g.miesiecy}</td>
                    <td className="form-table__num">{g.czynsz === null ? t.pozOpeningBalance : kwota(g.czynsz)}</td>
                    <td className="form-table__num">
                      <strong>{kwota(g.zaleglosc)}</strong>
                    </td>
                    <td className="form-table__num">{kwota(g.odsetki)}</td>
                    <td>
                      {g.uchwalaKlucz ? (
                        <input
                          type="text"
                          value={uchwaly[g.uchwalaKlucz] ?? ''}
                          placeholder={t.pozResolutionPlaceholder}
                          aria-label={t.pozColResolution}
                          onChange={(e) => onUchwala(g.uchwalaKlucz as string, e.target.value)}
                        />
                      ) : (
                        <span className="cell-empty">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>{t.pozTotalRow}</td>
                  <td className="form-table__num">{kwota(wynik.grupy.reduce((s, g) => s + g.zaleglosc, 0))}</td>
                  <td className="form-table__num">{kwota(wynik.grupy.reduce((s, g) => s + g.odsetki, 0))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </TableScroll>
          <p className="form-table__sub">{t.pozBaseHint}</p>
        </>
      )}

      {wynik.inne.length > 0 && (
        <>
          <h4 className="poz-sub">{t.pozOtherTable}</h4>
          <TableScroll className="form-table-frame poz-narrow">
            <table className="form-table">
              <thead>
                <tr>
                  <th>{t.pozColKind}</th>
                  <th>{t.pozColForMonth}</th>
                  <th>{t.pozColDue}</th>
                  <th className="form-table__num">{t.pozColBase}</th>
                  <th className="form-table__num">{t.pozColInterest}</th>
                </tr>
              </thead>
              <tbody>
                {wynik.inne.map((p) => (
                  <tr key={p.id}>
                    <td>{p.rodzaj === 'media' ? t.pozKindMedia : p.nazwa?.trim() || t.pozKindOther}</td>
                    <td>{miesiac(p.miesiac)}</td>
                    <td>{dataLabel(p.termin)}</td>
                    <td className="form-table__num">{kwota(p.pozostalo)}</td>
                    <td className="form-table__num">{p.wymagalna ? kwota(p.odsetki) : t.pozNotDueYet}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </>
      )}

      <h4 className="poz-sub">{t.pozRatesUsed}</h4>
      {wynik.stawkiUzyte.length === 0 ? (
        <p className="form-table__sub">{t.pozRatesNoneUsed}</p>
      ) : (
        <TableScroll className="form-table-frame poz-narrow">
          <table className="form-table">
            <thead>
              <tr>
                <th>{t.pozColRateFrom}</th>
                <th className="form-table__num">{t.pozColRateRef}</th>
                <th className="form-table__num">{t.pozColRate}</th>
              </tr>
            </thead>
            <tbody>
              {wynik.stawkiUzyte.map((s) => (
                <tr key={s.obowiazujeOd}>
                  <td>{dataLabel(s.obowiazujeOd)}</td>
                  <td className="form-table__num">{s.stopaReferencyjna.toFixed(2).replace('.', ',')}%</td>
                  <td className="form-table__num">
                    <strong>{s.stawka.toFixed(2).replace('.', ',')}%</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
      {tabela && (
        <p className="form-table__sub">
          {(stawki.stan === 'nbp' ? t.pozRatesSourceNbp : t.pozRatesSourceStored).replace(
            '{when}',
            tabela.sprawdzono ? formatStamp(tabela.sprawdzono, locale) : '—',
          )}
        </p>
      )}
    </div>
  );
};
