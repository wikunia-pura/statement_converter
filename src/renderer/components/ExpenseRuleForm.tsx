import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ExpenseRule, Kontrahent } from '../../shared/types';
import type { LoanPart } from '../../shared/loan-instalment';
import type { PastExpense } from '../../shared/payer-history';
import {
  buildExpenseRule,
  conflictingExpenseRule,
  expenseRuleFingerprint,
  expenseRuleFits,
  expenseRuleStats,
  ExpenseText,
  isExpenseRuleCertain,
} from '../../shared/expense-rules';
import {
  ExpenseReading,
  ExpenseRuleWarning,
  expenseRuleWarnings,
  expenseRuleWarningsKey,
} from '../../shared/expense-rule-quality';
import { paymentIntermediary } from '../../shared/rule-phrase';
import { formatRecipientAccount, hasValidCheckDigits, normalizeRecipientAccount } from '../../shared/recipient-account';
import { expenseRuleChangeQuestion, expenseRuleTargetText, fill } from '../ruleTrustText';
import { translations, Language } from '../translations';
import { ipcErrorMessage } from '../ipcError';
import { useNotify } from './Notifications';
import Icon from './Icon';
import SearchableSelect from './SearchableSelect';
import TagInput from './TagInput';
import { FormField } from './FormSection';

/** Accounts or transfers named in one warning; the rest is an ellipsis. */
const SHOWN = 3;

export type ExpenseRuleOwner = Pick<Kontrahent, 'id' | 'nazwa' | 'kontoKontrahenta'>;

/** What the form opens with: a stored rule, or a draft made from a transfer. */
export interface ExpenseRuleDraft {
  account?: string;
  phrases: string[];
  note?: string;
  kontrahentId?: number;
}

export const newExpenseRuleId = (): string =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : `ew-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** One warning as a sentence the user can act on. */
export function expenseRuleWarningText(warning: ExpenseRuleWarning, language: Language): string {
  const t = translations[language];
  const more = (list: ReadonlyArray<unknown>) => (list.length > SHOWN ? '…' : '');
  switch (warning.kind) {
    case 'short-phrase':
      return fill(t.expRuleWarnShortPhrase, { phrase: warning.phrase });
    case 'dated':
      return warning.cleaned
        ? fill(t.ruleWarnDated, { phrase: warning.phrase, cleaned: warning.cleaned })
        : fill(t.expRuleWarnDatedNoCut, { phrase: warning.phrase });
    case 'month':
      return fill(t.expRuleWarnMonth, { phrase: warning.phrase });
    case 'booked-elsewhere':
      return fill(t.expRuleWarnBookedElsewhere, {
        accounts: warning.accounts.slice(0, SHOWN)
          .map(({ account, count, lastMonth }) =>
            fill(t.expRuleWarnBookedElsewhereItem, { account, count, month: lastMonth.split('-').reverse().join('.') }))
          .join('; ') + more(warning.accounts),
      });
    case 'catches-others':
      return fill(t.expRuleWarnCatchesOthers, {
        count: warning.others.length,
        others: warning.others.slice(0, SHOWN)
          .map((other) => `${other.counterparty || other.description} (${other.account})`)
          .join('; ') + more(warning.others),
      });
    case 'loan':
      return t.expRuleWarnLoan;
  }
}

interface ExpenseRuleFormProps {
  language: Language;
  /** Unique per form on screen: the labels' targets are built from it. */
  idPrefix: string;
  /** Every contractor expenses can be booked to: the picker's options, and what a new rule may collide with. */
  contractors: Kontrahent[];
  /** The contractor whose card the form sits in; without it the form has a picker. */
  owner?: ExpenseRuleOwner;
  draft: ExpenseRuleDraft;
  /** The stored rule being edited, with the contractor it belongs to. */
  edited?: { rule: ExpenseRule; owner: ExpenseRuleOwner };
  /** The transfer the rule is made from; the rule must catch it. */
  row?: ExpenseText;
  loanPart?: LoanPart;
  /** The statement's other matched expenses. */
  payments?: ReadonlyArray<ExpenseReading>;
  /** Past expenses of the community, where they can be read. */
  loadPast?: () => Promise<ReadonlyArray<PastExpense> | undefined>;
  saveLabel?: string;
  /** Save the draft as it opens; the form stays only when something about it has to be looked at. */
  saveAtOnce?: boolean;
  /** Throws when the rule could not be saved; the form then stays open with the reason. */
  onSave: (kontrahentId: number, rule: ExpenseRule) => void | Promise<void>;
  onCancel: () => void;
}

/**
 * One expense rule: the recipient's account or a phrase, and the contractor its
 * transfers are booked to. Shared by the acceptance screen and the contractor's card.
 */
const ExpenseRuleForm: React.FC<ExpenseRuleFormProps> = ({
  language,
  idPrefix,
  contractors,
  owner: fixedOwner,
  draft,
  edited,
  row,
  loanPart,
  payments,
  loadPast,
  saveLabel,
  saveAtOnce,
  onSave,
  onCancel,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const [kontrahentId, setKontrahentId] = useState<number | null>(draft.kontrahentId ?? null);
  const [account, setAccount] = useState(draft.account ? formatRecipientAccount(draft.account) : '');
  const [phrases, setPhrases] = useState(draft.phrases);
  const [note, setNote] = useState(draft.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<ExpenseRuleWarning[]>([]);
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const owner = fixedOwner ?? contractors.find((contractor) => contractor.id === kontrahentId);
  const options = useMemo(
    () => contractors.map((contractor) => ({
      value: String(contractor.id),
      label: contractor.nazwa,
      hint: contractor.kontoKontrahenta,
      keywords: (contractor.alternativeNames ?? []).join(' '),
    })),
    [contractors],
  );

  // Any change makes the shown warnings about something else.
  const changed = () => {
    setError(null);
    setWarnings([]);
    setAcknowledged(null);
  };

  const callout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (warnings.length) callout.current?.scrollIntoView({ block: 'nearest' });
  }, [warnings]);

  const problem = (rule: ExpenseRule | null): string | null => {
    if (account.trim()) {
      const typed = normalizeRecipientAccount(account);
      // The number the form opened with came from a transfer; only a typed one can hold a typo.
      if (!typed || (typed !== draft.account && !hasValidCheckDigits(typed))) return t.expRuleAccountInvalid;
    }
    if (!rule) return t.expRuleEmpty;
    if (!owner) return t.expRuleNoContractor;
    if (!owner.kontoKontrahenta.trim()) return t.expRuleNoContractorAccount;
    if (!rule.account) {
      const intermediary = rule.phrases.map((phrase) => paymentIntermediary(phrase)).find(Boolean);
      if (intermediary) return fill(t.expRuleIntermediary, { name: intermediary });
    }
    if (row && !expenseRuleFits(rule, row)) return t.expRuleMissesRow;
    const known = edited && edited.owner.id !== owner.id
      ? contractors.map((contractor) => (contractor.id === edited.owner.id
        ? { ...contractor, reguly: contractor.reguly?.filter((stored) => stored.id !== edited.rule.id) }
        : contractor))
      : contractors;
    const conflict = conflictingExpenseRule(rule, owner, known);
    return conflict ? fill(t.expRuleConflict, { target: expenseRuleTargetText(conflict.contractor) }) : null;
  };

  const save = async () => {
    const rule = buildExpenseRule({
      ...(edited?.rule ?? {}),
      id: edited?.rule.id ?? newExpenseRuleId(),
      account: account.trim() || undefined,
      phrases,
      note: note.trim() || undefined,
    });
    const found = problem(rule);
    if (found || !rule || !owner) {
      setError(found);
      return;
    }
    setSaving(true);
    try {
      const past = loadPast ? await loadPast() : undefined;
      const doubts = expenseRuleWarnings(rule, owner.kontoKontrahenta, { past: past ?? [], payments, loanPart });
      const key = expenseRuleWarningsKey(doubts);
      if (doubts.length > 0 && key !== acknowledged) {
        setWarnings(doubts);
        setAcknowledged(key);
        return;
      }
      if (edited) {
        const { confirmed } = expenseRuleStats(edited.rule, edited.owner);
        const kept = expenseRuleFingerprint(edited.rule, edited.owner) === expenseRuleFingerprint(rule, owner)
          && edited.owner.id === owner.id;
        if (!kept && (confirmed > 0 || isExpenseRuleCertain(edited.rule, edited.owner))) {
          const agreed = await notify.confirm(expenseRuleChangeQuestion(edited, { rule, owner }, t, language), {
            title: t.ruleChangeTitle,
            confirmLabel: t.ruleChangeConfirm,
            cancelLabel: t.cancel,
          });
          if (!agreed) return;
        }
      }
      await onSave(owner.id, rule);
    } catch (err) {
      setError(ipcErrorMessage(err, t.errorUnexpected));
    } finally {
      setSaving(false);
    }
  };

  const savedAtOnce = useRef(false);
  useEffect(() => {
    if (!saveAtOnce || savedAtOnce.current) return;
    savedAtOnce.current = true;
    void save();
    // Once, with the draft the form opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dated = warnings.find((w): w is Extract<ExpenseRuleWarning, { kind: 'dated' }> => w.kind === 'dated' && w.cleaned !== null);

  return (
    <fieldset className="form-lock" disabled={saving}>
      <div className="inline-form">
      {!fixedOwner && (
        <FormField label={t.expRuleContractor} required>
          <SearchableSelect
            value={kontrahentId}
            options={options}
            onChange={(value) => { setKontrahentId(value ? Number(value) : null); changed(); }}
            placeholder={t.addAlternativeNameContractorPlaceholder}
            ariaLabel={t.expRuleContractor}
            disabled={saving}
            overlay
          />
        </FormField>
      )}
      <FormField label={t.expRuleAccount} htmlFor={`${idPrefix}-account`} hint={t.expRuleAccountHint}>
        <input
          id={`${idPrefix}-account`}
          type="text"
          className="input input-mono"
          value={account}
          placeholder={t.expRuleAccountPlaceholder}
          onChange={(e) => { setAccount(e.target.value); changed(); }}
        />
      </FormField>
      <FormField label={t.expRulePhrases} htmlFor={`${idPrefix}-phrases`} hint={t.expRulePhrasesHint}>
        <TagInput
          id={`${idPrefix}-phrases`}
          values={phrases}
          onChange={(values) => { setPhrases(values); changed(); }}
          placeholder={t.expRulePhrasePlaceholder}
          addLabel={t.add}
          removeLabel={t.delete}
        />
      </FormField>
      <FormField label={t.apartmentMappingNote} htmlFor={`${idPrefix}-note`} error={error}>
        <input
          id={`${idPrefix}-note`}
          type="text"
          className="input"
          value={note}
          placeholder={t.expRuleNotePlaceholder}
          onChange={(e) => setNote(e.target.value)}
        />
      </FormField>
      {warnings.length > 0 && (
        <div ref={callout} className="callout callout--warning" role="alert">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">
            <div className="callout__title">{t.ruleWarnTitle}</div>
            <ul className="rule-warnings__list">
              {warnings.map((warning, i) => <li key={i}>{expenseRuleWarningText(warning, language)}</li>)}
            </ul>
            <div>{t.ruleWarnConfirmHint}</div>
            {dated?.cleaned && (
              <div className="callout__actions">
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => {
                    const { phrase, cleaned } = dated;
                    setPhrases((prev) => prev.map((value) => (value === phrase ? cleaned! : value)));
                    changed();
                  }}
                >
                  <Icon name="check" size={13} /> {t.ruleWarnCutDate}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="inline-form__actions">
        <button type="button" className="button button-small button-secondary" onClick={onCancel}>{t.cancel}</button>
        <button type="button" className="button button-small button-success" onClick={() => void save()}>
          <Icon name={saving ? 'loader' : 'check'} size={14} className={saving ? 'icon-spin' : undefined} />{' '}
          {warnings.length > 0 ? t.ruleWarnSaveAnyway : saveLabel ?? t.expRuleSave}
        </button>
      </div>
      </div>
    </fieldset>
  );
};

export default ExpenseRuleForm;
