import React, { useState } from 'react';
import {
  Przeglad,
  PrzegladDane,
  PrzegladTyp,
  dzienPrzegladu,
  proponowanyTermin,
} from '../../../shared/przeglady';
import { todayKey } from '../../../shared/calendar';
import { formatBytes } from '../../../shared/zadania';
import { translations, Language } from '../../translations';
import { ipcErrorMessage } from '../../ipcError';
import { useNotify } from '../Notifications';
import { FormField, FormRow, FormSection, RequiredNote } from '../FormSection';
import Icon from '../Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from '../Modal';
import { cyklTekst, dzienLabel, odmowaTekst } from './przegladyShared';

/** A file picked and checked by main, waiting for the inspection's row to exist. */
interface Plik {
  token: string;
  nazwa: string;
  rozmiar: number;
}

interface Props {
  language: Language;
  typ: PrzegladTyp;
  adresId: number;
  adresNazwa: string;
  /** The inspection being edited, or null when recording a new one. */
  editing: Przeglad | null;
  /** Contractors already named for this kind, offered as the field is typed. */
  wykonawcy: string[];
  onSaved: (p: Przeglad) => void;
  onCancel: () => void;
}

/**
 * Record an inspection, or correct one: the day it was done, when the next one
 * is due (proposed from the kind's cycle until the user types their own), who
 * did it, a description, and the protocol's files. The files go up after the
 * row is saved — a file needs the inspection it belongs to.
 */
const PrzegladModal: React.FC<Props> = ({ language, typ, adresId, adresNazwa, editing, wykonawcy, onSaved, onCancel }) => {
  const t = translations[language];
  const notify = useNotify();
  const [data, setData] = useState(editing?.dataPrzegladu ?? todayKey());
  const [termin, setTermin] = useState(
    editing ? editing.terminNastepnego ?? '' : proponowanyTermin(typ, todayKey()) ?? '',
  );
  // While untouched, the next deadline follows the day typed above.
  const [terminWlasny, setTerminWlasny] = useState(!!editing);
  const [wykonawca, setWykonawca] = useState(editing?.wykonawca ?? '');
  const [opis, setOpis] = useState(editing?.opis ?? '');
  const [pliki, setPliki] = useState<Plik[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pick' | 'save' | null>(null);

  const proponowany = proponowanyTermin(typ, data);

  const zmienDate = (v: string) => {
    setData(v);
    setError(null);
    if (!terminWlasny) setTermin(proponowanyTermin(typ, v) ?? '');
  };

  const wybierz = async () => {
    setBusy('pick');
    try {
      const wynik = await window.electronAPI.przegladyZalacznikWybierz();
      if (!wynik) return;
      setPliki((prev) => [...prev, ...wynik.pliki]);
      for (const o of wynik.odrzucone) notify.warning(`${o.nazwa}: ${odmowaTekst(o.error, t)}`);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przFileFailed));
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    const dzien = dzienPrzegladu(data);
    if (!dzien) return setError(t.przDateRequired);
    const nastepny = termin ? dzienPrzegladu(termin) : null;
    if (termin && !nastepny) return setError(t.przNextInvalid);
    if (nastepny && nastepny <= dzien) return setError(t.przNextBeforeDate);
    const dane: PrzegladDane = { dataPrzegladu: dzien, terminNastepnego: nastepny, wykonawca: wykonawca.trim(), opis: opis.trim() };
    setBusy('save');
    setError(null);
    let zapisany: Przeglad;
    try {
      zapisany = editing
        ? await window.electronAPI.przegladyZapisz(editing.id, dane)
        : await window.electronAPI.przegladyDodaj(typ.id, adresId, dane);
    } catch (err: unknown) {
      setError(ipcErrorMessage(err, t.przSaveError));
      setBusy(null);
      return;
    }
    // The row is saved; a file that does not go up is said, not a reason to lose the rest.
    let nieudane = 0;
    for (const p of pliki) {
      try {
        const r = await window.electronAPI.przegladyZalacznikDodaj(p.token, zapisany.id);
        if (!r.ok) {
          nieudane += 1;
          notify.warning(`${p.nazwa}: ${odmowaTekst(r.error, t)}`);
        }
      } catch (err: unknown) {
        nieudane += 1;
        notify.warning(`${p.nazwa}: ${ipcErrorMessage(err, t.przFileFailed)}`);
      }
    }
    setBusy(null);
    if (nieudane === 0) notify.success(editing ? t.przSaved : t.przAdded);
    onSaved(zapisany);
  };

  return (
    <div className="modal-overlay" onClick={busy ? undefined : onCancel}>
      <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={busy ? () => undefined : onCancel} ariaLabel={t.close} />
        <ModalHeader
          icon={editing ? 'edit' : 'clipboard'}
          title={editing ? t.przEditTitle : t.przAddTitle.replace('{typ}', typ.nazwa)}
          subtitle={adresNazwa}
        />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="calendar" title={t.przSectionDates} description={cyklTekst(typ, t)}>
            <FormRow>
              <FormField label={t.przFieldDate} htmlFor="prz-date" required>
                <input id="prz-date" type="date" value={data} max="2999-12-31" onChange={(e) => zmienDate(e.target.value)} autoFocus />
              </FormField>
              <FormField
                label={t.przFieldNext}
                htmlFor="prz-next"
                hint={
                  proponowany && termin === proponowany
                    ? t.przNextProposedHint.replace('{cykl}', cyklTekst(typ, t))
                    : proponowany
                      ? (
                          <button
                            type="button"
                            className="link-button"
                            onClick={() => {
                              setTermin(proponowany);
                              setTerminWlasny(false);
                            }}
                          >
                            {t.przNextUseProposed.replace('{data}', dzienLabel(proponowany, language))}
                          </button>
                        )
                      : t.przNextNoCycleHint
                }
              >
                <input
                  id="prz-next"
                  type="date"
                  value={termin}
                  min={data || undefined}
                  max="2999-12-31"
                  onChange={(e) => {
                    setTermin(e.target.value);
                    setTerminWlasny(true);
                    setError(null);
                  }}
                />
              </FormField>
            </FormRow>
          </FormSection>
          <FormSection icon="file-text" title={t.przSectionDetails}>
            <FormField label={t.przFieldContractor} htmlFor="prz-contractor">
              <input
                id="prz-contractor"
                type="text"
                list="prz-contractors"
                value={wykonawca}
                onChange={(e) => setWykonawca(e.target.value)}
                placeholder={t.przFieldContractorPlaceholder}
              />
              <datalist id="prz-contractors">
                {wykonawcy.map((w) => (
                  <option key={w} value={w} />
                ))}
              </datalist>
            </FormField>
            <FormField label={t.przFieldDesc} htmlFor="prz-desc">
              <textarea
                id="prz-desc"
                rows={4}
                value={opis}
                onChange={(e) => setOpis(e.target.value)}
                placeholder={t.przFieldDescPlaceholder}
              />
            </FormField>
          </FormSection>
          <FormSection icon="paperclip" title={t.przSectionFiles} description={editing ? t.przFilesEditHint : t.przFilesHint}>
            {pliki.length > 0 && (
              <ul className="record-list">
                {pliki.map((p) => (
                  <li key={p.token} className="record-row">
                    <span className="record-row__icon" aria-hidden="true">
                      <Icon name="file-text" size={15} />
                    </span>
                    <div className="record-row__main">
                      <div className="record-row__title">{p.nazwa}</div>
                      <div className="record-row__meta">{formatBytes(p.rozmiar)}</div>
                    </div>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="button button-ghost button-icon icon-danger"
                        onClick={() => setPliki((prev) => prev.filter((x) => x.token !== p.token))}
                        disabled={busy !== null}
                        data-tip={t.przFileRemove}
                        aria-label={`${t.przFileRemove}: ${p.nazwa}`}
                      >
                        <Icon name="x" size={15} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <button type="button" className="button button-small button-secondary" onClick={() => void wybierz()} disabled={busy !== null}>
                <Icon name={busy === 'pick' ? 'loader' : 'paperclip'} size={13} /> {t.przFileAdd}
              </button>
            </div>
          </FormSection>
          {error && (
            <div className="callout callout--danger" role="alert">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">{error}</div>
            </div>
          )}
        </div>
        <ModalFooter
          note={<RequiredNote label={t.formRequiredNote} />}
          onCancel={onCancel}
          cancelLabel={t.cancel}
          onSubmit={() => void submit()}
          submitLabel={editing ? t.save : t.przAdd}
          submitIcon={editing ? 'save' : 'plus'}
          submitDisabled={!data}
          submitTitle={t.przDateRequired}
          busy={busy === 'save'}
        />
      </div>
    </div>
  );
};

export default PrzegladModal;
