import React, { useEffect, useMemo, useState } from 'react';
import { Adres } from '../../shared/types';
import { POZEW_STATUSY, PozewSkrot, PozewStatus, PozwyStawkiStan, dataLabel, duplikatPozwu, formatGr } from '../../shared/pozwy';
import { KartaModel, kartaPozwu } from '../../shared/pozwy-karta';
import { foldText } from '../../shared/text';
import { formatStamp } from '../../shared/calendar';
import { localeOf } from '../../shared/format';
import { translations, Language } from '../translations';
import { useNotify } from '../components/Notifications';
import { useNavItem } from '../navigation';
import { useRequestSeq } from '../hooks/useRequestSeq';
import { ipcErrorMessage, isIpcError } from '../ipcError';
import { reloadFromServer } from '../dataCache';
import Icon from '../components/Icon';
import Loader from '../components/Loader';
import OverflowMenu from '../components/OverflowMenu';
import { PozewScreen } from '../components/pozwy/PozewScreen';
import { KartaPodgladModal } from '../components/pozwy/KartaPodglad';
import { STATUS_WIDOK, StawkiStan, kwota, miesiac, trybLabel } from '../components/pozwy/pozwyShared';
import './pozwy.css';

type Filtr = 'all' | PozewStatus;

const NOWY = 'nowy';

/**
 * Pozwy sądowe: the debt cards of flats whose owners are taken to court — every
 * entry kept with all its inputs, so the office comes back to it as the case
 * goes on. The list shows each entry's last saved result; an entry opens on its
 * own screen, where the debt and statutory interest are worked out.
 *
 * The statutory rates are asked of NBP once per visit, in the background. When
 * NBP does not answer, nothing is computed until the user decides to use the
 * stored table (the rate may not have changed) or tries again.
 */
const PozwySadowe: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const notify = useNotify();
  const locale = localeOf(language);
  const navItem = useNavItem();

  const [lista, setLista] = useState<PozewSkrot[]>([]);
  const [adresy, setAdresy] = useState<Adres[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filtr, setFiltr] = useState<Filtr>('all');
  const [stawki, setStawki] = useState<StawkiStan>({ stan: 'laduje' });
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [podglad, setPodglad] = useState<{ id: number; model: KartaModel; gotowy: boolean } | null>(null);

  /** Overlapping reloads (a save, an automatic refresh): only the newest answer lands. */
  const loadSeq = useRequestSeq();
  const load = async (silent = false) => {
    const ticket = loadSeq.next();
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      const [l, a] = await Promise.all([window.electronAPI.pozwyLista(), window.electronAPI.getAdresy()]);
      if (!loadSeq.isLatest(ticket)) return;
      setLista(l);
      setAdresy(a);
    } catch (err: unknown) {
      if (!loadSeq.isLatest(ticket)) return;
      notify.error(ipcErrorMessage(err, t.pozLoadError));
    } finally {
      // An older load ending must not end the newer one's loader.
      if (loadSeq.isLatest(ticket)) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  };

  const sprawdzStawki = async () => {
    setStawki({ stan: 'laduje' });
    try {
      setStawki({ stan: 'nbp', tabela: await window.electronAPI.pozwyStawkiNbp() });
    } catch (err: unknown) {
      const powod = ipcErrorMessage(err, t.pozRatesError);
      if (isIpcError(err, 'nbpUnavailable') || isIpcError(err, 'nbpNotRecognized')) {
        // NBP is out of reach: the stored table is offered, never used unasked.
        let zapisane: PozwyStawkiStan | null = null;
        try {
          zapisane = await window.electronAPI.pozwyStawkiZapisane();
        } catch (inny: unknown) {
          notify.error(ipcErrorMessage(inny, t.pozRatesError));
        }
        setStawki({ stan: 'brakNbp', powod, zapisane });
      } else {
        setStawki({ stan: 'blad', powod });
        notify.error(powod, t.pozRatesError);
      }
    }
  };
  const uzyjZapisanych = () =>
    setStawki((s) => (s.stan === 'brakNbp' && s.zapisane && s.zapisane.stawki.length > 0 ? { stan: 'zapisane', tabela: s.zapisane, powod: s.powod } : s));

  useEffect(() => {
    void load();
    void sprawdzStawki();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const etykieta = (p: { dluznik: { imieNazwisko: string } }) => p.dluznik.imieNazwisko.trim() || t.pozNoName;

  const counts = useMemo(() => {
    const c = Object.fromEntries([['all', lista.length], ...POZEW_STATUSY.map((s) => [s, 0])]) as Record<Filtr, number>;
    for (const p of lista) c[p.status] += 1;
    return c;
  }, [lista]);

  const visible = useMemo(() => {
    const q = foldText(search.trim());
    return lista
      .filter((p) => filtr === 'all' || p.status === filtr)
      .filter(
        (p) =>
          !q ||
          foldText(p.dluznik.imieNazwisko).includes(q) ||
          foldText(p.adresNazwa).includes(q) ||
          foldText(p.dluznik.lokal).includes(q) ||
          foldText(p.sadSygnatura).includes(q) ||
          p.dluznik.pesele.some((pesel) => pesel.includes(q)),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [lista, filtr, search]);

  /* ------------------------------- Row actions ------------------------------- */

  const otworz = (p: PozewSkrot) => navItem.open(String(p.id), etykieta(p));

  const podgladWiersza = async (p: PozewSkrot) => {
    setBusyRow(p.id);
    try {
      const pelny = await window.electronAPI.pozwyGet(p.id);
      const zapis = pelny.dane.wynik;
      if (!zapis) {
        notify.info(t.pozNoResult);
        return;
      }
      setPodglad({
        id: pelny.id,
        gotowy: zapis.wynik.gotowy,
        model: kartaPozwu({
          adresNazwa: pelny.adresNazwa,
          dane: pelny.dane,
          wynik: zapis.wynik,
          stawkiZrodlo: zapis.stawkiZrodlo,
          teraz: new Date().toISOString(),
        }),
      });
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozLoadError));
    } finally {
      setBusyRow(null);
    }
  };

  const pobierzWiersza = async (id: number, format: 'docx' | 'pdf') => {
    setBusyRow(id);
    try {
      const plik = await (format === 'pdf' ? window.electronAPI.pozwyPdf(id) : window.electronAPI.pozwyDocx(id));
      if (!plik) return;
      notify.success(t.pozDocxSaved.replace('{file}', plik.split(/[\\/]/).pop() ?? plik), { file: plik });
      void load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozDocxError));
    } finally {
      setBusyRow(null);
    }
  };

  const duplikuj = async (p: PozewSkrot) => {
    setBusyRow(p.id);
    try {
      const pelny = await window.electronAPI.pozwyGet(p.id);
      const kopia = await window.electronAPI.pozwyDodaj(pelny.adresNazwa, duplikatPozwu(pelny.dane));
      notify.success(t.pozDuplicated);
      await load(true);
      navItem.open(String(kopia.id), etykieta(kopia.dane));
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozDuplicateError));
    } finally {
      setBusyRow(null);
    }
  };

  /** The status from the list's dropdown: saved at once, on its own. */
  const zmienStatus = async (p: PozewSkrot, status: PozewStatus) => {
    if (status === p.status) return;
    setBusyRow(p.id);
    try {
      await window.electronAPI.pozwyStatus(p.id, status);
      notify.success(t.pozStatusSaved.replace('{status}', STATUS_WIDOK[status].label(t)));
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozStatusError));
    } finally {
      setBusyRow(null);
    }
  };

  const usun = async (p: PozewSkrot) => {
    if (!(await notify.confirm(t.pozDeleteConfirm.replace('{name}', etykieta(p)), { danger: true, confirmLabel: t.delete }))) return;
    setBusyRow(p.id);
    try {
      await window.electronAPI.pozwyUsun(p.id);
      notify.success(t.pozDeleted);
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.pozDeleteError));
    } finally {
      setBusyRow(null);
    }
  };

  const docxPowod = (p: PozewSkrot) =>
    p.gotowy === null ? t.pozNoResult : !p.gotowy ? t.pozDocxBlockedShort : undefined;

  const podgladModal = podglad && (
    <KartaPodgladModal
      t={t}
      model={podglad.model}
      onDocx={() => {
        const id = podglad.id;
        setPodglad(null);
        void pobierzWiersza(id, 'docx');
      }}
      onPdf={() => {
        const id = podglad.id;
        setPodglad(null);
        void pobierzWiersza(id, 'pdf');
      }}
      zablokowane={podglad.gotowy ? null : t.pozDocxBlockedShort}
      onClose={() => setPodglad(null)}
    />
  );

  if (isLoading) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  /* ------------------------------- One entry ------------------------------- */

  const item = navItem.item;
  if (item === NOWY || (item && /^\d+$/.test(item))) {
    return (
      <PozewScreen
        key={item}
        t={t}
        locale={locale}
        id={item === NOWY ? null : Number(item)}
        adresy={adresy}
        stawki={stawki}
        onStawkiRetry={() => void sprawdzStawki()}
        onUzyjZapisanych={uzyjZapisanych}
        onBack={() => navItem.close()}
        onSaved={(p, nowy) => {
          if (nowy) navItem.replace(String(p.id), etykieta(p.dane));
          void load(true);
        }}
        onDeleted={() => {
          navItem.close();
          void load(true);
        }}
        onOpen={(p) => {
          void load(true);
          navItem.open(String(p.id), etykieta(p.dane));
        }}
        onChanged={() => void load(true)}
      />
    );
  }

  /* ------------------------------- The list ------------------------------- */

  const filtry: { key: Filtr; label: string; count: number }[] = [
    { key: 'all', label: t.pozFilterAll, count: counts.all },
    ...POZEW_STATUSY.map((s) => ({ key: s, label: STATUS_WIDOK[s].label(t), count: counts[s] })),
  ];

  const renderRow = (p: PozewSkrot) => {
    const powod = docxPowod(p);
    const st = STATUS_WIDOK[p.status];
    const razem = p.naleznoscGlowna === null ? null : p.naleznoscGlowna + (p.odsetki ?? 0);
    const zl = razem === null ? '' : formatGr(Math.round(razem / 100) * 100).replace(/,00$/, '');
    const lokal = p.dluznik.lokal.trim();
    const sprawa = [p.tryb ? trybLabel(t, p.tryb) : '', p.sadSygnatura.trim()].filter(Boolean).join(' · ');
    const stop = (e: React.SyntheticEvent) => e.stopPropagation();
    return (
      <li key={p.id}>
        <div
          className={`zeb-row poz-row poz-row--${p.status}`}
          role="button"
          tabIndex={0}
          onClick={() => otworz(p)}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              otworz(p);
            }
          }}
        >
          <div
            className="zeb-date pod-kwota"
            data-tip={
              razem === null
                ? t.pozStatusNoResult
                : t.pozRowTotalTip
                    .replace('{zal}', kwota(p.naleznoscGlowna ?? 0))
                    .replace('{ods}', kwota(p.odsetki ?? 0))
                    .replace('{data}', p.odsetkiNaDzien ? dataLabel(p.odsetkiNaDzien) : '—')
            }
          >
            <span className="pod-kwota__label">{t.pozRowTotal}</span>
            {razem === null ? (
              <span className="pod-kwota__value is-empty">—</span>
            ) : (
              <span className={`pod-kwota__value${razem >= 10_000_000 ? ' is-s' : razem >= 1_000_000 ? ' is-m' : ''}`}>
                {zl}
                <span className="pod-kwota__unit">zł</span>
              </span>
            )}
          </div>
          <div className="zeb-row__main">
            <span className="zeb-row__name">{etykieta(p)}</span>
            <span className="zeb-row__meta">
              <span>
                <Icon name="building" size={13} /> {p.adresNazwa || '—'}
                {lokal && ` · ${t.pozMetaFlat.replace('{lokal}', lokal)}`}
              </span>
              {(p.odKiedy || p.doKiedy) && (
                <span data-tip={t.pozRowPeriodTip}>
                  <Icon name="calendar" size={13} />{' '}
                  {p.odKiedy && p.doKiedy
                    ? t.pozRowPeriod.replace('{od}', miesiac(p.odKiedy)).replace('{do}', miesiac(p.doKiedy))
                    : p.doKiedy
                      ? t.pozRowCountedTo.replace('{do}', miesiac(p.doKiedy))
                      : t.pozRowSince.replace('{od}', miesiac(p.odKiedy))}
                </span>
              )}
              {p.naleznoscGlowna !== null && (
                <span>
                  <Icon name="coins" size={13} />{' '}
                  {t.pozRowDebt
                    .replace('{zal}', kwota(p.naleznoscGlowna))
                    .replace('{ods}', kwota(p.odsetki ?? 0))
                    .replace('{data}', p.odsetkiNaDzien ? dataLabel(p.odsetkiNaDzien) : '—')}
                </span>
              )}
              {sprawa && (
                <span>
                  <Icon name="scale" size={13} /> {sprawa}
                </span>
              )}
              <span>
                <Icon name="clock" size={13} />{' '}
                {p.ostatniePobranie
                  ? t.pozLastDownload.replace('{when}', formatStamp(p.ostatniePobranie, locale))
                  : t.pozChanged.replace('{when}', formatStamp(p.updatedAt, locale)).replace('{who}', p.updatedBy || '—')}
              </span>
            </span>
          </div>
          <div className="zeb-row__side">
            {p.status === 'przygotowanie' && (
              <span
                className={`status-badge ${p.gotowy === null ? 'status-neutral' : p.gotowy ? 'status-success' : 'status-pending'}`}
              >
                {p.gotowy === null ? t.pozStatusNoResult : p.gotowy ? t.pozStatusReady : t.pozStatusIncomplete}
              </span>
            )}
            <span className="poz-row__menu" onClick={stop} onKeyDown={stop}>
              <OverflowMenu
                label={`${t.pozStatusChange}: ${etykieta(p)}`}
                disabled={busyRow !== null}
                trigger={{
                  className: `status-badge ${st.badge} poz-status-trigger`,
                  content: (
                    <>
                      {st.label(t)}
                      <Icon name="chevron-down" size={12} />
                    </>
                  ),
                }}
                triggerTip={
                  p.statusZmiana
                    ? `${t.pozStatusSince
                        .replace('{status}', st.label(t))
                        .replace('{when}', formatStamp(p.statusZmiana.at, locale))} — ${t.pozStatusChangeHint}`
                    : t.pozStatusChangeHint
                }
                items={POZEW_STATUSY.map((s) => ({
                  icon: STATUS_WIDOK[s].icon,
                  label: STATUS_WIDOK[s].label(t),
                  checked: s === p.status,
                  onClick: () => void zmienStatus(p, s),
                }))}
              />
            </span>
            <span className="poz-row__menu" onClick={stop} onKeyDown={stop}>
              <OverflowMenu
                label={`${t.actions}: ${etykieta(p)}`}
                disabled={busyRow !== null}
                items={[
                  { icon: 'edit', label: t.edit, onClick: () => otworz(p) },
                  { icon: 'eye', label: t.pozPreview, onClick: () => void podgladWiersza(p), disabled: p.gotowy === null },
                  {
                    icon: 'download',
                    label: t.pozDownloadPdf,
                    onClick: () => void pobierzWiersza(p.id, 'pdf'),
                    disabled: !!powod,
                    title: powod,
                  },
                  {
                    icon: 'download',
                    label: t.pozDownloadDocx,
                    onClick: () => void pobierzWiersza(p.id, 'docx'),
                    disabled: !!powod,
                    title: powod,
                  },
                  { icon: 'copy', label: t.pozDuplicate, onClick: () => void duplikuj(p) },
                  { icon: 'trash', label: t.delete, onClick: () => void usun(p), danger: true },
                ]}
              />
            </span>
            <Icon name={busyRow === p.id ? 'loader' : 'chevron-right'} size={16} />
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="content-body">
      <div className="zad-head zeb-head">
        <div className="zeb-head__id">
          <div>
            <h2 className="page-hero__title">{t.pozTitle}</h2>
            <p className="page-hero__text">{t.pozHint}</p>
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
          <button type="button" className="button button-primary" onClick={() => navItem.open(NOWY, t.pozNew)}>
            <Icon name="plus" size={14} /> {t.pozAdd}
          </button>
        </div>
      </div>

      {stawki.stan === 'brakNbp' && (
        <div className="callout callout--warning">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">
            <strong>{t.pozRatesNbpDown}</strong> {t.pozRatesListHint}
          </div>
          <button type="button" className="button button-small button-secondary" onClick={() => void sprawdzStawki()}>
            <Icon name="refresh" size={13} /> {t.pozRatesRetry}
          </button>
        </div>
      )}

      {lista.length === 0 ? (
        <div className="zeb-empty">
          <span className="zeb-tab-empty__icon">
            <Icon name="scale" size={22} />
          </span>
          <strong>{t.pozEmptyTitle}</strong>
          <p>{t.pozEmptyText}</p>
          <button type="button" className="button button-primary" onClick={() => navItem.open(NOWY, t.pozNew)}>
            <Icon name="plus" size={14} /> {t.pozAdd}
          </button>
        </div>
      ) : (
        <>
          <div className="zeb-toolbar">
            <div className="ksieg-search">
              <Icon name="search" size={15} />
              <input type="text" placeholder={t.pozSearch} value={search} onChange={(e) => setSearch(e.target.value)} />
              {search.trim() && (
                <button type="button" onClick={() => setSearch('')} data-tip={t.close} aria-label={t.close}>
                  <Icon name="x" size={14} />
                </button>
              )}
            </div>
            <div className="zad-seg" role="group" aria-label={t.pozFilterLabel}>
              {filtry.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`zad-seg__btn${filtr === f.key ? ' is-active' : ''}${f.count === 0 ? ' is-empty' : ''}`}
                  aria-pressed={filtr === f.key}
                  onClick={() => setFiltr(f.key)}
                >
                  {f.key !== 'all' && <span className={`poz-status-dot poz-status-dot--${f.key}`} aria-hidden="true" />}
                  {f.label}
                  <span className="zad-seg__count">{f.count}</span>
                </button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="zeb-nomatch">
              <Icon name="search" size={18} /> {t.pozNoMatch}
            </div>
          ) : (
            <ul className="zeb-list">{visible.map(renderRow)}</ul>
          )}
        </>
      )}
      {podgladModal}
    </div>
  );
};

export default PozwySadowe;
