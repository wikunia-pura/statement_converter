import React, { useMemo, useState } from 'react';
import {
  PRZEGLAD_OKRES_MAX,
  PRZEGLAD_OSTRZEZENIE_DOMYSLNE,
  PRZEGLAD_OSTRZEZENIE_MAX,
  PrzegladTyp,
  PrzegladTypDane,
  PrzegladyStan,
  nazwaTypuZajeta,
} from '../../../shared/przeglady';
import { translations, Language } from '../../translations';
import { ipcErrorMessage } from '../../ipcError';
import { useNotify } from '../Notifications';
import { FormField, FormRow, FormSection, RequiredNote } from '../FormSection';
import Icon from '../Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from '../Modal';
import TableScroll from '../TableScroll';
import { cyklTekst, dni } from './przegladyShared';

interface TypModalProps {
  language: Language;
  /** The kind being edited, or null when adding one. */
  editing: PrzegladTyp | null;
  typy: PrzegladTyp[];
  onSaved: (typ: PrzegladTyp) => void;
  onCancel: () => void;
}

/**
 * Add or edit one kind of inspection: its name, how often it is due (which
 * proposes the next deadline when an inspection is recorded) and how early a
 * community shows as due soon.
 */
export const PrzegladTypModal: React.FC<TypModalProps> = ({ language, editing, typy, onSaved, onCancel }) => {
  const t = translations[language];
  const [nazwa, setNazwa] = useState(editing?.nazwa ?? '');
  // Raw text: an empty cycle is "no fixed cycle", a real answer, not 0.
  const [okres, setOkres] = useState(editing?.okresMiesiace != null ? String(editing.okresMiesiace) : '');
  const [ostrzezenie, setOstrzezenie] = useState(String(editing?.dniOstrzezenia ?? PRZEGLAD_OSTRZEZENIE_DOMYSLNE));
  const [opis, setOpis] = useState(editing?.opis ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const n = nazwa.trim();
    if (!n) return setError(t.przTypNameRequired);
    if (nazwaTypuZajeta(typy, n, editing?.id)) return setError(t.przTypNameTaken);
    let okresMiesiace: number | null = null;
    if (okres.trim()) {
      const v = Number(okres.trim());
      if (!Number.isInteger(v) || v < 1 || v > PRZEGLAD_OKRES_MAX) return setError(t.przTypCycleInvalid);
      okresMiesiace = v;
    }
    const w = Number(ostrzezenie.trim() || PRZEGLAD_OSTRZEZENIE_DOMYSLNE);
    if (!Number.isInteger(w) || w < 0 || w > PRZEGLAD_OSTRZEZENIE_MAX) return setError(t.przTypWarnInvalid);
    const dane: PrzegladTypDane = { nazwa: n, okresMiesiace, dniOstrzezenia: w, opis: opis.trim() };
    setBusy(true);
    setError(null);
    try {
      const typ = editing
        ? await window.electronAPI.przegladyTypZapisz(editing.id, dane)
        : await window.electronAPI.przegladyTypDodaj(dane);
      onSaved(typ);
    } catch (err: unknown) {
      setError(ipcErrorMessage(err, t.przSaveError));
    } finally {
      setBusy(false);
    }
  };

  const submitOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !busy) {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <div className="modal-overlay" onClick={busy ? undefined : onCancel}>
      <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={busy ? () => undefined : onCancel} ariaLabel={t.close} />
        <ModalHeader
          icon="clipboard"
          title={editing ? t.przTypEdit : t.przTypAdd}
          subtitle={editing ? editing.nazwa : t.przTypAddSubtitle}
        />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="clipboard" title={t.przTypSection} description={t.przTypSectionDesc}>
            <FormField label={t.przTypName} htmlFor="prz-typ-name" required>
              <input
                id="prz-typ-name"
                type="text"
                value={nazwa}
                onChange={(e) => {
                  setNazwa(e.target.value);
                  setError(null);
                }}
                placeholder={t.przTypNamePlaceholder}
                autoFocus
                onKeyDown={submitOnEnter}
              />
            </FormField>
            <FormField label={t.przTypDesc} htmlFor="prz-typ-desc" hint={t.przTypDescHint}>
              <input
                id="prz-typ-desc"
                type="text"
                value={opis}
                onChange={(e) => setOpis(e.target.value)}
                placeholder={t.przTypDescPlaceholder}
                onKeyDown={submitOnEnter}
              />
            </FormField>
          </FormSection>
          <FormSection icon="clock" title={t.przTypSectionTerms} description={t.przTypSectionTermsDesc}>
            <FormRow>
              <FormField label={t.przTypCycle} htmlFor="prz-typ-cycle" hint={t.przTypCycleHint}>
                <input
                  id="prz-typ-cycle"
                  type="number"
                  min={1}
                  max={PRZEGLAD_OKRES_MAX}
                  value={okres}
                  placeholder={t.przTypCyclePlaceholder}
                  onChange={(e) => {
                    setOkres(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={submitOnEnter}
                />
              </FormField>
              <FormField label={t.przTypWarn} htmlFor="prz-typ-warn" hint={t.przTypWarnHint}>
                <input
                  id="prz-typ-warn"
                  type="number"
                  min={0}
                  max={PRZEGLAD_OSTRZEZENIE_MAX}
                  value={ostrzezenie}
                  onChange={(e) => {
                    setOstrzezenie(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={submitOnEnter}
                />
              </FormField>
            </FormRow>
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
          submitLabel={editing ? t.save : t.przTypAdd}
          submitIcon={editing ? 'save' : 'plus'}
          submitDisabled={!nazwa.trim()}
          submitTitle={t.przTypNameRequired}
          busy={busy}
        />
      </div>
    </div>
  );
};

interface Props {
  language: Language;
  /** The dictionary, in its order. */
  typy: PrzegladTyp[];
  stan: PrzegladyStan;
  /** Shown above the dictionary — the module's welcome while it is empty. */
  intro?: React.ReactNode;
  onChanged: () => Promise<void> | void;
  /** A kind just added: its tab opens. */
  onAdded: (typ: PrzegladTyp) => void;
  onOpenTyp: (id: number) => void;
}

/**
 * The office's own dictionary of inspections — chimney sweep, gas, electrical,
 * whatever its communities need. Each kind becomes a tab listing every
 * community; the order here is the tabs' order.
 */
const PrzegladyTypy: React.FC<Props> = ({ language, typy, stan, intro, onChanged, onAdded, onOpenTyp }) => {
  const t = translations[language];
  const notify = useNotify();
  const [form, setForm] = useState<{ editing: PrzegladTyp | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const uzycie = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of stan.przeglady) m.set(p.typId, (m.get(p.typId) ?? 0) + 1);
    return m;
  }, [stan.przeglady]);

  const przesun = async (index: number, o: -1 | 1) => {
    const ids = typy.map((x) => x.id);
    const j = index + o;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    setBusy(true);
    try {
      await window.electronAPI.przegladyTypKolejnosc(ids);
      await onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przSaveError));
    } finally {
      setBusy(false);
    }
  };

  const usun = async (typ: PrzegladTyp) => {
    const n = uzycie.get(typ.id) ?? 0;
    const pytanie =
      n > 0
        ? t.przTypDeleteConfirmUsed.replace('{name}', typ.nazwa).replace('{count}', String(n))
        : t.przTypDeleteConfirm.replace('{name}', typ.nazwa);
    if (!(await notify.confirm(pytanie, { danger: true, confirmLabel: t.delete }))) return;
    setBusy(true);
    try {
      await window.electronAPI.przegladyTypUsun(typ.id);
      notify.success(t.przTypDeleted.replace('{name}', typ.nazwa));
      await onChanged();
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przDeleteError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="content-body">
      {intro}
      <FormSection
        icon="clipboard"
        title={t.przTypyTitle}
        description={t.przTypyHint}
        aside={
          <button type="button" className="button button-primary" onClick={() => setForm({ editing: null })} disabled={busy}>
            <Icon name="plus" size={14} /> {t.przTypAdd}
          </button>
        }
      >
        {typy.length > 0 ? (
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t.przTypName}</th>
                  <th>{t.przTypCycleColumn}</th>
                  <th>{t.przTypWarnColumn}</th>
                  <th>{t.przTypDesc}</th>
                  <th>{t.przTypUsage}</th>
                  <th className="data-table__actions">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {typy.map((typ, i) => (
                  <tr key={typ.id}>
                    <td>
                      <button type="button" className="prz-typ-link" onClick={() => onOpenTyp(typ.id)} data-tip={t.przTypOpen}>
                        {typ.nazwa}
                      </button>
                    </td>
                    <td>
                      {typ.okresMiesiace ? cyklTekst(typ, t) : <span className="cell-empty">{t.przCycleNone}</span>}
                    </td>
                    <td>{t.przTypWarnValue.replace('{dni}', dni(typ.dniOstrzezenia, language))}</td>
                    <td>{typ.opis || <span className="cell-empty">—</span>}</td>
                    <td>{uzycie.get(typ.id) ?? 0}</td>
                    <td className="data-table__actions">
                      <div className="row-actions">
                        <button
                          type="button"
                          className="button button-ghost button-icon"
                          onClick={() => void przesun(i, -1)}
                          disabled={busy || i === 0}
                          data-tip={t.przTypMoveUp}
                          aria-label={`${t.przTypMoveUp}: ${typ.nazwa}`}
                        >
                          <Icon name="arrow-up" size={15} />
                        </button>
                        <button
                          type="button"
                          className="button button-ghost button-icon"
                          onClick={() => void przesun(i, 1)}
                          disabled={busy || i === typy.length - 1}
                          data-tip={t.przTypMoveDown}
                          aria-label={`${t.przTypMoveDown}: ${typ.nazwa}`}
                        >
                          <Icon name="arrow-down" size={15} />
                        </button>
                        <button
                          type="button"
                          className="button button-small button-secondary"
                          onClick={() => setForm({ editing: typ })}
                          disabled={busy}
                        >
                          <Icon name="edit" size={13} /> {t.edit}
                        </button>
                        <button
                          type="button"
                          className="button button-ghost button-icon icon-danger"
                          onClick={() => void usun(typ)}
                          disabled={busy}
                          data-tip={t.delete}
                          aria-label={`${t.delete}: ${typ.nazwa}`}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        ) : (
          <div className="form-empty">
            <Icon name="clipboard" size={16} />
            {t.przTypyEmpty}
          </div>
        )}
      </FormSection>

      {form && (
        <PrzegladTypModal
          language={language}
          editing={form.editing}
          typy={typy}
          onCancel={() => setForm(null)}
          onSaved={(typ) => {
            const nowy = !form.editing;
            setForm(null);
            notify.success((nowy ? t.przTypAdded : t.przTypSaved).replace('{name}', typ.nazwa));
            if (nowy) onAdded(typ);
            else void onChanged();
          }}
        />
      )}
    </div>
  );
};

export default PrzegladyTypy;
