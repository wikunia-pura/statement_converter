import React, { useCallback, useEffect, useState } from 'react';
import { PULPIT_DNI_MAX, type PulpitUstawienia } from '../../shared/pulpit';
import { FormField, FormSection } from '../components/FormSection';
import Icon from '../components/Icon';
import Loader from '../components/Loader';
import { useNotify } from '../components/Notifications';
import { ipcErrorMessage } from '../ipcError';
import { translations, Language } from '../translations';
import './pulpit.css';

const poprawne = (v: string) => /^\d+$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= PULPIT_DNI_MAX;

/**
 * Settings → Administration → Pulpit: after how many days in "To do" / "In
 * progress" a task counts as stuck. One row for the whole team.
 */
const PulpitAdminCard: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const notify = useNotify();
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const [stan, setStan] = useState<PulpitUstawienia | null>(null);
  const [blad, setBlad] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [todo, setTodo] = useState('');
  const [inProgress, setInProgress] = useState('');

  const pokaz = (s: PulpitUstawienia) => {
    setStan(s);
    setTodo(String(s.todoDni));
    setInProgress(String(s.inProgressDni));
  };

  const odswiez = useCallback(async () => {
    setBusy(true);
    try {
      pokaz(await window.electronAPI.getPulpitUstawienia());
      setBlad(null);
    } catch (err) {
      setBlad(ipcErrorMessage(err, t.pulAdminBlad));
    } finally {
      setBusy(false);
    }
  }, [t.pulAdminBlad]);

  useEffect(() => {
    void odswiez();
  }, [odswiez]);

  const zmienione = !!stan && (Number(todo) !== stan.todoDni || Number(inProgress) !== stan.inProgressDni);
  const mozna = !busy && zmienione && poprawne(todo) && poprawne(inProgress);

  const zapisz = async () => {
    if (!mozna) return;
    setBusy(true);
    try {
      pokaz(await window.electronAPI.setPulpitUstawienia({ todoDni: Number(todo), inProgressDni: Number(inProgress) }));
      notify.success(t.pulAdminZapisano);
    } catch (err) {
      notify.error(ipcErrorMessage(err, t.pulAdminBlad));
    } finally {
      setBusy(false);
    }
  };

  const pole = (id: string, label: string, value: string, set: (v: string) => void) => (
    <FormField label={label} htmlFor={id} hint={t.pulAdminDniHint}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        className="pulpit-admin__dni"
        value={value}
        aria-invalid={!poprawne(value)}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void zapisz();
        }}
        disabled={busy}
      />
    </FormField>
  );

  return (
    <FormSection collapsible defaultCollapsed icon="home" title={t.pulAdminTytul} description={t.pulAdminOpis}>
      {!stan && busy ? (
        <Loader inline label={t.pulAdminTytul} />
      ) : !stan ? (
        <div className="callout callout--muted">
          <Icon name="alert-circle" size={16} />
          <div className="callout__body">{blad ?? t.pulAdminBlad}</div>
        </div>
      ) : (
        <>
          <div className="asy-admin-row">
            {pole('pulpit-todo-dni', t.pulAdminTodo, todo, setTodo)}
            {pole('pulpit-in-progress-dni', t.pulAdminInProgress, inProgress, setInProgress)}
          </div>
          <div className="pulpit-admin__save">
            <button type="button" className="button button-small button-secondary" disabled={!mozna} onClick={() => void zapisz()}>
              {t.pulAdminZapisz}
            </button>
            {stan.updatedBy && stan.updatedAt && (
              <span className="form-field__hint">
                {t.pulAdminZmienil
                  .replace('{who}', stan.updatedBy)
                  .replace('{when}', new Date(stan.updatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }))}
              </span>
            )}
          </div>
        </>
      )}
    </FormSection>
  );
};

export default PulpitAdminCard;
