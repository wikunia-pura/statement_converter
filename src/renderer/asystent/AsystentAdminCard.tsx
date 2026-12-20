import React, { useCallback, useEffect, useState } from 'react';
import { ASYSTENT_MODELE } from '../../shared/asystent/modele';
import type { AsystentAdminStan, AsystentDoPoprawy } from '../../shared/asystent/typy';
import { FormField, FormSection } from '../components/FormSection';
import Icon from '../components/Icon';
import Loader from '../components/Loader';
import { useNotify } from '../components/Notifications';
import Select from '../components/Select';
import TableScroll from '../components/TableScroll';
import { ipcErrorMessage } from '../ipcError';
import { translations, Language } from '../translations';

/** How many "do poprawy" answers show before "Pokaż więcej". */
const NA_STRONE = 10;

const usd = (v: number, locale: string) =>
  v.toLocaleString(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

const DoPoprawy: React.FC<{ wpis: AsystentDoPoprawy; language: Language; locale: string }> = ({ wpis, language, locale }) => {
  const t = translations[language];
  const [otwarty, setOtwarty] = useState(false);
  return (
    <li className={`asy-admin-fix${otwarty ? ' is-open' : ''}`}>
      <button type="button" className="asy-admin-fix__head" onClick={() => setOtwarty((o) => !o)} aria-expanded={otwarty}>
        <span className={`asy-admin-fix__badge${wpis.ocena === -1 ? ' is-bad' : ''}`}>
          {wpis.ocena === -1 ? '👎' : t.asyAdminNieWiem}
        </span>
        <span className="asy-admin-fix__q">{wpis.pytanie || '—'}</span>
        <span className="asy-admin-fix__meta">
          {wpis.autorEmail} · {new Date(wpis.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
        </span>
        <Icon name={otwarty ? 'chevron-down' : 'chevron-right'} size={14} />
      </button>
      {otwarty && (
        <div className="asy-admin-fix__body">
          {wpis.ocenaKomentarz && (
            <p className="asy-admin-fix__comment">
              <strong>{t.asyAdminKomentarz}:</strong> {wpis.ocenaKomentarz}
            </p>
          )}
          <p className="asy-admin-fix__label">{t.asyAdminOdpowiedz}</p>
          <pre className="asy-admin-fix__answer">{wpis.odpowiedz}</pre>
        </div>
      )}
    </li>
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
                    <DoPoprawy key={w.wiadomoscId} wpis={w} language={language} locale={locale} />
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
          </div>
        </>
      )}
    </FormSection>
  );
};

export default AsystentAdminCard;
