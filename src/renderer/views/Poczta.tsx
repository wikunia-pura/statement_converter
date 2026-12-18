import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Adres, AppUser, Zadanie, ZadanieInput, ZadaniePriorytet, ZADANIE_PRIORYTETY } from '../../shared/types';
import {
  PocztaFiltr,
  PocztaLista,
  PocztaOtwarta,
  PocztaOryginalWynik,
  PocztaSkrzynkaOsobista,
  PocztaSkrzynkaOsobistaInput,
  PocztaStatus,
  PocztaWiadomosc,
  PocztaWiadomoscSzczegoly,
  POCZTA_RETENCJA_DNI,
  POCZTA_WSPOLNA,
  czyOsobista,
  pasujeDoFiltra,
  wZakresie,
} from '../../shared/poczta';
import { formatBytes } from '../../shared/zadania';
import { comparePeople, personLabel } from '../../shared/app-users';
import { Language, translations } from '../translations';
import { useNotify } from '../components/Notifications';
import Loader from '../components/Loader';
import Icon from '../components/Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import { FormField, FormRow, FormSection, RequiredNote } from '../components/FormSection';
import SearchableSelect from '../components/SearchableSelect';
import { ipcErrorMessage, isIpcError } from '../ipcError';
import { sanitizeMailHtml } from '../sanitize';

interface Props {
  language: Language;
  /** The signed-in mailbox — what "Moje" matches against. */
  userEmail: string;
}

type T = (typeof translations)['pl'];

const FILTRY: PocztaFiltr[] = ['do-przejrzenia', 'moje', 'przypisane', 'zadania', 'zamkniete', 'automatyczne'];
/** A personal mailbox has no assignment (only the owner sees it), so those two queues are not there. */
const FILTRY_OSOBISTE: PocztaFiltr[] = ['do-przejrzenia', 'zadania', 'zamkniete', 'automatyczne'];

/** One tab of the mailbox switcher. */
interface Zakladka {
  klucz: string;
  nazwa: string;
  /** Saved on THIS computer (so it is scanned here and its originals can be fetched). */
  lokalna: PocztaSkrzynkaOsobista | null;
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

function filtrLabel(t: T, f: PocztaFiltr): string {
  switch (f) {
    case 'do-przejrzenia':
      return t.pocztaFilterReview;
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
  }
}

function prioLabel(t: T, p: ZadaniePriorytet): string {
  return p === 'high' ? t.zadPrioHigh : p === 'low' ? t.zadPrioLow : t.zadPrioNormal;
}

/** The stripe colour of a row: what the person should look at first. */
function rowTone(w: PocztaWiadomosc): 'act' | 'info' | 'quiet' {
  if (w.status === 'nowa' && w.ai?.wymagaDzialania) return 'act';
  if (w.status === 'nowa' || w.status === 'przypisana') return 'info';
  return 'quiet';
}

function senderLabel(w: Pick<PocztaWiadomosc, 'odNazwa' | 'odEmail'>): string {
  return w.odNazwa || w.odEmail;
}

const Poczta: React.FC<Props> = ({ language, userEmail }) => {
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
  const [szukaj, setSzukaj] = useState('');
  const [wybrane, setWybrane] = useState<number | null>(null);
  const [otwarta, setOtwarta] = useState<PocztaOtwarta | null>(null);
  const [zaznaczone, setZaznaczone] = useState<Set<number>>(new Set());
  const [skanuje, setSkanuje] = useState(false);
  const [busy, setBusy] = useState(false);
  const [taskModal, setTaskModal] = useState(false);
  const [attachModal, setAttachModal] = useState(false);
  const [zakres, setZakres] = useState<string>(POCZTA_WSPOLNA);
  const [moveModal, setMoveModal] = useState(false);
  const [boxesModal, setBoxesModal] = useState(false);
  const selectedRef = useRef<number | null>(null);
  selectedRef.current = wybrane;

  const loadOpen = useCallback(async (id: number | null) => {
    if (id == null) {
      setOtwarta(null);
      return;
    }
    try {
      const result = await window.electronAPI.pocztaGetOne(id);
      if (selectedRef.current === id) setOtwarta(result);
    } catch {
      if (selectedRef.current === id) setOtwarta(null);
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      const next = await window.electronAPI.pocztaGet();
      setLista(next);
      setZaznaczone((prev) => {
        const ids = new Set(next.wiadomosci.map((w) => w.id));
        return new Set([...prev].filter((id) => ids.has(id)));
      });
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
    }
  }, [lista, zakladki, zakres]);

  const switchTo = (klucz: string) => {
    if (klucz === zakres) return;
    setZakres(klucz);
    setFiltr('do-przejrzenia');
    setSzukaj('');
    setWybrane(null);
    setZaznaczone(new Set());
  };

  const wiadomosci = useMemo(
    () => (lista?.wiadomosci ?? []).filter((w) => wZakresie(w, zakres)),
    [lista, zakres],
  );

  /** What is waiting for review in each tab, so the other mailbox's news shows before switching to it. */
  const oczekujace = useMemo(() => {
    const out = new Map<string, number>();
    for (const w of lista?.wiadomosci ?? []) {
      if (w.status !== 'nowa') continue;
      const klucz = czyOsobista(w) ? w.skrzynkaKlucz : POCZTA_WSPOLNA;
      out.set(klucz, (out.get(klucz) ?? 0) + 1);
    }
    return out;
  }, [lista]);

  const liczniki = useMemo(() => {
    const out = {} as Record<PocztaFiltr, number>;
    for (const f of FILTRY) out[f] = wiadomosci.filter((w) => pasujeDoFiltra(w, f, userEmail)).length;
    return out;
  }, [wiadomosci, userEmail]);

  const widoczne = useMemo(() => {
    const q = szukaj.trim().toLowerCase();
    return wiadomosci
      .filter((w) => pasujeDoFiltra(w, filtr, userEmail))
      .filter(
        (w) =>
          !q ||
          [w.odNazwa, w.odEmail, w.temat, w.ai?.streszczenie ?? '', w.adresNazwa ?? '']
            .join(' ')
            .toLowerCase()
            .includes(q),
      )
      .sort((a, b) => b.dataWiadomosci.localeCompare(a.dataWiadomosci));
  }, [wiadomosci, filtr, szukaj, userEmail]);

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

  const mail = otwarta?.wiadomosc ?? null;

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

  const closeBulk = async () => {
    setBusy(true);
    try {
      const n = await window.electronAPI.pocztaCloseBulk([...zaznaczone]);
      setZaznaczone(new Set());
      notify.success(fill(t.pocztaBulkDone, { count: n }));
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

  const toggle = (id: number) =>
    setZaznaczone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (!lista) {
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

  return (
    <div className={`content-body poczta${prywatny ? ' poczta--private' : ''}`}>
      <div className="poczta-head">
        <div>
          <h2 className="page-hero__title">{t.poczta}</h2>
          <p className="page-hero__text">{t.pocztaHint}</p>
        </div>
        <div className="poczta-head__scan">
          <span className="poczta-head__status">{statusLine}</span>
          <button className="button button-subtle" onClick={scanNow} disabled={scanDisabled}>
            <Icon name={skanuje ? 'loader' : 'refresh'} size={14} className={skanuje ? 'icon-spin' : undefined} />{' '}
            {skanuje ? t.pocztaScanning : t.pocztaScanNow}
          </button>
        </div>
      </div>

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

      <div className="poczta-scope" role="tablist" aria-label={t.pocztaScopeSwitch}>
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
        <button className="button button-small button-subtle poczta-scope__manage" onClick={() => setBoxesModal(true)}>
          <Icon name="plus" size={13} /> {t.pocztaBoxesButton}
        </button>
      </div>
      <div className={`poczta-scope-note poczta-scope-note--${prywatny ? 'private' : 'shared'}`} role="status">
        <Icon name={prywatny ? 'shield' : 'users'} size={15} />
        <span>
          {prywatny ? fill(t.pocztaScopePrivateNote, { name: zakladka?.nazwa ?? '' }) : t.pocztaScopeSharedNote}
        </span>
      </div>

      <div className="poczta-filters" role="tablist" aria-label={t.poczta}>
        {filtry.map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filtr === f}
            className={`poczta-chip${filtr === f ? ' is-active' : ''}`}
            onClick={() => {
              setFiltr(f);
              setZaznaczone(new Set());
            }}
          >
            {filtrLabel(t, f)} <span className="poczta-chip__count">{liczniki[f]}</span>
          </button>
        ))}
        <div className="poczta-search">
          <Icon name="search" size={14} />
          <input
            type="text"
            value={szukaj}
            onChange={(e) => setSzukaj(e.target.value)}
            placeholder={t.pocztaSearch}
            aria-label={t.pocztaSearch}
          />
        </div>
      </div>

      <div className="poczta-split">
        <div className="poczta-list">
          {zaznaczone.size > 0 && (
            <div className="poczta-bulk">
              <span>{fill(t.pocztaSelectedCount, { count: zaznaczone.size })}</span>
              <button className="button button-small" onClick={closeBulk} disabled={busy}>
                <Icon name="ban" size={13} /> {t.pocztaCloseSelected}
              </button>
              <button className="button button-small button-subtle" onClick={() => setZaznaczone(new Set())}>
                {t.pocztaClearSelection}
              </button>
            </div>
          )}
          {widoczne.length === 0 ? (
            <div className="poczta-empty">{t.pocztaEmpty}</div>
          ) : (
            <ul className="poczta-rows">
              {widoczne.map((w) => (
                <li
                  key={w.id}
                  className={`poczta-row poczta-row--${rowTone(w)}${wybrane === w.id ? ' is-selected' : ''}`}
                  onClick={() => setWybrane(w.id)}
                >
                  {(w.status === 'nowa' || w.status === 'przypisana') && (
                    <input
                      type="checkbox"
                      className="poczta-row__check"
                      checked={zaznaczone.has(w.id)}
                      aria-label={t.pocztaSelectRow}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggle(w.id)}
                    />
                  )}
                  <div className="poczta-row__main">
                    <div className="poczta-row__top">
                      <span className="poczta-row__from">{senderLabel(w)}</span>
                      <span className="poczta-row__date">{when(w.dataWiadomosci)}</span>
                    </div>
                    <div className="poczta-row__subject">
                      {w.zalaczniki.length > 0 && <Icon name="paperclip" size={12} />} {w.temat || t.pocztaNoSubject}
                    </div>
                    <div className="poczta-row__gist">
                      {w.aiStatus === 'gotowe' && w.ai
                        ? w.ai.streszczenie
                        : w.aiStatus === 'blad'
                          ? t.pocztaAiErrorShort
                          : w.aiStatus === 'oczekuje'
                            ? t.pocztaAiPending
                            : ''}
                    </div>
                    <div className="poczta-row__tags">
                      <span className={`poczta-tag poczta-tag--${w.status}`}>{statusLabel(t, w.status)}</span>
                      {w.adresNazwa && <span className="poczta-tag">{w.adresNazwa}</span>}
                      {!prywatny && w.skrzynkaKlucz !== POCZTA_WSPOLNA && (
                        <span className="poczta-tag poczta-tag--moved">
                          {fill(t.pocztaFromMailbox, { name: w.skrzynkaNazwa ?? '' })}
                        </span>
                      )}
                      {prywatny && w.status === 'nowa' && w.ai?.dlaZespolu === true && (
                        <span className="poczta-tag poczta-tag--team">{t.pocztaRowTeamYes}</span>
                      )}
                      {w.przypisanyEmail && (
                        <span className="poczta-tag">{fill(t.pocztaAssignedTo, { who: whoLabel(w.przypisanyEmail) })}</span>
                      )}
                      {w.ai?.wymagaDzialania && w.status === 'nowa' && (
                        <span className="poczta-tag poczta-tag--act">{t.pocztaAiRequires}</span>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="poczta-detail">
          {!mail ? (
            <div className="poczta-empty">{t.pocztaSelectOne}</div>
          ) : (
            <>
              <div className="poczta-detail__head">
                <h3 className="poczta-detail__subject">{mail.temat || t.pocztaNoSubject}</h3>
                <dl className="poczta-meta">
                  <dt>{t.pocztaFrom}</dt>
                  <dd>{mail.odNazwa ? `${mail.odNazwa} <${mail.odEmail}>` : mail.odEmail}</dd>
                  <dt>{t.pocztaTo}</dt>
                  <dd>{mail.doAdresy}</dd>
                  <dt>{t.pocztaDate}</dt>
                  <dd>{when(mail.dataWiadomosci)}</dd>
                </dl>
                <div className="poczta-state">
                  <span className={`poczta-tag poczta-tag--${mail.status}`}>{statusLabel(t, mail.status)}</span>
                  {mail.przypisanyEmail && (
                    <span>
                      {fill(t.pocztaAssignedTo, { who: whoLabel(mail.przypisanyEmail) })}
                      {mail.przypisanaPrzez && !same(mail.przypisanaPrzez, mail.przypisanyEmail) &&
                        ` (${fill(t.pocztaAssignedBy, { who: whoLabel(mail.przypisanaPrzez) })})`}
                    </span>
                  )}
                  {zamknieta && mail.zamknietaPrzez && (
                    <span>{fill(t.pocztaClosedBy, { who: whoLabel(mail.zamknietaPrzez), when: when(mail.zamknietaAt) })}</span>
                  )}
                  {mail.status === 'zadanie' && <span>{t.pocztaTaskLinked}</span>}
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
                </div>
              </div>

              <div className="poczta-actions">
                {edytowalna && (
                  <>
                    <button className="button button-primary" onClick={() => setTaskModal(true)} disabled={busy}>
                      <Icon name="clipboard" size={14} /> {t.pocztaCreateTask}
                    </button>
                    <button className="button" onClick={() => setAttachModal(true)} disabled={busy}>
                      <Icon name="paperclip" size={14} /> {t.pocztaAttachTask}
                    </button>
                    {!prywatnaMail && !same(mail.przypisanyEmail, userEmail) && (
                      <button
                        className="button button-subtle"
                        disabled={busy}
                        onClick={() => run(() => window.electronAPI.pocztaAssign(mail.id, userEmail, mail.updatedAt))}
                      >
                        <Icon name="user-plus" size={14} /> {t.pocztaAssignMe}
                      </button>
                    )}
                    {!prywatnaMail && (
                    <div className="poczta-actions__assign">
                      <SearchableSelect
                        size="sm"
                        value={mail.przypisanyEmail ?? ''}
                        options={personOptions}
                        onChange={(v) =>
                          void run(() => window.electronAPI.pocztaAssign(mail.id, v || null, mail.updatedAt))
                        }
                        placeholder={t.pocztaAssign}
                        searchPlaceholder={t.zadSearchPerson}
                        emptyText={t.zadNoPersonFound}
                        ariaLabel={t.pocztaAssign}
                        overlay
                      />
                    </div>
                    )}
                    {!prywatnaMail && mail.przypisanyEmail && (
                      <button
                        className="button button-small button-subtle"
                        disabled={busy}
                        onClick={() => run(() => window.electronAPI.pocztaAssign(mail.id, null, mail.updatedAt))}
                      >
                        {t.pocztaUnassign}
                      </button>
                    )}
                    <button
                      className="button button-subtle"
                      disabled={busy}
                      onClick={() => run(() => window.electronAPI.pocztaClose(mail.id, 'zalatwiona', mail.updatedAt))}
                    >
                      <Icon name="check" size={14} /> {t.pocztaDone}
                    </button>
                    <button
                      className="button button-subtle"
                      disabled={busy}
                      onClick={() => run(() => window.electronAPI.pocztaClose(mail.id, 'bez_akcji', mail.updatedAt))}
                    >
                      <Icon name="ban" size={14} /> {t.pocztaNoAction}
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
                {prywatnaMail && (
                  <button
                    className={`button poczta-move-btn${mail.ai?.dlaZespolu === true ? ' is-suggested' : ''}`}
                    disabled={busy}
                    onClick={() => setMoveModal(true)}
                  >
                    <Icon name="users" size={14} /> {t.pocztaMoveToShared}
                  </button>
                )}
              </div>

              <AiCard
                t={t}
                language={language}
                mail={mail}
                whoLabel={whoLabel}
                adresOptions={adresOptions}
                canEdit={!!edytowalna || !!zamknieta}
                prywatna={prywatnaMail}
                onMove={prywatnaMail ? () => setMoveModal(true) : undefined}
                busy={busy}
                onSetAdres={(adresId) => run(() => window.electronAPI.pocztaSetAdres(mail.id, adresId))}
                onRetry={() =>
                  run(async () => {
                    await window.electronAPI.pocztaRetryAi(mail.id);
                  }, t.pocztaAiRetryDone)
                }
                onAssignProposed={
                  edytowalna && !prywatnaMail && mail.ai?.proponowanyEmail && !same(mail.przypisanyEmail, mail.ai.proponowanyEmail)
                    ? () =>
                        run(() =>
                          window.electronAPI.pocztaAssign(mail.id, mail.ai!.proponowanyEmail, mail.updatedAt),
                        )
                    : undefined
                }
              />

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

              <MailBody t={t} mail={mail} zrodloDostepne={zrodloDostepne} />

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
          )}
        </div>
      </div>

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
      {boxesModal && (
        <BoxesModal
          t={t}
          language={language}
          skrzynki={lista.skrzynkiOsobiste}
          when={when}
          onClose={() => setBoxesModal(false)}
          onChanged={reload}
          onAdded={(klucz) => switchTo(klucz)}
        />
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
    </div>
  );
};

/* ------------------------------ AI card ------------------------------ */

const AiCard: React.FC<{
  t: T;
  language: Language;
  mail: PocztaWiadomoscSzczegoly;
  whoLabel: (email: string | null) => string;
  adresOptions: { value: string; label: string }[];
  canEdit: boolean;
  prywatna: boolean;
  busy: boolean;
  onMove?: () => void;
  onSetAdres: (adresId: number | null) => void;
  onRetry: () => void;
  onAssignProposed?: () => void;
}> = ({ t, mail, whoLabel, adresOptions, canEdit, prywatna, busy, onMove, onSetAdres, onRetry, onAssignProposed }) => {
  const ai = mail.ai;
  const confidence = (v: 'wysoka' | 'srednia' | 'niska') =>
    v === 'wysoka' ? t.pocztaAiConfHigh : v === 'niska' ? t.pocztaAiConfLow : t.pocztaAiConfMedium;

  return (
    <section className="poczta-ai">
      <h4>
        <Icon name="sparkles" size={14} /> {t.pocztaAiTitle}
      </h4>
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
          <div className="poczta-ai__verdict">
            <span className={`poczta-tag ${ai.wymagaDzialania ? 'poczta-tag--act' : ''}`}>
              {ai.wymagaDzialania ? t.pocztaAiRequires : t.pocztaAiNoActionNeeded}
            </span>
            <span className="poczta-ai__conf">{fill(t.pocztaAiConfidence, { value: confidence(ai.pewnosc) })}</span>
          </div>
          {ai.streszczenie && <p className="poczta-ai__summary">{ai.streszczenie}</p>}
          <dl className="poczta-meta">
            {ai.kategoria && (
              <>
                <dt>{t.pocztaAiCategory}</dt>
                <dd>{ai.kategoria}</dd>
              </>
            )}
            {ai.proponowanyEmail && (
              <>
                <dt>{t.pocztaAiProposedPerson}</dt>
                <dd>
                  {whoLabel(ai.proponowanyEmail)}
                  {onAssignProposed && (
                    <button className="button button-small button-subtle" onClick={onAssignProposed} disabled={busy}>
                      <Icon name="user-plus" size={13} /> {t.pocztaAiAssignProposed}
                    </button>
                  )}
                </dd>
              </>
            )}
            {ai.termin && (
              <>
                <dt>{t.pocztaAiDeadline}</dt>
                <dd>{ai.termin}</dd>
              </>
            )}
            {ai.tytulZadania && ai.wymagaDzialania && (
              <>
                <dt>{t.pocztaAiTaskTitle}</dt>
                <dd>{ai.tytulZadania}</dd>
              </>
            )}
            {ai.uzasadnienie && (
              <>
                <dt>{t.pocztaAiWhy}</dt>
                <dd>{ai.uzasadnienie}</dd>
              </>
            )}
          </dl>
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
      <div className="poczta-ai__community">
        <span className="poczta-ai__label">{t.pocztaCommunity}</span>
        {canEdit ? (
          <div className="poczta-ai__picker">
            <SearchableSelect
              size="sm"
              value={mail.adresId != null ? String(mail.adresId) : ''}
              options={[{ value: '', label: t.pocztaCommunityNone }, ...adresOptions]}
              onChange={(v) => onSetAdres(v ? Number(v) : null)}
              placeholder={t.pocztaCommunityNone}
              searchPlaceholder={t.pocztaCommunitySearch}
              emptyText={t.pocztaCommunityEmpty}
              ariaLabel={t.pocztaCommunity}
              overlay
            />
          </div>
        ) : (
          <span>{mail.adresNazwa ?? t.pocztaCommunityNone}</span>
        )}
      </div>
    </section>
  );
};

/* ------------------------------- Body ------------------------------- */

const MAIL_CSP =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'\">";
const MAIL_FRAME_STYLE =
  '<style>body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1c1c1e;background:#fff;margin:12px;word-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}a{color:#0a58ca}</style>';

const MailBody: React.FC<{ t: T; mail: PocztaWiadomoscSzczegoly; zrodloDostepne: boolean }> = ({ t, mail, zrodloDostepne }) => {
  const notify = useNotify();
  const [original, setOriginal] = useState<PocztaOryginalWynik | 'loading' | null>(null);

  useEffect(() => setOriginal(null), [mail.id]);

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
    () => (zadania ?? []).map((z) => ({ value: String(z.id), label: z.tytul })),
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

/* ---------------------------- Own mailboxes ---------------------------- */

type BoxesMode = { kind: 'list' } | { kind: 'form'; konto: PocztaSkrzynkaOsobista | null } | { kind: 'remove'; konto: PocztaSkrzynkaOsobista };

const BoxesModal: React.FC<{
  t: T;
  language: Language;
  skrzynki: PocztaSkrzynkaOsobista[];
  when: (iso: string | null | undefined) => string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onAdded: (klucz: string) => void;
}> = ({ t, skrzynki, when, onClose, onChanged, onAdded }) => {
  const notify = useNotify();
  const [mode, setMode] = useState<BoxesMode>({ kind: 'list' });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [nazwa, setNazwa] = useState('');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState(993);
  const [wlaczona, setWlaczona] = useState(true);
  const [blad, setBlad] = useState<string | null>(null);

  const openForm = (konto: PocztaSkrzynkaOsobista | null) => {
    setNazwa(konto?.nazwa ?? '');
    setUser('');
    setPass('');
    setHost(konto?.host ?? '');
    setPort(konto?.port ?? 993);
    setWlaczona(konto?.wlaczona ?? true);
    setBlad(null);
    setMode({ kind: 'form', konto });
  };

  const input = (konto: PocztaSkrzynkaOsobista | null): PocztaSkrzynkaOsobistaInput => ({
    id: konto?.id ?? '',
    nazwa: nazwa.trim(),
    host: host.trim(),
    port,
    user: user.trim(),
    pass,
    wlaczona,
  });

  const bladTekst = (kod: 'dane' | 'duplikat' | 'brak') =>
    kod === 'duplikat' ? t.pocztaBoxesDuplicate : kod === 'brak' ? t.pocztaBoxesMissing : t.pocztaBoxesInvalid;

  const save = async (konto: PocztaSkrzynkaOsobista | null) => {
    setSaving(true);
    setBlad(null);
    try {
      const wynik = await window.electronAPI.pocztaSkrzynkaSave(input(konto));
      if (!wynik.ok) {
        setBlad(bladTekst(wynik.blad));
        return;
      }
      notify.success(t.pocztaBoxesSaved);
      await onChanged();
      if (!konto) onAdded(wynik.klucz);
      setMode({ kind: 'list' });
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setSaving(false);
    }
  };

  /** Switching a saved mailbox on or off keeps everything else (login, host and password stay as saved). */
  const toggleEnabled = async (konto: PocztaSkrzynkaOsobista) => {
    setSaving(true);
    try {
      const wynik = await window.electronAPI.pocztaSkrzynkaSave({
        id: konto.id,
        nazwa: konto.nazwa,
        host: konto.host,
        port: konto.port,
        user: '',
        pass: '',
        wlaczona: !konto.wlaczona,
      });
      if (!wynik.ok) notify.error(bladTekst(wynik.blad));
      await onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setSaving(false);
    }
  };

  const test = async (konto: PocztaSkrzynkaOsobista | null) => {
    setTesting(true);
    try {
      const wynik = await window.electronAPI.pocztaSkrzynkaTest(input(konto));
      if (wynik.ok) notify.success(t.pocztaSettingsTestOk.replace('{count}', String(wynik.liczba ?? 0)));
      else notify.error(t.pocztaSettingsTestFailed.replace('{error}', wynik.blad ?? ''));
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setTesting(false);
    }
  };

  const remove = async (konto: PocztaSkrzynkaOsobista) => {
    setSaving(true);
    try {
      const n = await window.electronAPI.pocztaSkrzynkaRemove(konto.id);
      notify.success(fill(t.pocztaBoxesRemoved, { count: n }));
      await onChanged();
      setMode({ kind: 'list' });
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setSaving(false);
    }
  };

  if (mode.kind === 'form') {
    const konto = mode.konto;
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal modal--lg" onClick={(e) => e.stopPropagation()}>
          <ModalDismiss onClose={onClose} ariaLabel={t.close} />
          <ModalHeader
            icon="shield"
            title={konto ? t.pocztaBoxesEditTitle : t.pocztaBoxesNewTitle}
            subtitle={t.pocztaBoxesSubtitle}
          />
          <div className="modal-body modal-body--sectioned">
            <FormSection icon="mail" title={t.pocztaBoxesSection} description={t.pocztaBoxesSectionDesc}>
              {blad && (
                <div className="callout callout--danger" role="alert">
                  <Icon name="alert-triangle" size={16} />
                  <div className="callout__body">{blad}</div>
                </div>
              )}
              <FormField label={t.pocztaBoxesName} htmlFor="poczta-box-name" required hint={t.pocztaBoxesNameHint}>
                <input
                  id="poczta-box-name"
                  type="text"
                  maxLength={40}
                  value={nazwa}
                  onChange={(e) => setNazwa(e.target.value)}
                  autoFocus
                />
              </FormField>
              <FormRow>
                <FormField label={t.pocztaBoxesLogin} htmlFor="poczta-box-user" required hint={t.pocztaBoxesLoginHint}>
                  {konto ? (
                    <input id="poczta-box-user" type="text" value={konto.adres} disabled readOnly />
                  ) : (
                    <input
                      id="poczta-box-user"
                      type="text"
                      autoComplete="off"
                      value={user}
                      onChange={(e) => setUser(e.target.value)}
                    />
                  )}
                </FormField>
                <FormField label={t.pocztaBoxesPassword} htmlFor="poczta-box-pass" required={!konto}>
                  <input
                    id="poczta-box-pass"
                    type="password"
                    autoComplete="new-password"
                    value={pass}
                    placeholder={konto ? t.pocztaBoxesPasswordKeep : ''}
                    onChange={(e) => setPass(e.target.value)}
                  />
                </FormField>
              </FormRow>
              <FormRow>
                <FormField label={t.pocztaBoxesHost} htmlFor="poczta-box-host">
                  <input
                    id="poczta-box-host"
                    type="text"
                    value={host}
                    disabled={!!konto}
                    placeholder="poczta.home.pl"
                    onChange={(e) => setHost(e.target.value)}
                  />
                </FormField>
                <FormField label={t.pocztaBoxesPort} htmlFor="poczta-box-port">
                  <div className="form-inline form-inline--narrow">
                    <input
                      id="poczta-box-port"
                      type="number"
                      value={port}
                      onChange={(e) => setPort(Number(e.target.value))}
                    />
                  </div>
                </FormField>
              </FormRow>
              <label className="switch-row">
                <span className="switch-row__text">
                  <span className="switch-row__label">{t.pocztaBoxesEnabled}</span>
                  <span className="switch-row__hint">{t.pocztaBoxesEnabledHint}</span>
                </span>
                <span className="toggle-switch">
                  <input type="checkbox" checked={wlaczona} onChange={(e) => setWlaczona(e.target.checked)} />
                  <span className="toggle-slider"></span>
                </span>
              </label>
              <div className="section-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => void test(konto)}
                  disabled={testing || saving}
                >
                  <Icon name={testing ? 'loader' : 'mail'} size={14} className={testing ? 'icon-spin' : undefined} />{' '}
                  {testing ? t.pocztaBoxesTesting : t.pocztaBoxesTest}
                </button>
              </div>
            </FormSection>
          </div>
          <ModalFooter
            note={<RequiredNote label={t.formRequiredNote} />}
            onCancel={() => setMode({ kind: 'list' })}
            cancelLabel={t.cancel}
            onSubmit={() => void save(konto)}
            submitLabel={t.save}
            submitIcon="save"
            submitDisabled={!nazwa.trim() || (!konto && (!user.trim() || !pass))}
            submitTitle={t.pocztaBoxesInvalid}
            busy={saving}
          />
        </div>
      </div>
    );
  }

  if (mode.kind === 'remove') {
    const konto = mode.konto;
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <ModalDismiss onClose={onClose} ariaLabel={t.close} />
          <ModalHeader icon="trash" title={t.pocztaBoxesRemoveTitle} subtitle={konto.adres} />
          <div className="modal-body">
            <div className="callout callout--warning" role="alert">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">{fill(t.pocztaBoxesRemoveConfirm, { name: konto.nazwa })}</div>
            </div>
          </div>
          <ModalFooter
            onCancel={() => setMode({ kind: 'list' })}
            cancelLabel={t.cancel}
            onSubmit={() => void remove(konto)}
            submitLabel={t.pocztaBoxesRemove}
            submitIcon="trash"
            submitTone="danger"
            autoFocus="cancel"
            busy={saving}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--lg" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader icon="shield" title={t.pocztaBoxesTitle} subtitle={t.pocztaBoxesSubtitle} />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="mail" title={t.pocztaBoxesTitle} description={t.pocztaBoxesSectionDesc}>
            {skrzynki.length === 0 ? (
              <p className="poczta-ai__note">{t.pocztaBoxesEmpty}</p>
            ) : (
              <ul className="poczta-boxes">
                {skrzynki.map((k) => (
                  <li key={k.id} className="poczta-boxes__item">
                    <div className="poczta-boxes__main">
                      <div className="poczta-boxes__name">
                        <Icon name="shield" size={14} /> {k.nazwa}{' '}
                        <span className={`poczta-tag${k.wlaczona ? ' poczta-tag--team' : ''}`}>
                          {k.wlaczona ? t.pocztaBoxesOn : t.pocztaBoxesOff}
                        </span>
                      </div>
                      <div className="poczta-boxes__meta">
                        {k.adres} · {k.host}:{k.port} ·{' '}
                        {k.stan?.ostatniSkanAt
                          ? fill(t.pocztaBoxesLastScan, { when: when(k.stan.ostatniSkanAt) })
                          : t.pocztaBoxesNeverRead}
                      </div>
                      {k.stan?.ostatniBlad && (
                        <div className="poczta-boxes__error">{fill(t.pocztaLastError, { error: k.stan.ostatniBlad })}</div>
                      )}
                    </div>
                    <div className="poczta-boxes__actions">
                      <button className="button button-small button-subtle" onClick={() => openForm(k)} disabled={saving}>
                        <Icon name="edit" size={13} /> {t.edit}
                      </button>
                      <button
                        className="button button-small button-subtle"
                        onClick={() => void toggleEnabled(k)}
                        disabled={saving}
                      >
                        {k.wlaczona ? t.pocztaBoxesDisable : t.pocztaBoxesEnable}
                      </button>
                      <button
                        className="button button-small button-subtle"
                        onClick={() => setMode({ kind: 'remove', konto: k })}
                        disabled={saving}
                      >
                        <Icon name="trash" size={13} /> {t.pocztaBoxesRemove}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="section-actions">
              <button type="button" className="button button-primary" onClick={() => openForm(null)}>
                <Icon name="plus" size={14} /> {t.pocztaBoxesAdd}
              </button>
            </div>
          </FormSection>
        </div>
        <ModalFooter onCancel={onClose} cancelLabel={t.close} />
      </div>
    </div>
  );
};

export default Poczta;
