import React from 'react';
import { ApartmentMapping } from '../../shared/types';
import { isRuleCertain, mappingTargets, ruleTrustStats } from '../../shared/apartment-mapping';
import { translations, Language } from '../translations';
import { fill, monthsLabel } from '../ruleTrustText';
import Icon from './Icon';

/** What the form for a new rule knows of the rules that exist already. */
export type RuleOwnerHint =
  | { status: 'searching' }
  | { status: 'unavailable' }
  /** This payer's own rule, told by the name or by AI. */
  | { status: 'found'; rule: ApartmentMapping; by: 'name' | 'ai' }
  /** Nobody was recognised as the same payer, but the apartment has rules. */
  | { status: 'apartment'; apartment: string; rules: ApartmentMapping[] };

/** The hint about the rules as they are now: another card may have changed them, or they may be gone. */
export function currentHint(hint: RuleOwnerHint, rules: ReadonlyArray<ApartmentMapping>): RuleOwnerHint | null {
  const now = (rule: ApartmentMapping) => rules.find((each) => each.id === rule.id);
  if (hint.status === 'found') {
    const rule = now(hint.rule);
    return rule ? { ...hint, rule } : null;
  }
  if (hint.status === 'apartment') {
    const left = hint.rules.flatMap((rule) => now(rule) ?? []);
    return left.length ? { ...hint, rules: left } : null;
  }
  return hint;
}

/** Rules named in one note; the rest is an ellipsis. */
const RULES_SHOWN = 3;

interface RuleOwnerNoteProps {
  language: Language;
  hint: RuleOwnerHint;
  /** The rule the phrase is being added to ('' until one is picked), or null for a new rule. */
  appendId: string | null;
  disabled: boolean;
  onAppendTo: (rule: ApartmentMapping) => void;
}

const RuleOwnerNote: React.FC<RuleOwnerNoteProps> = ({ language, hint, appendId, disabled, onAppendTo }) => {
  const t = translations[language];
  if (hint.status === 'searching' || hint.status === 'unavailable') {
    if (appendId) return null;
    const searching = hint.status === 'searching';
    return (
      <div className="review-card__manual-hint">
        <Icon name={searching ? 'loader' : 'info'} size={12} className={searching ? 'icon-spin' : undefined} />{' '}
        {searching ? t.ruleOwnerSearching : t.ruleOwnerUnavailable}
      </div>
    );
  }

  const rules = hint.status === 'found' ? [hint.rule] : hint.rules;
  const only = rules.length === 1 ? rules[0] : null;
  const chosen = only !== null && appendId === only.id;
  // Another rule is being added to, or an apartment's note has served its purpose.
  if (appendId && !(chosen && hint.status === 'found')) return null;

  const text = hint.status === 'found'
    ? fill(hint.by === 'ai' ? t.ruleOwnerAi : t.ruleOwnerName, {
      rule: hint.rule.matchText,
      apartments: mappingTargets(hint.rule).map((target) => target.apartmentNumber).join(', '),
    })
    : fill(!only ? t.ruleOwnerApartmentMany : isRuleCertain(only) ? t.ruleOwnerApartmentCertain : t.ruleOwnerApartment, {
      apartment: hint.apartment,
      rules: rules.slice(0, RULES_SHOWN).map((rule) => `„${rule.matchText}”`).join(', ') + (rules.length > RULES_SHOWN ? '…' : ''),
    });
  const confirmed = hint.status === 'found' ? ruleTrustStats(hint.rule).confirmed : 0;
  const next = hint.status !== 'found' ? '' : [
    chosen ? t.ruleOwnerChosen : '',
    isRuleCertain(hint.rule) ? t.ruleOwnerCertain
      : confirmed ? fill(t.ruleOwnerConfirmed, { months: monthsLabel(confirmed, language) }) : '',
  ].filter(Boolean).join(' ');
  return (
    <div className="callout">
      <Icon name="info" size={16} />
      <div className="callout__body">
        <div>{text}{next && ` ${next}`}</div>
        {only && !chosen && (
          <div className="callout__actions">
            <button type="button" className="button button-small button-secondary" onClick={() => onAppendTo(only)} disabled={disabled}>
              <Icon name="plus" size={13} /> {fill(t.ruleWarnAppendTo, { rule: only.matchText })}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default RuleOwnerNote;
