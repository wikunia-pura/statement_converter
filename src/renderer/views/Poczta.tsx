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
import { comparePeople, personColor, personLabel } from '../../shared/app-users';
import { Language, translations } from '../translations';
import { useNotify } from '../components/Notifications';
import Loader from '../components/Loader';
import Icon from '../components/Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import { FormField, FormRow, FormSection, RequiredNote } from '../components/FormSection';
import SearchableSelect from '../components/SearchableSelect';
import Select from '../components/Select';
import MailIllustration from '../components/MailIllustration';
import { ipcErrorMessage, isIpcError } from '../ipcError';
import { sanitizeMailHtml } from '../sanitize';

interface Props {
  language: Language;
  /** The signed-in mailbox — what "Moje" matches against. */
  userEmail: string;
}

type T = (typeof translations)['pl'];

const FILTRY: PocztaFiltr[] = ['wszystkie', 'do-przejrzenia', 'moje', 'przypisane', 'zadania', 'zamkniete', 'automatyczne'];
/** A personal mailbox has no assignment (only the owner sees it), so those two queues are not there. */
const FILTRY_OSOBISTE: PocztaFiltr[] = ['wszystkie', 'do-przejrzenia', 'zadania', 'zamkniete', 'automatyczne'];

/** One tab of the mailbox switcher. */
interface Zakladka {
  klucz: string;
  nazwa: string;
  /** Saved on THIS computer (so it is scanned here and its originals can be fetched). */
  lokalna: PocztaSkrzynkaOsobista | null;
}

/** The picker's "assign to me" entry. */
const ASSIGN_TO_ME = '__me__';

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

type TileTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

/** Each queue tile's icon, tone and words — everything but its count. */
function tileLook(t: T, f: PocztaFiltr): { icon: React.ComponentProps<typeof Icon>['name']; tone: TileTone; hint: string } {
  switch (f) {
    case 'wszystkie':
      return { icon: 'mail', tone: 'neutral', hint: t.pocztaTileHintAll };
    case 'do-przejrzenia':
      return { icon: 'alert-circle', tone: 'warning', hint: t.pocztaTileHintReview };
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
  }
}

type PocztaSort = 'recent' | 'action' | 'community';
/** "Kto" filter: everybody, mine, nobody's yet, or one person (`p:<email>`). */
type WhoFilter = 'all' | 'mine' | 'none' | `p:${string}`;

function prioLabel(t: T, p: ZadaniePriorytet): string {
  return p === 'high' ? t.zadPrioHigh : p === 'low' ? t.zadPrioLow : t.zadPrioNormal;
}

/** The steps of a card; cards made before steps existed fall back to the task title. */
function krokiKarty(ai: { kroki?: string[]; tytulZadania?: string }): string[] {
  if (ai.kroki && ai.kroki.length > 0) return ai.kroki;
  return ai.tytulZadania ? [ai.tytulZadania] : [];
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
  const [sort, setSort] = useState<PocztaSort>('recent');
  const [whoFilter, setWhoFilter] = useState<WhoFilter>('all');
  const [wybrane, setWybrane] = useState<number | null>(null);
  const [otwarta, setOtwarta] = useState<PocztaOtwarta | null>(null);
  const [skanuje, setSkanuje] = useState(false);
  const [busy, setBusy] = useState(false);
  const [taskModal, setTaskModal] = useState(false);
  const [attachModal, setAttachModal] = useState(false);
  const [zakres, setZakres] = useState<string>(POCZTA_WSPOLNA);
  const [moveModal, setMoveModal] = useState(false);
  const [boxesModal, setBoxesModal] = useState(false);
  /** The full original of the open mail (headers, attachments, text, thread) — folded away by default. */
  const [pelnyMail, setPelnyMail] = useState(false);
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
    setWhoFilter('all');
    setWybrane(null);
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
    const needsAction = (w: PocztaWiadomosc) => (w.status === 'nowa' && w.ai?.wymagaDzialania ? 0 : 1);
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
      )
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
  }, [wiadomosci, filtr, szukaj, userEmail, whoFilter, sort, locale]);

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

  const szczegoly = mail ? (
    <>
      <div className="poczta-detail__top">
        <div className="poczta-detail__mail">
          <span className="poczta-detail__subject-line">
            <Icon name="mail" size={14} /> {mail.temat || t.pocztaNoSubject}
          </span>
          <span className="poczta-detail__from">
            {senderLabel(mail)} · {when(mail.dataWiadomosci)}
          </span>
          <div className="poczta-state">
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
            {!prywatnaMail && mail.przypisanyEmail && mail.przypisanaPrzez && !same(mail.przypisanaPrzez, mail.przypisanyEmail) && (
              <span>{fill(t.pocztaAssignedBy, { who: whoLabel(mail.przypisanaPrzez) })}</span>
            )}
          </div>
        </div>
        {canEdit && (
          <div className="poczta-detail__community">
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
        {proponowana && (
          <button
            className="button button-small poczta-assignee__propose"
            disabled={busy}
            onClick={() => void run(() => window.electronAPI.pocztaAssign(mail.id, proponowana, mail.updatedAt))}
          >
            <Icon name="sparkles" size={13} /> {fill(t.pocztaAiProposes, { who: whoLabel(proponowana) })}
          </button>
        )}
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
      </section>
      </div>

      <div className="poczta-fullmail">
        <button
          className="button poczta-fullmail__toggle"
          aria-expanded={pelnyMail}
          onClick={() => setPelnyMail((v) => !v)}
        >
          <Icon name="mail" size={14} /> {pelnyMail ? t.pocztaCloseFullMail : t.pocztaOpenFullMail}
          {mail.zalaczniki.length > 0 && (
            <span className="poczta-fullmail__att">
              <Icon name="paperclip" size={12} /> {mail.zalaczniki.length}
            </span>
          )}
        </button>
        {pelnyMail && (
          <div className="poczta-fullmail__body">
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

  const renderRow = (w: PocztaWiadomosc) => {
    const open = wybrane === w.id;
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
            onClick={() => setWybrane(open ? null : w.id)}
            data-tip={open ? t.pocztaRowClose : t.pocztaRowOpen}
          >
            <span className="ksieg-row__glyph">
              <Icon name={icon} size={17} />
            </span>
            <span className="ksieg-row__id">
              <span className="ksieg-row__name">
                <span className={`ksieg-row__name-text${w.adresNazwa ? '' : ' poczta-row__unknown'}`}>
                  {w.adresNazwa ?? t.pocztaCommunityUnknown}
                </span>
                <span className={`status-badge ksieg-state ksieg-state--${state}`}>{statusLabel(t, w.status)}</span>
                {act && (
                  <span className="ksieg-uwaga-badge">
                    <Icon name="alert-circle" size={11} />
                    {t.pocztaAiRequires}
                  </span>
                )}
                {karta?.priorytet === 'high' && (
                  <span className="ksieg-prio-badge">
                    <Icon name="flag" size={11} />
                    {prioLabel(t, 'high')}
                  </span>
                )}
                {w.zalaczniki.length > 0 && (
                  <span className="ksieg-files-badge">
                    <Icon name="paperclip" size={11} />
                    {w.zalaczniki.length}
                  </span>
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
              <span className="poczta-row__problem">{gist}</span>
              {step && (
                <span className="poczta-row__next">
                  <Icon name="arrow-right" size={13} />
                  <span>{step}</span>
                </span>
              )}
              <span className="ksieg-row__sub">
                {senderLabel(w)} · {w.temat || t.pocztaNoSubject} · {when(w.dataWiadomosci)}
              </span>
            </span>
          </button>
        </div>
        <div className="ksieg-row__cta">
          {!prywatny && whoCell(w)}
          <button
            type="button"
            className={`ksieg-tool poczta-row__chev${open ? ' is-open' : ''}`}
            onClick={() => setWybrane(open ? null : w.id)}
            aria-label={open ? t.pocztaRowClose : t.pocztaRowOpen}
            data-tip={open ? t.pocztaRowClose : t.pocztaRowOpen}
          >
            <Icon name="chevron-down" size={16} />
          </button>
        </div>
        {open && szczegoly && <div className="ksieg-row__body poczta-detail">{szczegoly}</div>}
      </div>
    );
  };

  return (
    <div className={`content-body poczta${prywatny ? ' poczta--private' : ''}`}>
      <header className="ksieg-hero" style={prywatny ? { ['--month-accent' as string]: 'var(--poczta-private)' } : undefined}>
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
          <button className="button" onClick={() => setBoxesModal(true)}>
            <Icon name="plus" size={14} /> {t.pocztaBoxesButton}
          </button>
          <button className="button button-primary" onClick={scanNow} disabled={scanDisabled}>
            <Icon name={skanuje ? 'loader' : 'refresh'} size={14} className={skanuje ? 'icon-spin' : undefined} />{' '}
            {skanuje ? t.pocztaScanning : t.pocztaScanNow}
          </button>
        </div>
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

      {zakladki.length > 0 && (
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

/** What the AI made of the mail: the problem in a sentence, how sure it is, and what kind of matter it is. */
const AiCard: React.FC<{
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
          <div className="poczta-ai__chips">
            <span className={`poczta-tag ${ai.wymagaDzialania ? 'poczta-tag--act' : ''}`}>
              {ai.wymagaDzialania ? t.pocztaAiRequires : t.pocztaAiNoActionNeeded}
            </span>
            {ai.kategoria && <span className="poczta-tag">{ai.kategoria}</span>}
            {ai.priorytet && ai.priorytet !== 'normal' && (
              <span className={`poczta-tag${ai.priorytet === 'high' ? ' poczta-tag--act' : ''}`}>{prioLabel(t, ai.priorytet)}</span>
            )}
            {ai.termin && (
              <span className="poczta-tag">
                {t.pocztaAiDeadline}: {ai.termin}
              </span>
            )}
            <span className="poczta-ai__conf">{fill(t.pocztaAiConfidence, { value: confidence(ai.pewnosc) })}</span>
          </div>
          {ai.uzasadnienie && (
            <p className="poczta-ai__why">
              <span className="poczta-ai__label">{t.pocztaAiWhy}:</span> {ai.uzasadnienie}
            </p>
          )}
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
      else if (wynik.blad === 'smtp-missing') notify.error(t.pocztaBoxesInvalid);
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
