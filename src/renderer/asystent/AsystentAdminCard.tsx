import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ASYSTENT_MODELE } from '../../shared/asystent/modele';
import { MAX_POPRAWIONYCH, type AsystentAdminStan, type AsystentDoPoprawy } from '../../shared/asystent/typy';
import { formatDateTime } from '../../shared/format';
import { FormField, FormSection } from '../components/FormSection';
import Icon from '../components/Icon';
import Loader from '../components/Loader';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import { useNotify } from '../components/Notifications';
import Select from '../components/Select';
import TableScroll from '../components/TableScroll';
import { ipcErrorMessage } from '../ipcError';
import { translations, Language } from '../translations';
import TrescMarkdown from './TrescMarkdown';

/** How many "do poprawy" answers show before "Pokaż więcej". */
const NA_STRONE = 10;

const usd = (v: number, locale: string) =>
  v.toLocaleString(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Why the answer is on the list: rated 👎, "I don't know", or both. */
const Powody: React.FC<{ wpis: AsystentDoPoprawy; language: Language }> = ({ wpis, language }) => (
  <>
    {wpis.ocena === -1 && <span className="asy-admin-fix__badge is-bad">👎</span>}
    {wpis.nieWiem && <span className="asy-admin-fix__badge">{translations[language].asyAdminNieWiem}</span>}
  </>
);

/** One row: the answer (opens it in full) and, beside it, the mark — "Poprawione", or "Przywróć" on a fixed one. */
const DoPoprawy: React.FC<{
  wpis: AsystentDoPoprawy;
  language: Language;
  locale: string;
  busy: boolean;
  onOpen: () => void;
  onOznacz: () => void;
}> = ({ wpis, language, locale, busy, onOpen, onOznacz }) => (
  <li className="asy-admin-fix-row">
    <button type="button" className="asy-admin-fix" onClick={onOpen} aria-haspopup="dialog">
      <Powody wpis={wpis} language={language} />
      <span className="asy-admin-fix__q">{wpis.pytanie || '—'}</span>
      <span className="asy-admin-fix__meta">
        {wpis.autorEmail} · {new Date(wpis.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
      </span>
      <Icon name="chevron-right" size={14} />
    </button>
    <button
      type="button"
      className="button button-small button-subtle"
      onClick={onOznacz}
      disabled={busy}
      data-tip={wpis.poprawioneAt ? undefined : translations[language].asyAdminPoprawioneHint}
    >
      <Icon name={wpis.poprawioneAt ? 'undo' : 'check'} size={13} />{' '}
      {wpis.poprawioneAt ? translations[language].asyAdminPrzywroc : translations[language].asyAdminPoprawione}
    </button>
  </li>
);

/** One answer to look at, in full: the question, what the person said was wrong, and the answer as the chat showed it. */
const DoPoprawyModal: React.FC<{
  wpis: AsystentDoPoprawy;
  language: Language;
  busy: boolean;
  onClose: () => void;
  onOznacz: () => void;
}> = ({ wpis, language, busy, onClose, onOznacz }) => {
  const t = translations[language];
  // On the body: the card's section is a size container, which would hold a fixed overlay inside it.
  return createPortal(
    <div
      className="modal-overlay"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="modal modal--lg" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} ariaLabel={t.close} />
        <ModalHeader
          icon="bot"
          title={t.asyAdminFixTytul}
          subtitle={
            <span className="asy-admin-fix-modal__meta">
              <Powody wpis={wpis} language={language} />
              {[wpis.autorEmail, formatDateTime(wpis.createdAt, language)].filter(Boolean).join(' · ')}
            </span>
          }
        />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="message-square" title={t.asyAdminPytanie}>
            <div className="asy-admin-fix-modal__text">{wpis.pytanie || '—'}</div>
          </FormSection>
          {wpis.ocenaKomentarz && (
            <FormSection icon="alert-circle" title={t.asyAdminKomentarz}>
              <div className="asy-admin-fix-modal__text">{wpis.ocenaKomentarz}</div>
            </FormSection>
          )}
          <FormSection icon="bot" title={t.asyAdminOdpowiedz}>
            <TrescMarkdown tekst={wpis.odpowiedz || '—'} />
          </FormSection>
        </div>
        <ModalFooter
          onCancel={onClose}
          cancelLabel={t.close}
          onSubmit={onOznacz}
          submitLabel={wpis.poprawioneAt ? t.asyAdminPrzywroc : t.asyAdminPoprawione}
          submitIcon={wpis.poprawioneAt ? 'undo' : 'check'}
          busy={busy}
          note={
            wpis.poprawioneAt
              ? t.asyAdminPoprawioneKto
                  .replace('{date}', formatDateTime(wpis.poprawioneAt, language))
                  .replace('{who}', wpis.poprawioneBy || '—')
              : undefined
          }
        />
      </div>
    </div>,
    document.body,
  );
};

/**
 * Settings → Administration → Asystent AI: the assistant's model and the
 * office's monthly limit (shared by every desk), what this month has cost so
 * far and by whom, and the answers to look at — the 👎 ones and the "I don't
 * know"s — for fixing the knowledge base. Whole conversations are not shown.
 */
const AsystentAdminCard: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const notify = useNotify();
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const [stan, setStan] = useState<AsystentAdminStan | null>(null);
  const [blad, setBlad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState('');
  const [ileWidac, setIleWidac] = useState(NA_STRONE);
  /** The "do poprawy" answer opened in full. */
  const [wybrany, setWybrany] = useState<AsystentDoPoprawy | null>(null);
  /** The ones already marked as fixed, under the list. */
  const [widacPoprawione, setWidacPoprawione] = useState(false);

  /** Reads the state again; false when it failed (the error is shown in the card). */
  const odswiez = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    try {
      const s = await window.electronAPI.asystentAdminStan();
      setStan(s);
      setLimit(String(s.ustawienia.limitUsd));
      setBlad(null);
      return true;
    } catch (err) {
      setBlad(ipcErrorMessage(err, t.asyBlad));
      return false;
    } finally {
      setBusy(false);
    }
  }, [t.asyBlad]);

  useEffect(() => {
    void odswiez();
  }, [odswiez]);

  const zapisz = async (zmiana: { limitUsd?: number; model?: string }) => {
    setBusy(true);
    try {
      await window.electronAPI.asystentUstaw(zmiana);
      // The write landed, but the card shows the old values until the state is read again — say so
      // instead of announcing a success next to stale numbers.
      if (await odswiez()) notify.success(t.asyAdminZapisano);
      else notify.error(t.asyBlad);
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.asyBlad));
    } finally {
      setBusy(false);
    }
  };

  /** "Poprawione" on an open answer, "Przywróć" on a fixed one. */
  const oznacz = async (wpis: AsystentDoPoprawy) => {
    const poprawione = !wpis.poprawioneAt;
    setBusy(true);
    try {
      await window.electronAPI.asystentPoprawione(wpis.wiadomoscId, poprawione);
      setWybrany(null);
      if (await odswiez()) notify.success(poprawione ? t.asyAdminOznaczono : t.asyAdminPrzywrocono);
      else notify.error(t.asyBlad);
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.asyBlad));
    } finally {
      setBusy(false);
    }
  };

  const limitLiczba = Number(limit.replace(',', '.'));
  const limitPoprawny = limit.trim() !== '' && Number.isFinite(limitLiczba) && limitLiczba >= 0;
  const procent =
    stan && stan.limit.limitUsd > 0 ? Math.min(100, Math.round((stan.limit.wydanoUsd / stan.limit.limitUsd) * 100)) : 0;

  return (
    <FormSection
      collapsible
      defaultCollapsed
      icon="bot"
      title={t.asyAdminTytul}
      description={t.asyAdminOpis}
      aside={
        <div className="form-section__actions">
          <button type="button" className="button button-small button-subtle" onClick={() => void odswiez()} disabled={busy}>
            <Icon name="refresh" size={13} className={busy ? 'icon-spin' : undefined} /> {t.asyAdminOdswiez}
          </button>
        </div>
      }
    >
      {!stan && busy ? (
        <Loader inline label={t.asyAdminTytul} />
      ) : !stan ? (
        <div className="callout callout--muted">
          <Icon name="alert-circle" size={16} />
          <div className="callout__body">{blad ?? t.asyBlad}</div>
        </div>
      ) : (
        <>
          <div className="asy-admin-row">
            <FormField label={t.asyAdminModel} hint={t.asyAdminModelHint}>
              <Select
                value={stan.ustawienia.model}
                onChange={(model) => void zapisz({ model })}
                options={ASYSTENT_MODELE.map((m) => ({ value: m.id, label: m.label }))}
                ariaLabel={t.asyAdminModel}
                className="settings-control"
                disabled={busy}
              />
            </FormField>
            <FormField label={t.asyAdminLimit} htmlFor="asy-limit" hint={t.asyAdminLimitHint}>
              <div className="form-inline form-inline--narrow">
                <input
                  id="asy-limit"
                  type="text"
                  inputMode="decimal"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !busy && limitPoprawny && limitLiczba !== stan.ustawienia.limitUsd) {
                      void zapisz({ limitUsd: limitLiczba });
                    }
                  }}
                />
                <button
                  type="button"
                  className="button button-small button-secondary"
                  disabled={busy || !limitPoprawny || limitLiczba === stan.ustawienia.limitUsd}
                  onClick={() => void zapisz({ limitUsd: limitLiczba })}
                >
                  {t.asyAdminZapisz}
                </button>
              </div>
            </FormField>
          </div>

          <div className="archiwum-usage">
            <div className="archiwum-usage__label">
              {t.asyAdminZuzycie
                .replace('{month}', stan.limit.miesiac)
                .replace('{spent}', usd(stan.limit.wydanoUsd, locale))
                .replace('{limit}', usd(stan.limit.limitUsd, locale))
                .replace('{percent}', String(procent))}
            </div>
            <div
              className={`archiwum-usage__bar${procent >= 80 ? ' archiwum-usage__bar--high' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={procent}
            >
              <span style={{ width: `${procent}%` }} />
            </div>
          </div>
          {stan.limit.wyczerpany && (
            <div className="callout callout--warning">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">{t.asyAdminWyczerpany}</div>
            </div>
          )}

          {stan.wgKonta.length > 0 && (
            <TableScroll className="asy-admin-table-wrap">
            <table className="asy-admin-table">
              <thead>
                <tr>
                  <th>{t.asyAdminKonto}</th>
                  <th className="num">{t.asyAdminOdpowiedzi}</th>
                  <th className="num">{t.asyAdminKoszt}</th>
                </tr>
              </thead>
              <tbody>
                {stan.wgKonta.map((k) => (
                  <tr key={k.email}>
                    <td>{k.email}</td>
                    <td className="num">{k.odpowiedzi}</td>
                    <td className="num">{usd(k.kosztUsd, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </TableScroll>
          )}

          <div className="asy-admin-fixes">
            <strong>{t.asyAdminDoPoprawy}</strong>
            <span className="asy-admin-fixes__hint">{t.asyAdminDoPoprawyHint}</span>
            {stan.doPoprawy.length === 0 ? (
              <div className="asy-muted">{t.asyAdminBrakDoPoprawy}</div>
            ) : (
              <>
                <ul>
                  {stan.doPoprawy.slice(0, ileWidac).map((w) => (
                    <DoPoprawy
                      key={w.wiadomoscId}
                      wpis={w}
                      language={language}
                      locale={locale}
                      busy={busy}
                      onOpen={() => setWybrany(w)}
                      onOznacz={() => void oznacz(w)}
                    />
                  ))}
                </ul>
                {stan.doPoprawy.length > ileWidac && (
                  <button
                    type="button"
                    className="button button-small button-subtle"
                    onClick={() => setIleWidac((n) => n + NA_STRONE)}
                  >
                    {t.asyAdminPokazWiecej.replace('{count}', String(stan.doPoprawy.length - ileWidac))}
                  </button>
                )}
              </>
            )}
            {stan.poprawione.length > 0 && (
              <>
                <button
                  type="button"
                  className="button button-small button-subtle asy-admin-fixes__toggle"
                  aria-expanded={widacPoprawione}
                  onClick={() => setWidacPoprawione((v) => !v)}
                >
                  <Icon name={widacPoprawione ? 'chevron-down' : 'chevron-right'} size={13} />{' '}
                  {(widacPoprawione ? t.asyAdminUkryjPoprawione : t.asyAdminPokazPoprawione).replace(
                    '{count}',
                    // The list is cut at the limit; the number says so.
                    `${stan.poprawione.length}${stan.poprawione.length >= MAX_POPRAWIONYCH ? '+' : ''}`,
                  )}
                </button>
                {widacPoprawione && (
                  <ul className="asy-admin-fixes__done">
                    {stan.poprawione.map((w) => (
                      <DoPoprawy
                        key={w.wiadomoscId}
                        wpis={w}
                        language={language}
                        locale={locale}
                        busy={busy}
                        onOpen={() => setWybrany(w)}
                        onOznacz={() => void oznacz(w)}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          {wybrany && (
            <DoPoprawyModal
              wpis={wybrany}
              language={language}
              busy={busy}
              onClose={() => setWybrany(null)}
              onOznacz={() => void oznacz(wybrany)}
            />
          )}
        </>
      )}
    </FormSection>
  );
};

export default AsystentAdminCard;
