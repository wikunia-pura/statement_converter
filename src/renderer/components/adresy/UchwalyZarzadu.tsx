import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type { AdresDokument, AdresDokumentOdmowa, AdresDokumentOpis } from '../../../shared/adres-dokumenty';
import { formatBytes } from '../../../shared/zadania';
import { formatDate, formatDateTime } from '../../../shared/format';
import { translations, Language } from '../../translations';
import { useNotify } from '../Notifications';
import { FormField, FormRow, FormSection } from '../FormSection';
import Icon from '../Icon';
import ModalDismiss, { ModalFooter, ModalHeader } from '../Modal';
import { ipcErrorMessage } from '../../ipcError';

type T = (typeof translations)['pl'];

/** "Uchwała nr 9/2023 z 15.03.2023", or the file's name when neither is known. */
export function uchwalaTytul(d: AdresDokument, t: T, language: Language): string {
  const data = d.dataDokumentu ? t.uchwalyFromDate.replace('{data}', formatDate(d.dataDokumentu, language)) : '';
  if (d.numer) return [t.uchwalyNr.replace('{numer}', d.numer), data].filter(Boolean).join(' ');
  if (data) return `${t.uchwalyNoNumber} ${data}`;
  return d.nazwa;
}

function odmowaText(error: AdresDokumentOdmowa, t: T): string {
  switch (error) {
    case 'too_large':
      return t.uchwalyTooLarge;
    case 'wrong_type':
      return t.uchwalyWrongType;
    default:
      return t.uchwalyUnreadable;
  }
}

interface OpisModalProps {
  t: T;
  adresNazwa: string;
  /** The file being added (a new resolution), or the document whose number and date change. */
  plik: { nazwa: string; rozmiar: number };
  editing: AdresDokument | null;
  busy: boolean;
  onSubmit: (opis: AdresDokumentOpis) => void;
  onCancel: () => void;
}

/** A resolution's number and date — asked when one is added, and on "change". Both optional. */
const OpisModal: React.FC<OpisModalProps> = ({ t, adresNazwa, plik, editing, busy, onSubmit, onCancel }) => {
  const [numer, setNumer] = useState(editing?.numer ?? '');
  const [data, setData] = useState(editing?.dataDokumentu ?? '');
  const submit = () => onSubmit({ numer: numer.trim(), dataDokumentu: data || null });
  const unchanged = !!editing && numer.trim() === editing.numer && (data || null) === editing.dataDokumentu;
  const submitOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !busy && !unchanged) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        e.stopPropagation();
        if (!busy) onCancel();
      }}
      style={{ zIndex: 1100 }}
    >
      <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={busy ? () => undefined : onCancel} />
        <ModalHeader
          icon={editing ? 'edit' : 'file-text'}
          title={editing ? t.uchwalyEditTitle : t.uchwalyAddTitle}
          subtitle={adresNazwa}
        />
        <div className="modal-body modal-body--sectioned">
          <FormSection icon="file-text" title={t.uchwalyFile}>
            <div className="record-row">
              <span className="record-row__icon" aria-hidden="true">
                <Icon name="file-text" size={15} />
              </span>
              <div className="record-row__main">
                <div className="record-row__title">{plik.nazwa}</div>
                <div className="record-row__meta">{formatBytes(plik.rozmiar)}</div>
              </div>
            </div>
            <FormRow>
              <FormField label={t.uchwalyNumer} htmlFor="uchwala-numer" hint={t.uchwalyOptionalHint}>
                <input
                  id="uchwala-numer"
                  type="text"
                  value={numer}
                  maxLength={60}
                  onChange={(e) => setNumer(e.target.value)}
                  onKeyDown={submitOnEnter}
                  placeholder={t.uchwalyNumerPlaceholder}
                  autoFocus
                />
              </FormField>
              <FormField label={t.uchwalyData} htmlFor="uchwala-data">
                <input
                  id="uchwala-data"
                  type="date"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  onKeyDown={submitOnEnter}
                />
              </FormField>
            </FormRow>
          </FormSection>
        </div>
        <ModalFooter
          onCancel={onCancel}
          cancelLabel={t.cancel}
          onSubmit={submit}
          submitLabel={busy ? t.uchwalyUploading : editing ? t.save : t.uchwalyAdd}
          submitIcon={editing ? 'save' : 'upload'}
          submitDisabled={unchanged}
          submitTitle={unchanged ? t.noChangesToSave : undefined}
          busy={busy}
        />
      </div>
    </div>
  );
};

interface UchwalyZarzaduProps {
  language: Language;
  /** The community, or null for one not saved yet — a document needs its id. */
  adresId: number | null;
  adresNazwa: string;
  dokumenty: AdresDokument[];
  /** Something was added, changed or deleted: read the documents again. */
  onChanged: () => void;
  /** Inside the address form: the add button follows the list, quieter than the form's own save. */
  inForm?: boolean;
}

type FormState =
  | { mode: 'add'; token: string; nazwa: string; rozmiar: number }
  | { mode: 'edit'; dokument: AdresDokument };

/**
 * The resolutions electing a community's board: each with a preview, a copy
 * to download, its number and date, and delete; and "add". Every change is
 * written at once — a file cannot wait for the address form's "Zapisz". The
 * same list serves the board modal on the address list and the address form.
 */
export const UchwalyZarzadu: React.FC<UchwalyZarzaduProps> = ({
  language,
  adresId,
  adresNazwa,
  dokumenty,
  onChanged,
  inForm = false,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState<null | 'pick' | 'save' | { id: number }>(null);

  if (adresId === null) {
    return (
      <div className="form-empty">
        <Icon name="file-text" size={16} />
        {t.uchwalyAfterSave}
      </div>
    );
  }

  const pick = async () => {
    setBusy('pick');
    try {
      const picked = await window.electronAPI.adresDokumentPick();
      if (!picked) return;
      if (!picked.ok) {
        notify.warning(odmowaText(picked.error, t));
        return;
      }
      setForm({ mode: 'add', token: picked.token, nazwa: picked.nazwa, rozmiar: picked.rozmiar });
    } catch (error: unknown) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected), t.uchwalyUploadError);
    } finally {
      setBusy(null);
    }
  };

  const submit = async (opis: AdresDokumentOpis) => {
    if (!form) return;
    setBusy('save');
    try {
      if (form.mode === 'add') {
        const result = await window.electronAPI.adresDokumentAdd(form.token, adresId, opis);
        if (!result.ok) {
          // The pick is spent either way: a new try starts from "Dodaj uchwałę".
          setForm(null);
          if (result.error === 'failed') notify.error(t.errorUnexpected, t.uchwalyUploadError);
          else notify.warning(odmowaText(result.error, t));
          return;
        }
      } else {
        await window.electronAPI.adresDokumentUpdate(form.dokument.id, opis);
      }
      setForm(null);
      onChanged();
    } catch (error: unknown) {
      setForm(null);
      notify.error(
        ipcErrorMessage(error, t.errorUnexpected),
        form.mode === 'add' ? t.uchwalyUploadError : t.uchwalySaveError,
      );
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const preview = async (d: AdresDokument) => {
    setBusy({ id: d.id });
    try {
      if (!(await window.electronAPI.adresDokumentPreview(d.id))) notify.error(t.errorUnexpected, t.uchwalyPreviewError);
    } catch (error: unknown) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected), t.uchwalyPreviewError);
    } finally {
      setBusy(null);
    }
  };

  const download = async (d: AdresDokument) => {
    try {
      const saved = await window.electronAPI.adresDokumentDownload(d.id);
      if (saved) notify.success(t.uchwalyDownloaded, { file: saved });
    } catch (error: unknown) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected), t.uchwalyDownloadError);
    }
  };

  const remove = async (d: AdresDokument) => {
    const name = uchwalaTytul(d, t, language);
    if (!(await notify.confirm(t.uchwalyConfirmDelete.replace('{name}', name), { danger: true }))) return;
    setBusy({ id: d.id });
    try {
      await window.electronAPI.adresDokumentDelete(d.id);
      onChanged();
    } catch (error: unknown) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected), t.uchwalyDeleteError);
    } finally {
      setBusy(null);
    }
  };

  const anyBusy = busy !== null;
  const addButton = (
    <button
      type="button"
      className={inForm ? 'button button-small button-subtle' : 'button button-secondary'}
      onClick={() => void pick()}
      disabled={anyBusy}
    >
      <Icon name={busy === 'pick' ? 'loader' : 'plus'} size={inForm ? 13 : 14} />{' '}{t.uchwalyAdd}
    </button>
  );

  return (
    <>
      {dokumenty.length > 0 ? (
        <ul className="record-list">
          {dokumenty.map((d) => {
            const rowBusy = typeof busy === 'object' && busy?.id === d.id;
            return (
              <li key={d.id} className="record-row">
                <span className="record-row__icon" aria-hidden="true">
                  <Icon name="file-text" size={15} />
                </span>
                <div className="record-row__main">
                  <div className="record-row__title">{uchwalaTytul(d, t, language)}</div>
                  <div
                    className="record-row__meta"
                    data-tip={t.uchwalyAdded
                      .replace('{kto}', d.dodanyBy || '—')
                      .replace('{kiedy}', formatDateTime(d.dodanyAt, language))}
                  >
                    <Icon name="paperclip" size={12} />
                    {d.nazwa} · {formatBytes(d.rozmiar)}
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => void preview(d)}
                    disabled={anyBusy}
                  >
                    <Icon name={rowBusy ? 'loader' : 'eye'} size={13} />{' '}{t.uchwalyPreview}
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-icon"
                    onClick={() => void download(d)}
                    disabled={anyBusy}
                    data-tip={t.uchwalyDownload}
                    aria-label={`${t.uchwalyDownload}: ${d.nazwa}`}
                  >
                    <Icon name="download" size={15} />
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-icon"
                    onClick={() => setForm({ mode: 'edit', dokument: d })}
                    disabled={anyBusy}
                    data-tip={t.uchwalyEditMeta}
                    aria-label={`${t.uchwalyEditMeta}: ${d.nazwa}`}
                  >
                    <Icon name="edit" size={15} />
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-icon icon-danger"
                    onClick={() => void remove(d)}
                    disabled={anyBusy}
                    data-tip={t.delete}
                    aria-label={`${t.delete}: ${d.nazwa}`}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="form-empty">
          <Icon name="file-text" size={16} />
          {t.uchwalyEmpty}
        </div>
      )}

      <div>{addButton}</div>

      {/* In the body: inside a form the list sits in a scrolling modal body. */}
      {form &&
        createPortal(
          <OpisModal
            key={form.mode === 'edit' ? `edit-${form.dokument.id}` : `add-${form.token}`}
            t={t}
            adresNazwa={adresNazwa}
            plik={form.mode === 'edit' ? form.dokument : form}
            editing={form.mode === 'edit' ? form.dokument : null}
            busy={busy === 'save'}
            onSubmit={(opis) => void submit(opis)}
            onCancel={() => setForm(null)}
          />,
          document.body,
        )}
    </>
  );
};
