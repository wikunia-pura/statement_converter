import React, { useCallback, useEffect, useState } from 'react';
import { PocztaSkrzynkaOsobista, PocztaSkrzynkaOsobistaInput } from '../../shared/poczta';
import { Language, translations } from '../translations';
import { useNotify } from './Notifications';
import Icon from './Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from './Modal';
import { FormField, FormRow, FormSection, RequiredNote } from './FormSection';
import { ipcErrorMessage } from '../ipcError';

type Mode = { kind: 'closed' } | { kind: 'form'; konto: PocztaSkrzynkaOsobista | null } | { kind: 'remove'; konto: PocztaSkrzynkaOsobista };

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

/**
 * Settings → "Moje skrzynki pocztowe": the person's OWN mailboxes for the Poczta view (login and password
 * stay on THIS computer, nothing is shared). Added, edited, switched off and removed here — the Poczta view
 * only shows what is set up. Folded away until opened, like every section of the settings.
 */
const PocztaSkrzynkiOsobiste: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const notify = useNotify();
  const [skrzynki, setSkrzynki] = useState<PocztaSkrzynkaOsobista[] | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'closed' });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [nazwa, setNazwa] = useState('');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState(993);
  const [wlaczona, setWlaczona] = useState(true);
  const [blad, setBlad] = useState<string | null>(null);

  const when = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '';

  const load = useCallback(async () => {
    try {
      setSkrzynki((await window.electronAPI.pocztaGet()).skrzynkiOsobiste);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
    return window.electronAPI.onPocztaChanged(() => void load());
  }, [load]);

  const close = () => setMode({ kind: 'closed' });
  const summary = skrzynki === null ? undefined : skrzynki.length === 0 ? t.pocztaBoxesEmpty : skrzynki.map((k) => k.nazwa).join(', ');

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
      await load();
      close();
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
      await load();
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
      await load();
      close();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, ''));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <FormSection
            icon="mail"
            title={t.pocztaBoxesTitle}
            description={t.pocztaBoxesSectionDesc}
            collapsible
            defaultCollapsed
            collapsedSummary={summary}
          >
                  {skrzynki?.length === 0 ? (
                    <p className="poczta-ai__note">{t.pocztaBoxesEmpty}</p>
                  ) : (
                    <ul className="poczta-boxes">
                      {(skrzynki ?? []).map((k) => (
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
{mode.kind === 'form' &&
  (() => {
    const konto = mode.konto;
    return (
        <div className="modal-overlay" onClick={close}>
          <div className="modal modal--lg" onClick={(e) => e.stopPropagation()}>
            <ModalDismiss onClose={close} ariaLabel={t.close} />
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
              onCancel={() => close()}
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
  })()}
{mode.kind === 'remove' &&
  (() => {
    const konto = mode.konto;
    return (
        <div className="modal-overlay" onClick={close}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <ModalDismiss onClose={close} ariaLabel={t.close} />
            <ModalHeader icon="trash" title={t.pocztaBoxesRemoveTitle} subtitle={konto.adres} />
            <div className="modal-body">
              <div className="callout callout--warning" role="alert">
                <Icon name="alert-triangle" size={16} />
                <div className="callout__body">{fill(t.pocztaBoxesRemoveConfirm, { name: konto.nazwa })}</div>
              </div>
            </div>
            <ModalFooter
              onCancel={() => close()}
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
  })()}
    </>
  );
};

export default PocztaSkrzynkiOsobiste;
