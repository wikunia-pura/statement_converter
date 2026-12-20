import React, { useEffect, useState } from 'react';
import type { Przeglad, PrzegladTyp, PrzegladWiersz, PrzegladZalacznik } from '../../../shared/przeglady';
import { dzienPrzegladu } from '../../../shared/przeglady';
import { formatBytes } from '../../../shared/zadania';
import { formatDateTime } from '../../../shared/format';
import { translations, Language } from '../../translations';
import { ipcErrorMessage } from '../../ipcError';
import { useNotify } from '../Notifications';
import { FormField, FormSection } from '../FormSection';
import Icon from '../Icon';
import ScreenTitle from '../ScreenTitle';
import PrzegladModal from './PrzegladModal';
import { STATUS_WIDOK, cyklTekst, dni, dzienLabel, odmowaTekst, statusTekst } from './przegladyShared';

interface Props {
  language: Language;
  typ: PrzegladTyp;
  wiersz: PrzegladWiersz;
  /** The files of this community's inspections of the kind. */
  zalaczniki: PrzegladZalacznik[];
  wykonawcy: string[];
  /** Open the add form at once — the list's "Dodaj przegląd". */
  startAdding?: boolean;
  onStartHandled?: () => void;
  onBack: () => void;
  onChanged: () => Promise<void> | void;
}

/**
 * One community and one kind: where its deadline stands and why, the deadline
 * set by hand or the kind switched off for it, and every inspection recorded,
 * newest first, each with its files.
 */
const PrzegladScreen: React.FC<Props> = ({ language, typ, wiersz, zalaczniki, wykonawcy, startAdding, onStartHandled, onBack, onChanged }) => {
  const t = translations[language];
  const notify = useNotify();
  const [form, setForm] = useState<{ editing: Przeglad | null } | null>(startAdding ? { editing: null } : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reczny, setReczny] = useState(wiersz.ustawienia?.terminReczny ?? '');

  useEffect(() => {
    if (startAdding) onStartHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Another computer may have changed it; the box follows the saved value.
  useEffect(() => setReczny(wiersz.ustawienia?.terminReczny ?? ''), [wiersz.ustawienia?.terminReczny]);

  const nieDotyczy = wiersz.status === 'nie_dotyczy';
  const st = STATUS_WIDOK[wiersz.status];

  const zapiszUstawienia = async (dane: { nieDotyczy: boolean; terminReczny: string | null }, komunikat: string) => {
    setBusy('ustawienia');
    try {
      await window.electronAPI.przegladyWspolnota(typ.id, wiersz.adresId, dane);
      notify.success(komunikat);
      await onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przSaveError));
    } finally {
      setBusy(null);
    }
  };

  const ustawReczny = () => {
    const dzien = dzienPrzegladu(reczny);
    if (!dzien) {
      notify.error(t.przNextInvalid);
      return;
    }
    void zapiszUstawienia({ nieDotyczy, terminReczny: dzien }, t.przManualSaved);
  };

  const usunPrzeglad = async (p: Przeglad) => {
    const pliki = zalaczniki.filter((z) => z.przegladId === p.id).length;
    const pytanie = (pliki > 0 ? t.przDeleteConfirmFiles : t.przDeleteConfirm)
      .replace('{data}', dzienLabel(p.dataPrzegladu, language))
      .replace('{count}', String(pliki));
    if (!(await notify.confirm(pytanie, { danger: true, confirmLabel: t.delete }))) return;
    setBusy(`p${p.id}`);
    try {
      await window.electronAPI.przegladyUsun(p.id);
      notify.success(t.przDeleted);
      await onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przDeleteError));
    } finally {
      setBusy(null);
    }
  };

  const dodajPliki = async (p: Przeglad) => {
    setBusy(`p${p.id}`);
    try {
      const wynik = await window.electronAPI.przegladyZalacznikWybierz();
      if (!wynik) return;
      for (const o of wynik.odrzucone) notify.warning(`${o.nazwa}: ${odmowaTekst(o.error, t)}`);
      let dodane = 0;
      for (const plik of wynik.pliki) {
        const r = await window.electronAPI.przegladyZalacznikDodaj(plik.token, p.id);
        if (r.ok) dodane += 1;
        else notify.warning(`${plik.nazwa}: ${odmowaTekst(r.error, t)}`);
      }
      if (dodane > 0) notify.success(t.przFilesAdded.replace('{count}', String(dodane)));
      await onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przFileFailed));
    } finally {
      setBusy(null);
    }
  };

  const podglad = async (z: PrzegladZalacznik) => {
    setBusy(`z${z.id}`);
    try {
      if (!(await window.electronAPI.przegladyZalacznikPodglad(z.id))) notify.error(t.przFilePreviewError);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przFilePreviewError));
    } finally {
      setBusy(null);
    }
  };

  const pobierz = async (z: PrzegladZalacznik) => {
    setBusy(`z${z.id}`);
    try {
      const sciezka = await window.electronAPI.przegladyZalacznikPobierz(z.id);
      if (sciezka) notify.success(t.przFileSaved.replace('{file}', sciezka.split(/[\\/]/).pop() ?? sciezka), { file: sciezka });
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przFileFailed));
    } finally {
      setBusy(null);
    }
  };

  const usunPlik = async (z: PrzegladZalacznik) => {
    if (!(await notify.confirm(t.przFileDeleteConfirm.replace('{name}', z.nazwa), { danger: true, confirmLabel: t.delete }))) return;
    setBusy(`z${z.id}`);
    try {
      await window.electronAPI.przegladyZalacznikUsun(z.id);
      await onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przDeleteError));
    } finally {
      setBusy(null);
    }
  };

  /* ------------------------------- The deadline ------------------------------- */

  const terminCallout = () => {
    if (nieDotyczy) {
      return (
        <div className="callout callout--muted">
          <Icon name="ban" size={16} />
          <div className="callout__body">{t.przNaCallout}</div>
        </div>
      );
    }
    if (!wiersz.termin || wiersz.dni === null) {
      return (
        <div className="callout callout--warning">
          <Icon name="calendar" size={16} />
          <div className="callout__body">{wiersz.ostatni ? t.przNoDeadlineAfter : t.przNoDeadlineNever}</div>
        </div>
      );
    }
    const kiedy = dzienLabel(wiersz.termin, language);
    if (wiersz.status === 'po_terminie') {
      return (
        <div className="callout callout--danger">
          <Icon name="alert-circle" size={16} />
          <div className="callout__body">
            <strong>{t.przOverdueTitle.replace('{data}', kiedy)}</strong>{' '}
            {t.przOverdueText.replace('{dni}', dni(-wiersz.dni, language))}
          </div>
        </div>
      );
    }
    if (wiersz.status === 'wkrotce') {
      return (
        <div className="callout callout--warning">
          <Icon name="clock" size={16} />
          <div className="callout__body">
            <strong>{t.przSoonTitle.replace('{data}', kiedy)}</strong>{' '}
            {wiersz.dni === 0 ? t.przBadgeToday : t.przBadgeIn.replace('{dni}', dni(wiersz.dni, language))}
          </div>
        </div>
      );
    }
    return (
      <div className="callout callout--success">
        <Icon name="check-circle" size={16} />
        <div className="callout__body">
          <strong>{t.przOkTitle.replace('{data}', kiedy)}</strong>{' '}
          {t.przBadgeIn.replace('{dni}', dni(wiersz.dni, language))}
        </div>
      </div>
    );
  };

  const zrodlo =
    wiersz.zrodloTerminu === 'reczny'
      ? t.przSourceManual
      : wiersz.zrodloTerminu === 'przeglad' && wiersz.ostatni
        ? t.przSourceInspection.replace('{data}', dzienLabel(wiersz.ostatni.dataPrzegladu, language))
        : null;

  /* ------------------------------- One inspection ------------------------------- */

  const renderPrzeglad = (p: Przeglad, i: number) => {
    const pliki = zalaczniki.filter((z) => z.przegladId === p.id);
    const zajety = busy !== null;
    return (
      <li key={p.id} className={`prz-hist${i === 0 ? ' is-latest' : ''}`}>
        <div className="prz-hist__head">
          <div className="prz-hist__id">
            <span className="prz-hist__title">
              {t.przHistTitle.replace('{data}', dzienLabel(p.dataPrzegladu, language))}
              {i === 0 && <span className="status-badge status-accent">{t.przHistLatest}</span>}
            </span>
            <span className="zeb-row__meta">
              <span>
                <Icon name="calendar" size={13} />{' '}
                {p.terminNastepnego ? t.przHistNext.replace('{data}', dzienLabel(p.terminNastepnego, language)) : t.przHistNoNext}
              </span>
              {p.wykonawca && (
                <span>
                  <Icon name="briefcase" size={13} /> {p.wykonawca}
                </span>
              )}
              <span data-tip={t.przHistChanged.replace('{who}', p.zmienionyBy || '—').replace('{when}', formatDateTime(p.zmienionyAt, language))}>
                <Icon name="clock" size={13} /> {t.przHistAdded.replace('{who}', p.dodanyBy || '—').replace('{when}', formatDateTime(p.dodanyAt, language))}
              </span>
            </span>
          </div>
          <div className="row-actions">
            <button type="button" className="button button-small button-secondary" onClick={() => void dodajPliki(p)} disabled={zajety}>
              <Icon name={busy === `p${p.id}` ? 'loader' : 'paperclip'} size={13} /> {t.przFileAdd}
            </button>
            <button type="button" className="button button-small button-secondary" onClick={() => setForm({ editing: p })} disabled={zajety}>
              <Icon name="edit" size={13} /> {t.edit}
            </button>
            <button
              type="button"
              className="button button-ghost button-icon icon-danger"
              onClick={() => void usunPrzeglad(p)}
              disabled={zajety}
              data-tip={t.delete}
              aria-label={`${t.delete}: ${dzienLabel(p.dataPrzegladu, language)}`}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        </div>
        {p.opis && <p className="prz-hist__desc">{p.opis}</p>}
        {pliki.length > 0 && (
          <ul className="record-list prz-hist__files">
            {pliki.map((z) => (
              <li key={z.id} className="record-row">
                <span className="record-row__icon" aria-hidden="true">
                  <Icon name={/\.(png|jpe?g)$/i.test(z.nazwa) ? 'image' : 'file-text'} size={15} />
                </span>
                <div className="record-row__main">
                  <div className="record-row__title">{z.nazwa}</div>
                  <div
                    className="record-row__meta"
                    data-tip={t.przFileAddedBy.replace('{who}', z.dodanyBy || '—').replace('{when}', formatDateTime(z.dodanyAt, language))}
                  >
                    {formatBytes(z.rozmiar)}
                  </div>
                </div>
                <div className="row-actions">
                  <button type="button" className="button button-small button-secondary" onClick={() => void podglad(z)} disabled={zajety}>
                    <Icon name={busy === `z${z.id}` ? 'loader' : 'eye'} size={13} /> {t.przFilePreview}
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-icon"
                    onClick={() => void pobierz(z)}
                    disabled={zajety}
                    data-tip={t.przFileDownload}
                    aria-label={`${t.przFileDownload}: ${z.nazwa}`}
                  >
                    <Icon name="download" size={15} />
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-icon icon-danger"
                    onClick={() => void usunPlik(z)}
                    disabled={zajety}
                    data-tip={t.delete}
                    aria-label={`${t.delete}: ${z.nazwa}`}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <>
      <div className="zeb-screen-head">
        <div className="zeb-screen-head__row">
          <ScreenTitle
            backLabel={t.przBack.replace('{typ}', typ.nazwa)}
            crumb={`${t.przTitle} · ${typ.nazwa}`}
            onBack={onBack}
            title={wiersz.adresNazwa}
            meta={
              <>
                <span className={`status-badge ${st.badge}`}>{statusTekst(wiersz, t, language)}</span>
                {wiersz.termin && (
                  <span>
                    <Icon name="calendar" size={13} /> {t.przMetaDeadline.replace('{data}', dzienLabel(wiersz.termin, language))}
                  </span>
                )}
                <span>
                  <Icon name="refresh" size={13} /> {cyklTekst(typ, t)}
                </span>
              </>
            }
          />
          <div className="pod-head-actions">
            <button type="button" className="button button-small button-primary" onClick={() => setForm({ editing: null })} disabled={busy !== null}>
              <Icon name="plus" size={13} /> {t.przAdd}
            </button>
          </div>
        </div>
      </div>

      <div className="content-body">
        <div className="page-form">
          <FormSection icon="calendar" title={t.przSectionDeadline} description={zrodlo ?? undefined}>
            {terminCallout()}
            {!nieDotyczy && (
              <FormField label={t.przManualLabel} htmlFor="prz-manual" hint={t.przManualHint}>
                <div className="form-inline">
                  <input
                    id="prz-manual"
                    type="date"
                    value={reczny}
                    max="2999-12-31"
                    onChange={(e) => setReczny(e.target.value)}
                    disabled={busy !== null}
                  />
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={ustawReczny}
                    disabled={busy !== null || !reczny || reczny === (wiersz.ustawienia?.terminReczny ?? '')}
                  >
                    <Icon name="save" size={14} /> {t.przManualSet}
                  </button>
                  {wiersz.ustawienia?.terminReczny && (
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={() => void zapiszUstawienia({ nieDotyczy, terminReczny: null }, t.przManualCleared)}
                      disabled={busy !== null}
                    >
                      <Icon name="undo" size={14} /> {t.przManualClear}
                    </button>
                  )}
                </div>
              </FormField>
            )}
            <label className="switch-row">
              <span className="switch-row__text">
                <span className="switch-row__label">{t.przNaLabel.replace('{typ}', typ.nazwa)}</span>
                <span className="switch-row__hint">{t.przNaHint}</span>
              </span>
              <span className="toggle-switch">
                <input
                  type="checkbox"
                  checked={nieDotyczy}
                  disabled={busy !== null}
                  onChange={(e) =>
                    void zapiszUstawienia(
                      { nieDotyczy: e.target.checked, terminReczny: wiersz.ustawienia?.terminReczny ?? null },
                      e.target.checked ? t.przNaSet : t.przNaCleared,
                    )
                  }
                />
                <span className="toggle-slider"></span>
              </span>
            </label>
          </FormSection>

          <FormSection
            icon="history"
            title={t.przSectionHistory}
            description={t.przSectionHistoryDesc}
            badge={wiersz.historia.length > 0 ? <span className="status-badge status-neutral">{wiersz.historia.length}</span> : undefined}
          >
            {wiersz.historia.length > 0 ? (
              <ul className="prz-hist-list">{wiersz.historia.map(renderPrzeglad)}</ul>
            ) : (
              <div className="form-empty">
                <Icon name="clipboard" size={16} />
                {t.przHistEmpty}
              </div>
            )}
          </FormSection>
        </div>
      </div>

      {form && (
        <PrzegladModal
          language={language}
          typ={typ}
          adresId={wiersz.adresId}
          adresNazwa={wiersz.adresNazwa}
          editing={form.editing}
          wykonawcy={wykonawcy}
          onCancel={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            void onChanged();
          }}
        />
      )}
    </>
  );
};

export default PrzegladScreen;
