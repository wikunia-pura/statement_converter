import React, { useEffect, useState } from 'react';
import { PocztaUstawienia as Ustawienia } from '../../shared/poczta';
import { translations, Language } from '../translations';
import { FormField, FormRow, FormSection } from './FormSection';
import { useNotify } from './Notifications';
import { ipcErrorMessage } from '../ipcError';
import Icon from './Icon';

/**
 * Settings → Administracja → "Poczta przychodząca": whether THIS computer scans the shared mailbox for the
 * Poczta view (machine-local — the team's scan is one at a time, so any computer may be on), and the IMAP
 * server when it is not the SMTP one. The account itself is the SMTP one above; nothing is stored twice.
 */
const PocztaUstawienia: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const notify = useNotify();
  const [ustawienia, setUstawienia] = useState<Ustawienia | null>(null);
  const [wlaczone, setWlaczone] = useState(false);
  const [host, setHost] = useState('');
  const [port, setPort] = useState(993);
  const [zajety, setZajety] = useState(false);
  const [testuje, setTestuje] = useState(false);

  useEffect(() => {
    void window.electronAPI
      .pocztaGetSettings()
      .then((u) => {
        setUstawienia(u);
        setWlaczone(u.wlaczone);
        setHost(u.host);
        setPort(u.port);
      })
      .catch((err: unknown) => notify.error(ipcErrorMessage(err, t.errorUnexpected)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zapisz = async (next: { wlaczone: boolean; host: string; port: number }) => {
    setZajety(true);
    try {
      await window.electronAPI.pocztaSetSettings(next);
      notify.success(t.pocztaSettingsSaved);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected));
    } finally {
      setZajety(false);
    }
  };

  const sprawdz = async () => {
    setTestuje(true);
    try {
      // The test uses what is saved, so the typed values go in first.
      await window.electronAPI.pocztaSetSettings({ wlaczone, host: host.trim(), port });
      const wynik = await window.electronAPI.pocztaTest();
      if (wynik.ok) notify.success(t.pocztaSettingsTestOk.replace('{count}', String(wynik.liczba ?? 0)));
      else if (wynik.blad === 'smtp-missing') notify.error(t.pocztaSettingsNoAccount);
      else notify.error(t.pocztaSettingsTestFailed.replace('{error}', wynik.blad ?? ''));
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected));
    } finally {
      setTestuje(false);
    }
  };

  return (
    <FormSection collapsible defaultCollapsed icon="mail" title={t.pocztaSettingsTitle} description={t.pocztaSettingsDesc}>
      {ustawienia && !ustawienia.kontoZapisane && (
        <div className="callout callout--warning">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">{t.pocztaSettingsNoAccount}</div>
        </div>
      )}
      <label className="switch-row">
        <span className="switch-row__text">
          <span className="switch-row__label">{t.pocztaSettingsEnable}</span>
          <span className="switch-row__hint">{t.pocztaSettingsEnableHint}</span>
        </span>
        <span className="toggle-switch">
          <input
            type="checkbox"
            checked={wlaczone}
            disabled={zajety || !ustawienia}
            onChange={(e) => {
              setWlaczone(e.target.checked);
              void zapisz({ wlaczone: e.target.checked, host: host.trim(), port });
            }}
          />
          <span className="toggle-slider"></span>
        </span>
      </label>
      <FormRow>
        <FormField
          label={t.pocztaSettingsHost}
          htmlFor="poczta-host"
          hint={t.pocztaSettingsHostHint.replace('{host}', ustawienia?.hostDomyslny ?? '')}
        >
          <input
            id="poczta-host"
            type="text"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder={ustawienia?.hostDomyslny ?? ''}
          />
        </FormField>
        <FormField label={t.pocztaSettingsPort} htmlFor="poczta-port">
          <div className="form-inline form-inline--narrow">
            <input id="poczta-port" type="number" value={port} onChange={(e) => setPort(Number(e.target.value))} />
          </div>
        </FormField>
      </FormRow>
      <div className="section-actions">
        <button type="button" className="button button-secondary" onClick={() => void sprawdz()} disabled={testuje}>
          <Icon name={testuje ? 'loader' : 'mail'} size={14} className={testuje ? 'icon-spin' : undefined} />{' '}
          {testuje ? t.pocztaSettingsTesting : t.pocztaSettingsTest}
        </button>
        <button
          type="button"
          className="button button-success"
          onClick={() => void zapisz({ wlaczone, host: host.trim(), port })}
          disabled={zajety || !ustawienia}
        >
          <Icon name={zajety ? 'loader' : 'save'} size={14} className={zajety ? 'icon-spin' : undefined} /> {t.save}
        </button>
      </div>
    </FormSection>
  );
};

export default PocztaUstawienia;
