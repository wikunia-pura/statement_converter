import React, { useEffect, useRef } from 'react';
import { ApartmentMapping } from '../../shared/types';
import { RuleWarning } from '../../shared/rule-quality';
import { mappingTargets } from '../../shared/apartment-mapping';
import { translations, Language } from '../translations';
import Icon from './Icon';

/** "12 (204-000012), 203" — where a rule books, for naming it in a warning. */
const ruleTargetsLabel = (rule: ApartmentMapping): string =>
  mappingTargets(rule)
    .map((target) => (target.kontoLokalu ? `${target.apartmentNumber} (${target.kontoLokalu})` : target.apartmentNumber))
    .join(', ');

/** Transfers or apartments named in one warning; the rest is an ellipsis. */
const OTHERS_SHOWN = 3;

/** Placeholders filled without String.replace's `$` patterns: phrases are bank text. */
const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));

/** One warning as a sentence the user can act on. */
export function ruleWarningText(warning: RuleWarning, language: Language): string {
  const t = translations[language];
  switch (warning.kind) {
    case 'short-phrase':
      return t.ruleWarnShortPhrase.replace('{phrase}', warning.phrase);
    case 'dated':
      return warning.cleaned
        ? fill(t.ruleWarnDated, { phrase: warning.phrase, cleaned: warning.cleaned })
        : fill(t.ruleWarnDatedNoCut, { phrase: warning.phrase });
    case 'month':
      return fill(t.ruleWarnMonth, { phrase: warning.phrase });
    case 'no-payer':
      return fill(t.ruleWarnNoPayer, { phrase: warning.phrase });
    case 'catches-others':
      return fill(t.ruleWarnCatchesOthers, {
        phrase: warning.phrase,
        count: warning.others.length,
        others: warning.others
          .slice(0, OTHERS_SHOWN)
          .map((other) => `${other.payer} (${other.apartment})`)
          .join('; ') + (warning.others.length > OTHERS_SHOWN ? '…' : ''),
      });
    case 'pays-for-many':
      return fill(t.ruleWarnPaysForMany, { phrase: warning.phrase, name: warning.name });
    case 'booked-elsewhere':
      return fill(t.ruleWarnBookedElsewhere, {
        phrase: warning.phrase,
        apartments: warning.apartments
          .slice(0, OTHERS_SHOWN)
          .map(({ account, count, lastMonth, apartment }) =>
            fill(t.ruleWarnBookedElsewhereItem, { apartment, account, count, month: lastMonth.split('-').reverse().join('.') }))
          .join('; ') + (warning.apartments.length > OTHERS_SHOWN ? '…' : ''),
      });
    case 'overlap':
      return t.ruleWarnOverlap
        .replace('{phrase}', warning.phrase)
        .replace('{other}', warning.otherPhrase)
        .replace('{targets}', ruleTargetsLabel(warning.other));
    case 'near-duplicate':
      return (warning.sameTargets ? t.ruleWarnNearDuplicateSame : t.ruleWarnNearDuplicate)
        .replace('{phrase}', warning.phrase)
        .replace('{other}', warning.otherPhrase)
        .replace('{targets}', ruleTargetsLabel(warning.other));
    case 'account-width':
      return t.ruleWarnAccountWidth
        .replace('{account}', warning.account)
        .replace('{width}', String(warning.width))
        .replace('{expected}', warning.expected.join(t.ruleWarnOr));
    case 'fixed-account':
      return fill(warning.derivable ? t.ruleWarnFixedAccount : t.ruleWarnFixedFund, {
        account: warning.account,
        apartment: warning.apartment,
      });
  }
}

interface RuleWarningsCalloutProps {
  language: Language;
  warnings: ReadonlyArray<RuleWarning>;
  /**
   * Offered on a near duplicate that books the same apartments: add the phrase to
   * that rule instead of saving a second rule for the same payer.
   */
  onAppendTo?: (rule: ApartmentMapping) => void;
  /** Offered on a phrase with a date at its end: use the phrase without it. */
  onReplacePhrase: (from: string, to: string) => void;
}

/**
 * What looks off about a rule about to be saved. Shown on the first click of
 * Save; the form's button then reads "Save anyway" and the second click saves.
 */
const RuleWarningsCallout: React.FC<RuleWarningsCalloutProps> = ({ language, warnings, onAppendTo, onReplacePhrase }) => {
  const t = translations[language];
  // The form is often taller than the screen: a warning below the fold would leave
  // only "Save anyway" in sight, with nothing saying why.
  const callout = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (warnings.length) callout.current?.scrollIntoView({ block: 'nearest' });
  }, [warnings]);
  if (warnings.length === 0) return null;
  const appendTarget = onAppendTo
    ? warnings.find((w): w is Extract<RuleWarning, { kind: 'near-duplicate' }> => w.kind === 'near-duplicate' && w.sameTargets)
    : undefined;
  const dated = warnings.find((w): w is Extract<RuleWarning, { kind: 'dated' }> => w.kind === 'dated' && w.cleaned !== null);
  return (
    <div ref={callout} className="callout callout--warning" role="alert">
      <Icon name="alert-triangle" size={16} />
      <div className="callout__body">
        <div className="callout__title">{t.ruleWarnTitle}</div>
        <ul className="rule-warnings__list">
          {warnings.map((warning, i) => (
            <li key={i}>{ruleWarningText(warning, language)}</li>
          ))}
        </ul>
        <div>{t.ruleWarnConfirmHint}</div>
        {dated && dated.cleaned && (
          <div className="callout__actions">
            <button type="button" className="button button-small button-secondary" onClick={() => onReplacePhrase(dated.phrase, dated.cleaned!)}>
              <Icon name="check" size={13} /> {t.ruleWarnCutDate}
            </button>
          </div>
        )}
        {appendTarget && onAppendTo && (
          <div className="callout__actions">
            <button type="button" className="button button-small button-secondary" onClick={() => onAppendTo(appendTarget.other)}>
              <Icon name="plus" size={13} /> {t.ruleWarnAppendTo.replace('{rule}', appendTarget.other.matchText)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default RuleWarningsCallout;
