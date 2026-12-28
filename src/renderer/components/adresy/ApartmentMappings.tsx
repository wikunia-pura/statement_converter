import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Adres, ApartmentMapping } from '../../../shared/types';
import { translations, Language } from '../../translations';
import { useNotify } from '../Notifications';
import {
  buildApartmentMapping,
  canBeCertain,
  conflictingRule,
  isRuleCertain,
  losesRuleTrust,
  mappingPhrases,
  mappingTargets,
  normalizeRecognizedApartment,
  ruleTrustStats,
} from '../../../shared/apartment-mapping';
import { fill, ruleChangeQuestion, ruleHistoryText, ruleTargetText } from '../../ruleTrustText';
import ApartmentTargetsEditor, {
  ApartmentTargetDraft,
  apartmentTargetDrafts,
  apartmentTargetsFromDrafts,
  validateApartmentTargets,
} from '../ApartmentTargetsEditor';
import { FormField, FormSection, RequiredNote } from '../FormSection';
import Icon from '../Icon';
import TagInput from '../TagInput';
import ModalDismiss, { ModalFooter, ModalHeader } from '../Modal';
import { ipcErrorMessage } from '../../ipcError';
import { foldText } from '../../../shared/text';
import { RuleWarning, ruleWarnings, ruleWarningsKey } from '../../../shared/rule-quality';
import { paymentIntermediary } from '../../../shared/rule-phrase';
import RuleWarningsCallout from '../RuleWarnings';
import { usePastBookings } from '../../hooks/usePastBookings';

const newMappingId = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : `m-${Date.now()}-${Math.random().toString(36).slice(2)}`;

interface ApartmentMappingFormModalProps {
  language: Language;
  /** Mapping being edited, or null when adding a new one. */
  editing: ApartmentMapping | null;
  /** Existing mappings — used to block a phrase another rule already answers. */
  existing: ApartmentMapping[];
  /** The community the rules belong to, so a phrase that is only its address is noticed. */
  communityName?: string;
  isSaving: boolean;
  onSubmit: (entry: ApartmentMapping) => void;
  onCancel: () => void;
}

/**
 * Standalone add/edit form modal for a single apartment-number rule. Kept
 * separate from the list modal so the two views don't crowd each other.
 */
const ApartmentMappingFormModal: React.FC<ApartmentMappingFormModalProps> = ({
  language,
  editing,
  existing,
  communityName,
  isSaving,
  onSubmit,
  onCancel,
}) => {
  const t = translations[language];
  /** Every phrase the rule fires on — the same payer as the bank writes them. */
  const [phrases, setPhrases] = useState<string[]>(editing ? mappingPhrases(editing) : []);
  const [targets, setTargets] = useState<ApartmentTargetDraft[]>(
    apartmentTargetDrafts(editing ? mappingTargets(editing) : []),
  );
  const [recognized, setRecognized] = useState(editing?.recognizedApartment || '');
  const [note, setNote] = useState(editing?.note || '');
  const [error, setError] = useState<string | null>(null);
  /** Under a form taller than its modal: brought into sight, or the click seems to do nothing. */
  const errorCallout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorCallout.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);
  /** Warnings shown on the first click; the same warnings again on the next click save. */
  const [warnings, setWarnings] = useState<RuleWarning[]>([]);
  /** Save was clicked and the past bookings are still being read. */
  const [checking, setChecking] = useState(false);
  const pastBookings = usePastBookings(communityName, true);
  /** Closing the form while it is checking means "do not save". */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  /** Any change to the rule makes the user look at its warnings afresh. */
  const touched = () => {
    if (error) setError(null);
    if (warnings.length) setWarnings([]);
  };

  const handleSubmit = async () => {
    // The phrase list commits a typed-in phrase when the field loses focus, which
    // happens before this click, so `phrases` already holds it.
    if (phrases.every(phrase => !phrase.trim())) {
      setError(t.fillAllFields);
      return;
    }
    const intermediary = phrases.map(paymentIntermediary).find(Boolean);
    if (intermediary) {
      setError(t.ruleIntermediary.replace('{name}', intermediary));
      return;
    }
    const recognizedApartment = normalizeRecognizedApartment(recognized);
    if (recognized.trim() && !recognizedApartment) {
      setError(t.apartmentMappingRecognizedInvalid);
      return;
    }
    const conflict = conflictingRule(
      existing,
      { matchText: phrases[0] ?? '', additionalMatchTexts: phrases.slice(1), recognizedApartment: recognizedApartment ?? undefined },
      editing?.id,
    );
    if (conflict) {
      setError(t.apartmentMappingDuplicate.replace('{phrase}', conflict.phrase).replace('{rule}', conflict.rule.matchText));
      return;
    }
    const targetsError = validateApartmentTargets(targets, language);
    if (targetsError) {
      setError(targetsError);
      return;
    }
    setChecking(true);
    const history = (await pastBookings())?.incomes;
    if (!open.current) return;
    setChecking(false);
    const found = ruleWarnings(
      existing,
      { phrases, recognizedApartment, targets: apartmentTargetsFromDrafts(targets) },
      editing?.id,
      { communityName, pastBookings: history },
    );
    if (found.length && ruleWarningsKey(found) !== ruleWarningsKey(warnings)) {
      setWarnings(found);
      return;
    }
    const mapping = buildApartmentMapping(
      {
        id: editing?.id || newMappingId(),
        phrases,
        note,
        recognizedApartment,
        // Trust follows the rule only while the rule is still what it was vouched for.
        certain: editing?.certain,
        stats: editing?.stats,
      },
      apartmentTargetsFromDrafts(targets),
    );
    if (!mapping) {
      setError(t.fillAllFields);
      return;
    }
    onSubmit(mapping);
  };

  // Over the rules modal (1000), under the app's own questions (--notice, 1060): saving may ask one.
  return (
    <div className="modal-overlay" onClick={(e) => { e.stopPropagation(); onCancel(); }} style={{ zIndex: 1040 }}>
      <div className="modal modal--lg" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onCancel} />
        <ModalHeader
          icon="clipboard"
          title={editing ? t.apartmentMappingEdit : t.addApartmentMapping}
          subtitle={editing ? editing.matchText : undefined}
        />
        <div className="modal-body modal-body--sectioned">
          {/* What is being checked and saved is what was there when Save was clicked. */}
          <fieldset className="form-lock" disabled={isSaving || checking}>
          <FormSection icon="search" title={t.apartmentMappingSectionMatch} description={t.apartmentMappingSectionMatchDesc}>
            <FormField label={t.apartmentMappingPhrases} htmlFor="apt-rule-match" hint={t.apartmentMappingPhrasesHint} required>
              <TagInput
                id="apt-rule-match"
                values={phrases}
                onChange={(next) => { setPhrases(next); touched(); }}
                placeholder={t.apartmentMappingMatchTextPlaceholder}
                addLabel={t.add}
                removeLabel={t.remove}
              />
            </FormField>
            <FormField
              label={t.apartmentMappingRecognized}
              htmlFor="apt-rule-recognized"
              hint={t.apartmentMappingRecognizedHint}
            >
              <input
                id="apt-rule-recognized"
                type="text"
                value={recognized}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => { setRecognized(e.target.value); touched(); }}
                placeholder={t.apartmentMappingRecognizedPlaceholder}
              />
            </FormField>
            <FormField label={t.apartmentMappingNote} htmlFor="apt-rule-note">
              <input
                id="apt-rule-note"
                type="text"
                value={note}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNote(e.target.value)}
                placeholder={t.apartmentMappingNotePlaceholder}
              />
            </FormField>
          </FormSection>
          <FormSection icon="home" title={t.apartmentMappingSectionTargets} description={t.apartmentMappingSectionTargetsDesc}>
            <ApartmentTargetsEditor
              language={language}
              drafts={targets}
              onChange={(next) => { setTargets(next); touched(); }}
              accountPlaceholder={t.apartmentMappingAccountPlaceholder}
            />
            <div className="form-field__hint">{t.apartmentMappingApartmentsHint}</div>
            <div className="form-field__hint">{t.apartmentMappingAccountHint}</div>
          </FormSection>
          {error && (
            <div ref={errorCallout} className="callout callout--danger" role="alert">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">{error}</div>
            </div>
          )}
          {!error && (
            <RuleWarningsCallout
              language={language}
              warnings={warnings}
              onReplacePhrase={(from, to) => { setPhrases(phrases.map((phrase) => (phrase === from ? to : phrase))); touched(); }}
            />
          )}
          </fieldset>
        </div>
        <ModalFooter
          note={<RequiredNote label={t.formRequiredNote} />}
          onCancel={onCancel}
          cancelLabel={t.cancel}
          onSubmit={handleSubmit}
          submitLabel={warnings.length ? t.ruleWarnSaveAnyway : editing ? t.save : t.addApartmentMapping}
          submitIcon={editing ? 'save' : 'plus'}
          submitDisabled={apartmentTargetsFromDrafts(targets).length === 0}
          submitTitle={t.fillAllFields}
          busy={isSaving || checking}
        />
      </div>
    </div>
  );
};

interface ApartmentMappingsEditorProps {
  language: Language;
  mappings: ApartmentMapping[];
  communityName?: string;
  /** Takes the whole new list — saved at once by the rules modal, kept until "Zapisz" by the address form. */
  onChange: (next: ApartmentMapping[]) => boolean | Promise<boolean>;
  isSaving?: boolean;
  error?: string | null;
  /** Inside a larger form: the add button follows the list, quieter than the form's own save. */
  inForm?: boolean;
  /**
   * Lets the list mark a rule certain (and take it back) on the stored address. Only
   * where rules are saved at once — inside the address form a toggle would race the
   * form's own "Zapisz" over the same list.
   */
  certainty?: {
    adresId: number;
    /** The rule as the database now stores it. */
    onChanged: (rule: ApartmentMapping) => void;
  };
}

/**
 * An address's apartment-number rules as an editable list. Adding/editing a
 * rule happens in ApartmentMappingFormModal so the list stays readable. Shared
 * by the rules modal on the address list and the address form.
 */
export const ApartmentMappingsEditor: React.FC<ApartmentMappingsEditorProps> = ({
  language,
  mappings,
  communityName,
  onChange,
  isSaving = false,
  error,
  inForm = false,
  certainty,
}) => {
  const t = translations[language];
  const notify = useNotify();
  // null = closed; { editing: null } = add; { editing: <m> } = edit.
  const [formState, setFormState] = useState<{ editing: ApartmentMapping | null } | null>(null);
  // Only narrows what is shown — `mappings` (what is saved, and in what order) is never touched.
  const [search, setSearch] = useState('');
  const visibleMappings = useMemo(() => {
    const query = foldText(search);
    if (!query) return mappings;
    return mappings.filter((m) =>
      [
        ...mappingPhrases(m),
        m.recognizedApartment ?? '',
        m.note ?? '',
        ...mappingTargets(m).flatMap((target) => [target.apartmentNumber, target.kontoLokalu ?? '']),
      ].some((field) => foldText(field).includes(query)),
    );
  }, [mappings, search]);

  const handleFormSubmit = async (entry: ApartmentMapping) => {
    const before = mappings.find(m => m.id === entry.id);
    if (before && losesRuleTrust(before, entry)) {
      const confirmed = await notify.confirm(ruleChangeQuestion(before, entry, t, language), {
        title: t.ruleChangeTitle,
        confirmLabel: t.ruleChangeConfirm,
        cancelLabel: t.cancel,
      });
      if (!confirmed) return;
    }
    const next = before
      ? mappings.map(m => (m.id === entry.id ? entry : m))
      : [...mappings, entry];
    if (await onChange(next)) setFormState(null);
  };

  /** Mark a rule certain (after a confirmation) or take the mark back; saved at once on the stored address. */
  const handleSetCertain = async (m: ApartmentMapping, certain: boolean) => {
    if (!certainty) return;
    const phrase = mappingPhrases(m)[0] ?? m.matchText;
    if (certain) {
      const confirmed = await notify.confirm(
        fill(t.ruleMarkCertainBody, {
          phrase,
          target: ruleTargetText(m, t),
          history: ruleHistoryText(m, t, language),
          section: t.ruleAutoTitle,
        }),
        { title: t.ruleMarkCertainTitle, confirmLabel: t.ruleMarkCertainConfirm, cancelLabel: t.cancel },
      );
      if (!confirmed) return;
    }
    try {
      const stored = await window.electronAPI.setRuleCertain(certainty.adresId, m.id, certain);
      if (!stored) {
        notify.error(t.ruleMarkCertainRefused);
        return;
      }
      certainty.onChanged(stored);
      notify.success(fill(certain ? t.ruleMarkCertainDone : t.ruleUndoCertainDone, { phrase }));
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected));
    }
  };

  const handleDelete = async (m: ApartmentMapping) => {
    if (!(await notify.confirm(t.apartmentMappingConfirmDelete.replace('{name}', m.matchText), { danger: true }))) {
      return;
    }
    await onChange(mappings.filter(x => x.id !== m.id));
  };

  const addButton = (
    <button
      type="button"
      className={inForm ? 'button button-small button-subtle' : 'button button-primary'}
      onClick={() => setFormState({ editing: null })}
      disabled={isSaving}
    >
      <Icon name="plus" size={inForm ? 13 : 14} />{' '}{t.addApartmentMapping}
    </button>
  );

  return (
    <>
      {!inForm && mappings.length === 0 && <div className="panel-intro panel-intro--end">{addButton}</div>}

      {error && (
        <div className="callout callout--danger" role="alert">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">{error}</div>
        </div>
      )}

      {mappings.length > 0 && (
        <div className="list-filter">
          <div className="input-icon">
            <Icon name="search" size={15} />
            <input
              type="text"
              placeholder={t.searchApartmentMappings}
              value={search}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
              aria-label={t.searchApartmentMappings}
            />
          </div>
          <span className="list-filter__count">
            {t.apartmentMappingsCount}: <strong>{visibleMappings.length}</strong> / {mappings.length}
          </span>
          {/* In the modal the button shares the search row; inside a form it follows the list. */}
          {!inForm && addButton}
        </div>
      )}

      {mappings.length > 0 && visibleMappings.length === 0 ? (
        <div className="form-empty">
          <Icon name="search" size={16} />
          {t.noApartmentMappingsFound}
        </div>
      ) : mappings.length > 0 ? (
        /* One card-row per rule: the phrase (a whole payer name plus address —
           it needs the width, so it gets the row's main line), then the
           apartments it points at, each with its account, and the note. */
        <ul className="record-list">
          {visibleMappings.map((m) => {
            const targets = mappingTargets(m);
            const [firstPhrase, ...morePhrases] = mappingPhrases(m);
            const certain = isRuleCertain(m);
            const trust = ruleTrustStats(m);
            const markedOn = certain && m.certain
              ? new Date(m.certain.at).toLocaleDateString(language === 'en' ? 'en-GB' : 'pl-PL')
              : '';
            const marked = !certain || !m.certain
              ? ''
              : m.certain.auto
                ? fill(t.ruleCertainMarkedAuto, { date: markedOn })
                : fill(t.ruleCertainMarked, { who: [markedOn, m.certain.by].filter(Boolean).join(', ') });
            return (
              <li key={m.id} className="record-row record-row--top">
                {/* The apartment leads the row, in a column of its own, so the numbers line up and the long phrase does not push them around. */}
                <div className="record-row__lead">
                  {targets.map((target) => (
                    <span key={target.apartmentNumber} className="apt-chip">
                      <Icon name="home" size={12} />
                      <b>{target.apartmentNumber}</b>
                      {target.kontoLokalu && <span className="apt-chip__account">{target.kontoLokalu}</span>}
                    </span>
                  ))}
                </div>
                <div className="record-row__main">
                  <div className="record-row__title record-row__title--wrap">
                    {firstPhrase ?? m.matchText}
                    {certain && (
                      <>
                        {' '}
                        <span
                          className="form-section__badge is-accent"
                          data-tip={`${t.ruleCertainBadgeTip}${marked ? ` ${marked}` : ''}`}
                        >
                          <Icon name="shield" size={11} /> {t.ruleCertainBadge}
                        </span>
                      </>
                    )}
                  </div>
                  {morePhrases.map((phrase) => (
                    <div key={phrase} className="record-row__note">
                      {t.apartmentMappingAltPhrase.replace('{phrase}', phrase)}
                    </div>
                  ))}
                  {m.recognizedApartment && (
                    <div className="record-row__note">
                      {t.apartmentMappingRecognizedShort.replace('{apartment}', m.recognizedApartment)}
                    </div>
                  )}
                  {(trust.confirmed > 0 || trust.deviated > 0) && (
                    <div className="record-row__note">{ruleHistoryText(m, t, language)}</div>
                  )}
                  {m.note && <div className="record-row__note">{m.note}</div>}
                </div>
                <div className="row-actions">
                  {certainty && (certain || canBeCertain(m)) && (
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={() => void handleSetCertain(m, !certain)}
                      disabled={isSaving}
                      data-tip={certain ? t.ruleUndoCertainTip : t.ruleMarkCertainTip}
                    >
                      <Icon name={certain ? 'undo' : 'shield'} size={13} />{' '}
                      {certain ? t.ruleUndoCertain : t.ruleMarkCertain}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => setFormState({ editing: m })}
                    disabled={isSaving}
                  >
                    <Icon name="edit" size={13} />{' '}{t.edit}
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-icon icon-danger"
                    onClick={() => void handleDelete(m)}
                    disabled={isSaving}
                    aria-label={`${t.delete}: ${m.matchText}`}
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
          <Icon name="clipboard" size={16} />
          {t.noApartmentMappings}
        </div>
      )}

      {inForm && <div>{addButton}</div>}

      {/* In the body: inside a form the editor sits in a scrolling modal body. */}
      {formState &&
        createPortal(
          <ApartmentMappingFormModal
            language={language}
            communityName={communityName}
            editing={formState.editing}
            existing={mappings}
            isSaving={isSaving}
            onSubmit={(entry) => void handleFormSubmit(entry)}
            onCancel={() => setFormState(null)}
          />,
          document.body,
        )}
    </>
  );
};

interface ApartmentMappingsModalProps {
  adres: Adres;
  language: Language;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Per-address modal listing all apartment-number rules, opened from the
 * address list. Saves through updateAdres (re-sending the address's other fields).
 */
export const ApartmentMappingsModal: React.FC<ApartmentMappingsModalProps> = ({
  adres,
  language,
  onClose,
  onSaved,
}) => {
  const t = translations[language];
  const [mappings, setMappings] = useState<ApartmentMapping[]>(adres.apartmentMappings || []);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const persist = async (next: ApartmentMapping[]) => {
    setIsSaving(true);
    setError(null);
    try {
      await window.electronAPI.updateAdres(
        adres.id,
        adres.nazwa,
        adres.alternativeNames || [],
        adres.swrkIdentifiers || [],
        adres.bankId ?? null,
        adres.accountNumbers || [],
        next,
      );
      setMappings(next);
      onSaved();
      return true;
    } catch (e: unknown) {
      setError(ipcErrorMessage(e, t.errorUnexpected));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--2xl" onClick={(e) => e.stopPropagation()}>
        <ModalDismiss onClose={onClose} />
        <ModalHeader icon="clipboard" title={t.apartmentMappingsTitle} subtitle={adres.nazwa} />
        <div className="modal-body modal-body--sectioned">
          <ApartmentMappingsEditor
            language={language}
            mappings={mappings}
            communityName={adres.nazwa}
            onChange={persist}
            isSaving={isSaving}
            error={error}
            certainty={{
              adresId: adres.id,
              onChanged: (rule) => {
                setMappings((prev) => prev.map((m) => (m.id === rule.id ? rule : m)));
                onSaved();
              },
            }}
          />
        </div>
        <ModalFooter onCancel={onClose} cancelLabel={t.close} />
      </div>
    </div>
  );
};
