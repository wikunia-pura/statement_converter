import React, { useMemo } from 'react';
import {
  PRZEGLAD_STATUSY,
  PrzegladStatus,
  PrzegladTyp,
  PrzegladWiersz,
  licznikiStatusow,
  pasujeDoSzukania,
  sortWiersze,
} from '../../../shared/przeglady';
import { translations, Language } from '../../translations';
import { reloadFromServer } from '../../dataCache';
import Icon from '../Icon';
import OverflowMenu from '../OverflowMenu';
import { STATUS_WIDOK, cyklTekst, dni, dzienLabel, kafelekDnia, statusTekst } from './przegladyShared';

export type Filtr = 'all' | PrzegladStatus;
export type Sortowanie = 'termin' | 'nazwa';

/** What the list remembers per kind while the user walks into a community and back. */
export interface ListaWidok {
  search: string;
  filtr: Filtr;
  sort: Sortowanie;
}

export const LISTA_POCZATKOWA: ListaWidok = { search: '', filtr: 'all', sort: 'termin' };

interface Props {
  language: Language;
  typ: PrzegladTyp;
  wiersze: PrzegladWiersz[];
  /** How many files each community's inspections of this kind carry. */
  plikiAdresu: Map<number, number>;
  widok: ListaWidok;
  onWidok: (w: ListaWidok) => void;
  busyAdres: number | null;
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
  onOpen: (w: PrzegladWiersz, dodaj?: boolean) => void;
  onNieDotyczy: (w: PrzegladWiersz, nieDotyczy: boolean) => void;
  onEditTyp: () => void;
}

/**
 * One kind's tab: every community, the most urgent first — overdue at the top,
 * then the ones due soon, then the rest by date; those with nothing known
 * after them, and the ones the kind does not apply to at the bottom.
 */
const PrzegladyLista: React.FC<Props> = ({
  language,
  typ,
  wiersze,
  plikiAdresu,
  widok,
  onWidok,
  busyAdres,
  isRefreshing,
  onRefresh,
  onOpen,
  onNieDotyczy,
  onEditTyp,
}) => {
  const t = translations[language];
  const liczniki = useMemo(() => licznikiStatusow(wiersze), [wiersze]);
  const widoczne = useMemo(
    () =>
      sortWiersze(
        wiersze.filter((w) => (widok.filtr === 'all' || w.status === widok.filtr) && pasujeDoSzukania(w, widok.search)),
        widok.sort,
      ),
    [wiersze, widok],
  );

  const filtry: { key: Filtr; label: string; count: number }[] = [
    { key: 'all', label: t.przFilterAll, count: wiersze.length },
    ...PRZEGLAD_STATUSY.map((s) => ({ key: s, label: STATUS_WIDOK[s].label(t), count: liczniki[s] })),
  ];

  const renderRow = (w: PrzegladWiersz) => {
    const st = STATUS_WIDOK[w.status];
    const pliki = plikiAdresu.get(w.adresId) ?? 0;
    const kafelek = w.termin ? kafelekDnia(w.termin, language) : null;
    const stop = (e: React.SyntheticEvent) => e.stopPropagation();
    return (
      <li key={w.adresId}>
        <div
          className={`zeb-row prz-row prz-row--${w.status}`}
          role="button"
          tabIndex={0}
          onClick={() => onOpen(w)}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onOpen(w);
            }
          }}
        >
          <div
            className={`zeb-date prz-date${kafelek ? '' : ' is-empty'}`}
            data-tip={w.termin ? t.przMetaDeadline.replace('{data}', dzienLabel(w.termin, language)) : undefined}
          >
            {kafelek ? (
              <>
                <span className="zeb-date__day">{kafelek.day}</span>
                <span className="zeb-date__month">{kafelek.month}</span>
              </>
            ) : (
              <span className="zeb-date__none">{w.status === 'nie_dotyczy' ? t.przStatusNa : t.przNoDeadlineShort}</span>
            )}
          </div>
          <div className="zeb-row__main">
            <span className="zeb-row__name">{w.adresNazwa}</span>
            <span className="zeb-row__meta">
              <span>
                <Icon name="clipboard" size={13} />{' '}
                {w.ostatni ? t.przRowLast.replace('{data}', dzienLabel(w.ostatni.dataPrzegladu, language)) : t.przRowNever}
                {w.ostatni?.wykonawca && ` · ${w.ostatni.wykonawca}`}
              </span>
              {w.zrodloTerminu === 'reczny' && (
                <span data-tip={t.przSourceManualTip}>
                  <Icon name="edit" size={13} /> {t.przRowManual}
                </span>
              )}
              {pliki > 0 && (
                <span>
                  <Icon name="paperclip" size={13} /> {t.przRowFiles.replace('{count}', String(pliki))}
                </span>
              )}
            </span>
          </div>
          <div className="zeb-row__side">
            <span className={`status-badge ${st.badge}`}>{statusTekst(w, t, language)}</span>
            <span className="prz-row__menu" onClick={stop} onKeyDown={stop}>
              <OverflowMenu
                label={`${t.actions}: ${w.adresNazwa}`}
                disabled={busyAdres !== null}
                items={[
                  { icon: 'plus', label: t.przAdd, onClick: () => onOpen(w, true) },
                  { icon: 'edit', label: t.przOpen, onClick: () => onOpen(w) },
                  w.status === 'nie_dotyczy'
                    ? { icon: 'undo', label: t.przNaRestore, onClick: () => onNieDotyczy(w, false) }
                    : { icon: 'ban', label: t.przNaMark, onClick: () => onNieDotyczy(w, true) },
                ]}
              />
            </span>
            <Icon name={busyAdres === w.adresId ? 'loader' : 'chevron-right'} size={16} />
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
            <h2 className="page-hero__title">{typ.nazwa}</h2>
            <p className="page-hero__text">{typ.opis || t.przHint}</p>
            <div className="zeb-row__meta prz-head__meta">
              <span>
                <Icon name="refresh" size={13} /> {cyklTekst(typ, t)}
              </span>
              <span>
                <Icon name="bell" size={13} /> {t.przWarnMeta.replace('{dni}', dni(typ.dniOstrzezenia, language))}
              </span>
            </div>
          </div>
        </div>
        <div className="zeb-head__actions">
          <button
            type="button"
            className="ksieg-nav-arrow"
            onClick={() => void reloadFromServer(onRefresh)}
            disabled={isRefreshing}
            data-tip={t.zebraniaRefresh}
            aria-label={t.zebraniaRefresh}
          >
            <Icon name="refresh" size={16} />
          </button>
          <button type="button" className="button button-secondary" onClick={onEditTyp}>
            <Icon name="settings" size={14} /> {t.przTypEdit}
          </button>
        </div>
      </div>

      {liczniki.po_terminie > 0 && (
        <div className="callout callout--danger">
          <Icon name="alert-circle" size={16} />
          <div className="callout__body">
            {t.przOverdueSummary.replace('{count}', String(liczniki.po_terminie))}
            {liczniki.wkrotce > 0 && ` ${t.przSoonSummary.replace('{count}', String(liczniki.wkrotce))}`}
          </div>
          {widok.filtr !== 'po_terminie' && (
            <button type="button" className="button button-small button-secondary" onClick={() => onWidok({ ...widok, filtr: 'po_terminie' })}>
              {t.przShowOverdue}
            </button>
          )}
        </div>
      )}
      {liczniki.po_terminie === 0 && liczniki.wkrotce > 0 && (
        <div className="callout callout--warning">
          <Icon name="clock" size={16} />
          <div className="callout__body">{t.przSoonOnly.replace('{count}', String(liczniki.wkrotce))}</div>
          {widok.filtr !== 'wkrotce' && (
            <button type="button" className="button button-small button-secondary" onClick={() => onWidok({ ...widok, filtr: 'wkrotce' })}>
              {t.przShowSoon}
            </button>
          )}
        </div>
      )}

      {wiersze.length === 0 ? (
        <div className="zeb-empty">
          <span className="zeb-tab-empty__icon">
            <Icon name="building" size={22} />
          </span>
          <strong>{t.przNoAdresyTitle}</strong>
          <p>{t.przNoAdresyText}</p>
        </div>
      ) : (
        <>
          <div className="zeb-toolbar zeb-toolbar--split">
            <div className="zeb-toolbar__row">
              <div className="ksieg-search">
                <Icon name="search" size={15} />
                <input
                  type="text"
                  placeholder={t.przSearch}
                  value={widok.search}
                  onChange={(e) => onWidok({ ...widok, search: e.target.value })}
                />
                {widok.search.trim() && (
                  <button type="button" onClick={() => onWidok({ ...widok, search: '' })} data-tip={t.close} aria-label={t.close}>
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>
              <div className="zad-seg" role="group" aria-label={t.przSortLabel}>
                {(['termin', 'nazwa'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`zad-seg__btn${widok.sort === s ? ' is-active' : ''}`}
                    aria-pressed={widok.sort === s}
                    onClick={() => onWidok({ ...widok, sort: s })}
                  >
                    <Icon name={s === 'termin' ? 'calendar' : 'align-left'} size={13} />
                    {s === 'termin' ? t.przSortDeadline : t.przSortName}
                  </button>
                ))}
              </div>
            </div>
            <div className="zeb-toolbar__row">
              <div className="zad-seg" role="group" aria-label={t.przFilterLabel}>
                {filtry.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={`zad-seg__btn${widok.filtr === f.key ? ' is-active' : ''}${f.count === 0 ? ' is-empty' : ''}`}
                    aria-pressed={widok.filtr === f.key}
                    onClick={() => onWidok({ ...widok, filtr: f.key })}
                  >
                    {f.key !== 'all' && <span className={`prz-dot prz-dot--${f.key}`} aria-hidden="true" />}
                    {f.label}
                    <span className="zad-seg__count">{f.count}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {widoczne.length === 0 ? (
            <div className="zeb-nomatch">
              <Icon name="search" size={18} /> {t.przNoMatch}
            </div>
          ) : (
            <ul className="zeb-list">{widoczne.map(renderRow)}</ul>
          )}
        </>
      )}
    </div>
  );
};

export default PrzegladyLista;
