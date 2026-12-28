import React, { useMemo, useState } from 'react';
import type { ExpenseRule, Kontrahent, KontrahentTyp } from '../../shared/types';
import {
  expenseRuleFingerprint,
  expenseRuleLabel,
  expenseRuleStats,
  isExpenseRuleCertain,
  takesExpenses,
} from '../../shared/expense-rules';
import { formatRecipientAccount } from '../../shared/recipient-account';
import { expenseRuleHistoryText, expenseRuleTargetText, fill } from '../ruleTrustText';
import { translations, Language } from '../translations';
import { ipcErrorMessage } from '../ipcError';
import { useNotify } from './Notifications';
import ExpenseRuleForm from './ExpenseRuleForm';
import { FormSection } from './FormSection';
import Icon from './Icon';

interface ExpenseRulesSectionProps {
  language: Language;
  /** The contractor as the form has it now; id 0 for one not saved yet. */
  owner: { id: number; nazwa: string; kontoKontrahenta: string; typy: KontrahentTyp[] };
  /** The contractor as stored; undefined for a new one. */
  stored?: Kontrahent;
  contractors: Kontrahent[];
  rules: ExpenseRule[];
  onChange: (rules: ExpenseRule[]) => void;
  /** A rule's certainty was changed in the database, at once and apart from the form. */
  onCertaintySaved: (rule: ExpenseRule) => void;
  /** Whether a rule form is open: its content is not in `rules` yet. */
  onEditingChange: (editing: boolean) => void;
}

/**
 * The expense rules of one contractor, inside its form. Rules are saved together with
 * the contractor; only the certainty goes to the database straight away, like it does
 * for apartment rules.
 */
const ExpenseRulesSection: React.FC<ExpenseRulesSectionProps> = ({
  language,
  owner,
  stored,
  contractors,
  rules,
  onChange,
  onCertaintySaved,
  onEditingChange,
}) => {
  const t = translations[language];
  const notify = useNotify();
  const [open, setOpen] = useState<ExpenseRule | 'new' | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const show = (next: ExpenseRule | 'new' | null) => {
    setOpen(next);
    onEditingChange(next !== null);
  };

  // What a rule may collide with: everyone's stored rules, and this contractor's as edited here.
  const known = useMemo(
    () => [
      ...contractors.filter((contractor) => contractor.id !== owner.id),
      { ...owner, reguly: rules } as Kontrahent,
    ],
    [contractors, owner, rules],
  );

  const accountChanged = !!stored && stored.kontoKontrahenta.trim() !== owner.kontoKontrahenta.trim();
  const losesTrust = !!stored && accountChanged && (stored.reguly ?? []).some((rule) =>
    isExpenseRuleCertain(rule, stored) || expenseRuleStats(rule, stored).confirmed > 0);
  // The database holds this very rule, so its certainty can be changed there.
  const isStored = (rule: ExpenseRule) => !!stored && (stored.reguly ?? []).some((other) =>
    other.id === rule.id && expenseRuleFingerprint(other, stored) === expenseRuleFingerprint(rule, owner));

  const save = (rule: ExpenseRule) => {
    onChange(rules.some((other) => other.id === rule.id)
      ? rules.map((other) => (other.id === rule.id ? rule : other))
      : [...rules, rule]);
    show(null);
  };

  const setCertain = async (rule: ExpenseRule, certain: boolean) => {
    const phrase = expenseRuleLabel(rule);
    if (certain) {
      const confirmed = await notify.confirm(
        fill(t.expRuleMarkCertainBody, {
          phrase,
          target: expenseRuleTargetText(owner),
          history: expenseRuleHistoryText(rule, owner, t, language),
          section: t.ruleAutoTitle,
        }),
        { title: t.ruleMarkCertainTitle, confirmLabel: t.ruleMarkCertainConfirm, cancelLabel: t.cancel },
      );
      if (!confirmed) return;
    }
    setIsSaving(true);
    try {
      const saved = await window.electronAPI.setExpenseRuleCertain(owner.id, rule.id, certain);
      if (!saved) {
        notify.error(t.expRuleMarkCertainRefused);
        return;
      }
      onCertaintySaved(saved);
      notify.success(fill(certain ? t.expRuleMarkCertainDone : t.expRuleUndoCertainDone, { phrase }));
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected));
    } finally {
      setIsSaving(false);
    }
  };

  const form = (edited: ExpenseRule | null) => (
    <ExpenseRuleForm
      language={language}
      idPrefix="kontrahent-regula"
      contractors={known}
      owner={owner}
      draft={edited ?? { phrases: [] }}
      edited={edited ? { rule: edited, owner } : undefined}
      saveLabel={t.expRulesApply}
      onSave={(_id, rule) => save(rule)}
      onCancel={() => show(null)}
    />
  );

  const busy = isSaving || open !== null;

  return (
    <FormSection icon="clipboard" title={t.expRulesSection} description={t.expRulesSectionDesc}>
      {!takesExpenses(owner) && rules.length > 0 && <div className="form-field__hint">{t.expRulesTypIgnored}</div>}
      {losesTrust && (
        <div className="callout callout--warning">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">{t.expRulesAccountResets}</div>
        </div>
      )}
      {rules.length > 0 ? (
        <ul className="record-list">
          {rules.map((rule) => {
            if (open !== null && open !== 'new' && open.id === rule.id) return <li key={rule.id}>{form(rule)}</li>;
            const certain = isExpenseRuleCertain(rule, owner);
            const { confirmed, deviated } = expenseRuleStats(rule, owner);
            const markedOn = certain && rule.certain
              ? new Date(rule.certain.at).toLocaleDateString(language === 'en' ? 'en-GB' : 'pl-PL')
              : '';
            const marked = !certain || !rule.certain
              ? ''
              : rule.certain.auto
                ? fill(t.ruleCertainMarkedAuto, { date: markedOn })
                : fill(t.ruleCertainMarked, { who: [markedOn, rule.certain.by].filter(Boolean).join(', ') });
            const [title, ...more] = rule.account ? [formatRecipientAccount(rule.account), ...rule.phrases] : rule.phrases;
            return (
              <li key={rule.id} className="record-row record-row--top">
                <div className="record-row__main">
                  <div className="record-row__title record-row__title--wrap">
                    {title}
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
                  {more.map((phrase) => <div key={phrase} className="record-row__note">„{phrase}”</div>)}
                  {(confirmed > 0 || deviated > 0) && (
                    <div className="record-row__note">{expenseRuleHistoryText(rule, owner, t, language)}</div>
                  )}
                  {rule.note && <div className="record-row__note">{rule.note}</div>}
                </div>
                <div className="row-actions">
                  {isStored(rule) && takesExpenses(owner) && (
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={() => void setCertain(rule, !certain)}
                      disabled={busy}
                      data-tip={certain ? t.ruleUndoCertainTip : t.expRuleMarkCertainTip}
                    >
                      <Icon name={certain ? 'undo' : 'shield'} size={13} />{' '}
                      {certain ? t.ruleUndoCertain : t.ruleMarkCertain}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => show(rule)}
                    disabled={busy}
                  >
                    <Icon name="edit" size={13} />{' '}{t.edit}
                  </button>
                  <button
                    type="button"
                    className="button button-ghost button-icon icon-danger"
                    onClick={() => onChange(rules.filter((other) => other.id !== rule.id))}
                    disabled={busy}
                    aria-label={`${t.delete}: ${expenseRuleLabel(rule)}`}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        open === null && <div className="form-empty">{t.expRulesEmpty}</div>
      )}
      {open === 'new' ? form(null) : (
        <div>
          <button type="button" className="button button-small button-secondary" onClick={() => show('new')} disabled={busy}>
            <Icon name="plus" size={13} />{' '}{t.expRulesAdd}
          </button>
        </div>
      )}
    </FormSection>
  );
};

export default ExpenseRulesSection;
