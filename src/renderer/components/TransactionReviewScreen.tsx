import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ConversionReviewData, ReviewDecision, TransactionForReview, Kontrahent, KontrahentTyp, ExpenseRule, ApartmentMapping, ApartmentMappingTarget, ContractorSortOrder, DEFAULT_ACCOUNT_CONFIG, DroppedStatementLine, ReviewHoldReason } from '../../shared/types';
import { composeApartmentAccount, isLetteredApartment, resolveApartmentAccount } from '../../shared/apartment-account';
import { RuleContext, RuleWarning, accountWidthDoubt, knownAccountWidths, ruleWarnings, ruleWarningsKey } from '../../shared/rule-quality';
import { RulePhraseAnswer, paymentIntermediary, suggestRulePhrase } from '../../shared/rule-phrase';
import { usePastBookings } from '../hooks/usePastBookings';
import RuleWarningsCallout from './RuleWarnings';
import {
  buildApartmentMapping,
  canBeCertain,
  conflictingRule,
  isRuleCertain,
  losesRuleTrust,
  mappingPhrases,
  mappingTargets,
  normalizeRecognizedApartment,
  phraseNeedle,
  phraseOccursIn,
  ruleTrustStats,
  shouldAskBeforeDeviating,
  shouldSuggestCertain,
} from '../../shared/apartment-mapping';
import { answerAgreesWithRule } from '../../shared/rule-trust';
import {
  ExpenseRuleHit,
  answerAgreesWithExpenseRule,
  expenseRuleKey,
  expenseRuleLabel,
  expenseRuleStats,
  indexExpenseRules,
  isExpenseRuleCertain,
  isSuspenseContractor,
  shouldAskBeforeDeviatingExpense,
  takesExpenses,
} from '../../shared/expense-rules';
import { ExpenseReading } from '../../shared/expense-rule-quality';
import { PastPayments } from '../../shared/payer-history';
import { previousExpenseChoice, previousIncomeChoice } from '../../shared/previous-choice';
import { RULE_TRUST_MONTHS } from '../../shared/apartment-mapping';
import {
  expenseRuleHistoryText,
  expenseRuleTargetText,
  fill,
  monthsLabel,
  ruleChangeQuestion,
  ruleHistoryText,
  ruleTargetText,
} from '../ruleTrustText';
import ExpenseRuleForm, { ExpenseRuleDraft } from './ExpenseRuleForm';
import { dismissRuleProposal, isRuleProposalDismissed } from '../ruleProposals';
import ApartmentTargetsEditor, {
  ApartmentTargetDraft,
  apartmentTargetDrafts,
  apartmentTargetsFromDrafts,
  validateApartmentTargets,
} from './ApartmentTargetsEditor';
import { translations, Language } from '../translations';
import { searchTransactionInPdf, PdfSearchMatch } from '../../shared/pdf-search';
import { checkCutInPdf } from '../../shared/pdf-cut-check';
import { useNotify } from './Notifications';
import Icon from './Icon';
import SearchableSelect, { SearchableOption } from './SearchableSelect';
import TagInput from './TagInput';
import ChoiceCards from './ChoiceCards';
import { ModalFooter, ModalHeader } from './Modal';
import { FormField, FormRow, FormSection } from './FormSection';
import { ipcErrorMessage } from '../ipcError';
import { Spinner } from './Loader';
import { useAsystent, useAsystentEkran } from '../asystent/AsystentContext';
import { opisPrzegladu } from '../../shared/asystent/ekran-przegladu';
import {
  RECOGNITION_REPORT_COMMENT_MAX,
  RecognitionReportRequest,
  RecognitionReportResult,
  rulesMatchingRow,
} from '../../shared/recognition-report';

/** Card text for a row held for review whatever it matched. */
const HOLD_REASON_KEYS = {
  'reversal': 'revHoldReversal',
  'batch-booking': 'revHoldBatch',
  'invalid-account': 'revHoldInvalidAccount',
  'ai-answer-missing': 'revHoldAiMissing',
  'glued-name': 'revHoldGluedName',
  'short-name': 'revHoldShortName',
  'foreign-address': 'revHoldForeignAddress',
  'virtual-account-debit': 'revHoldVirtualAccountDebit',
  'truncated-field': 'revHoldTruncatedField',
  'title-account': 'revHoldTitleAccount',
  'loan-choice': 'revHoldLoanChoice',
} as const satisfies Record<ReviewHoldReason, string>;

/** Why a statement line could not be read, as listed above the review. */
const DROPPED_REASON_KEYS = {
  amount: 'revDroppedReasonAmount',
  structure: 'revDroppedReasonStructure',
  direction: 'revDroppedReasonDirection',
  date: 'revDroppedReasonDate',
  error: 'revDroppedReasonError',
} as const satisfies Record<DroppedStatementLine['reason'], string>;

/**
 * The apartment number this row was read as before any rule took part — what a
 * rule's "rozpoznany lokal" is compared with: null when it was read as none, and
 * undefined when it is not known. A row a rule on its phrase alone answered was
 * never read (the rule fires first), so what it would read as cannot be said here.
 */
const rowReading = (trn: TransactionForReview): string | null | undefined => {
  if (trn.extracted.recognizedApartment) return normalizeRecognizedApartment(trn.extracted.recognizedApartment);
  if (trn.extracted.matchedByManualMapping) return undefined;
  return normalizeRecognizedApartment(trn.extracted.apartmentNumber);
};

/** The phrase of the rule that this row's text contains — or the rule's first one. */
const rulePhraseFor = (rule: ApartmentMapping, trn: TransactionForReview): string => {
  const phrases = mappingPhrases(rule);
  return phrases.find((phrase) => phraseOccursIn(trn, [phrase])) ?? phrases[0] ?? rule.matchText;
};

// Sort a contractor pick-list per the user's preferred order. Names use a
// True when a contractor holds the given role. Missing/empty typy ⇒ ['Kontrahent'].
const hasTyp = (k: Kontrahent, t: KontrahentTyp): boolean =>
  (k.typy && k.typy.length > 0 ? k.typy : ['Kontrahent']).includes(t);

// Polish-locale compare; account numbers use a numeric-aware compare so
// "9" < "10". Returns a new array (does not mutate the input).
const sortKontrahenci = (list: Kontrahent[], order: ContractorSortOrder): Kontrahent[] => {
  const byName = (a: Kontrahent, b: Kontrahent) =>
    (a.nazwa || '').localeCompare(b.nazwa || '', 'pl', { sensitivity: 'base' });
  const byAccount = (a: Kontrahent, b: Kontrahent) =>
    (a.kontoKontrahenta || '').localeCompare(b.kontoKontrahenta || '', undefined, { numeric: true });
  const sorted = [...list];
  switch (order) {
    case 'name-desc':
      return sorted.sort((a, b) => byName(b, a));
    case 'account-asc':
      return sorted.sort(byAccount);
    case 'account-desc':
      return sorted.sort((a, b) => byAccount(b, a));
    case 'name-asc':
    default:
      return sorted.sort(byName);
  }
};

/** A contractor as a pick-list option, searchable by name, alternative spellings, NIP and account. */
const contractorOption = (k: Kontrahent): SearchableOption => ({
  value: String(k.id),
  label: k.kontoKontrahenta ? `${k.nazwa} (${k.kontoKontrahenta})` : k.nazwa,
  hint:
    [k.nip ? `NIP: ${k.nip}` : '', (k.alternativeNames ?? []).join(', ')].filter(Boolean).join(' · ') ||
    undefined,
  keywords: [k.nip ?? '', k.kontoKontrahenta ?? '', ...(k.alternativeNames ?? [])].join(' '),
});

// SearchableContractorSelect component
interface SearchableContractorSelectProps {
  /**
   * The list's options, built once by the review screen: every card has one to
   * three of these pickers, and each used to map the whole contractor list
   * itself — hundreds of cards times hundreds of contractors on opening.
   */
  options: SearchableOption[];
  selectedContractorId: number | null;
  onChange: (contractorId: number | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  disabled?: boolean;
}

/**
 * A contractor (or an "other income / cost" entry) for one row — the app's
 * SearchableSelect, searchable by name, alternative spellings, NIP and account,
 * in the order the list was sorted by the user's preference.
 */
const SearchableContractorSelect: React.FC<SearchableContractorSelectProps> = ({
  options,
  selectedContractorId,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled = false,
}) => {
  const withNone = useMemo(() => [{ value: '', label: placeholder }, ...options], [options, placeholder]);
  return (
    <SearchableSelect
      overlay
      value={selectedContractorId != null ? String(selectedContractorId) : ''}
      options={withNone}
      onChange={(v) => onChange(v ? Number(v) : null)}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyText={emptyText}
      disabled={disabled}
      ariaLabel={placeholder}
      menuMinWidth={320}
    />
  );
};

// PdfPanel sub-component - shows PDF search result
interface PdfPanelProps {
  language: Language;
  searchResult: PdfSearchMatch | null;
  searching: boolean;
  searchField: string; // which field triggered the search
  onClose: () => void;
  highlightTokens: string[];
}

const PdfPanel: React.FC<PdfPanelProps> = ({ language, searchResult, searching, searchField, onClose, highlightTokens }) => {
  const t = translations[language];
  const closeButton = (
    <button
      type="button"
      className="button button-ghost button-icon pdf-panel__close"
      onClick={onClose}
      data-tip={t.close}
      aria-label={t.close}
    >
      <Icon name="x" size={14} />
    </button>
  );

  if (searching) {
    return (
      <div className="pdf-panel pdf-panel--info" role="status">
        <div className="pdf-panel__head">
          <span className="pdf-panel__title">
            <Icon name="loader" size={14} className="icon-spin" /> {t.revPdfSearching}
          </span>
          {closeButton}
        </div>
      </div>
    );
  }

  if (!searchResult) {
    return (
      <div className="pdf-panel pdf-panel--danger" role="status">
        <div className="pdf-panel__head">
          <span className="pdf-panel__title">
            <Icon name="alert-circle" size={14} /> {t.revPdfNotFound}
          </span>
          {closeButton}
        </div>
        <div className="pdf-panel__text">{t.revPdfNotFoundText}</div>
      </div>
    );
  }

  // Highlight matching tokens in the text
  const highlightText = (text: string): React.ReactNode => {
    if (highlightTokens.length === 0) return text;

    const escapedTokens = highlightTokens.map(tok => tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // Split on the tokens (capturing group keeps them). Membership is tested
    // against a Set — NOT regex.test(), whose global-flag lastIndex is stateful
    // across calls and would mis-classify parts.
    const parts = text.split(new RegExp(`(${escapedTokens.join('|')})`, 'gi'));
    const tokenSet = new Set(highlightTokens.map(tok => tok.toLowerCase()));

    return parts.map((part, i) => {
      if (part && tokenSet.has(part.toLowerCase())) {
        return <mark key={i} className="pdf-panel__hit">{part}</mark>;
      }
      return part;
    });
  };

  const lines = searchResult.matchedText.split('\n');
  const { coreLineStart, coreLineEnd } = searchResult;

  // Detect transaction boundaries — lines starting with DD.MM.YYYY followed by ID+type
  const isTransactionStart = (line: string): boolean => {
    return /^\d{2}\.\d{2}\.\d{4}[A-Z0-9]{10,}/.test(line.trim());
  };

  // Split lines into: before-context, core match, after-context
  const beforeLines = lines.slice(0, coreLineStart);
  const coreLines = lines.slice(coreLineStart, coreLineEnd + 1);
  const afterLines = lines.slice(coreLineEnd + 1);

  // Render a set of lines with transaction separators
  const renderLinesWithSeparators = (
    lineArr: string[],
    prefix: string,
    lineClass: string,
    highlight: boolean,
  ) => {
    const elements: React.ReactNode[] = [];
    lineArr.forEach((line, i) => {
      // Add separator before transaction starts (but not the very first line)
      if (i > 0 && isTransactionStart(line)) {
        elements.push(<div key={`${prefix}-sep-${i}`} className="pdf-panel__sep" />);
      }
      elements.push(
        <div key={`${prefix}-${i}`} className={lineClass}>
          {highlight ? (highlightText(line) || '\u00A0') : (line || '\u00A0')}
        </div>
      );
    });
    return elements;
  };

  const strong = searchResult.score >= 60;

  return (
    <div className="pdf-panel pdf-panel--info">
      <div className="pdf-panel__head">
        <span className="pdf-panel__title">
          <Icon name="file-text" size={14} /> {t.revPdfData} ({searchField})
          <span className={`pdf-panel__score${strong ? ' is-strong' : ''}`}>
            {t.revPdfScore}: {searchResult.score}%
          </span>
        </span>
        {closeButton}
      </div>

      <div className="pdf-panel__body">
        {beforeLines.length > 0 && (
          <div className="pdf-panel__context">
            {renderLinesWithSeparators(beforeLines, 'before', 'pdf-panel__line', false)}
          </div>
        )}

        {/* Core match — highlighted block */}
        <div className="pdf-panel__core">
          <div className="pdf-panel__core-label">{t.revPdfFound}</div>
          {renderLinesWithSeparators(coreLines, 'core', 'pdf-panel__line is-core', true)}
        </div>

        {afterLines.length > 0 && (
          <div className="pdf-panel__context is-after">
            {renderLinesWithSeparators(afterLines, 'after', 'pdf-panel__line', false)}
          </div>
        )}
      </div>
    </div>
  );
};

interface ApartmentChoicePanelProps {
  language: Language;
  /** The apartments to pick from, in the order they are offered. */
  targets: ApartmentMappingTarget[];
  /** Fixed part of every apartment account in this conversion ("204"). */
  apartmentPrefix: string;
  /** The phrase that matched, shown so the user can tell which rule this is. */
  matchText?: string;
  note?: string;
  selected: ApartmentMappingTarget | undefined;
  onSelect: (target: ApartmentMappingTarget | null) => void;
  /**
   * The panel's own words, when the choice is not a rule's: the label and hint
   * while nothing is picked. Defaults to the multi-apartment rule's.
   */
  pendingLabel?: string;
  pendingHint?: string;
  /** The same, once an apartment is picked. */
  selectedLabel?: string;
  selectedHint?: string;
  /** Where each option comes from, shown above its number ("Z wyciągu", "Z PDF"). */
  captions?: string[];
  /** The options as equal halves of the box — for two answers to one question. */
  split?: boolean;
  /** Inside another box (the cut-field callout): no frame of its own. */
  embedded?: boolean;
  /** Why an option with no account cannot be picked. Defaults to the rule's wording. */
  noAccountHint?: string;
  /** Shown on such an option in place of its account. */
  noAccountLabel?: string;
}

/**
 * "Which of this payer's apartments is this?" — the acceptance-screen half of a
 * multi-apartment rule.
 *
 * The rule identified the payer, so the app knows the shortlist but not the
 * answer; showing the shortlist as buttons keeps the decision to one click while
 * making it impossible to book the transfer onto an apartment the rule never
 * mentioned. Each option carries the account it would post to, because that is
 * the part that actually moves the money.
 */
const ApartmentChoicePanel: React.FC<ApartmentChoicePanelProps> = ({
  language,
  targets,
  apartmentPrefix,
  matchText,
  note,
  selected,
  onSelect,
  pendingLabel,
  pendingHint,
  selectedLabel,
  selectedHint,
  captions,
  split = false,
  embedded = false,
  noAccountHint,
  noAccountLabel,
}) => {
  const t = translations[language];
  const resolved = selected
    ? resolveApartmentAccount(selected.apartmentNumber, selected.kontoLokalu ?? null, apartmentPrefix)
    : null;
  // A lettered apartment with no account on the rule cannot be picked: the rule
  // says which apartment it is but not where to book it, and the app must not
  // invent the symbol. The row is then resolved by the "Konto lokalu" field below.
  const unbookable = targets.filter(
    (target) => !resolveApartmentAccount(target.apartmentNumber, target.kontoLokalu ?? null, apartmentPrefix),
  );

  return (
    <div
      className={`mapping-choice${selected ? ' mapping-choice--resolved' : ''}${split ? ' mapping-choice--split' : ''}${embedded ? ' mapping-choice--embedded' : ''}`}
    >
      <div className="mapping-choice__label">
        <Icon name={selected ? 'check-circle' : 'map-pin'} size={12} />
        {selected ? (selectedLabel ?? t.mappingChoiceSelectedLabel) : (pendingLabel ?? t.mappingChoicePending)}
      </div>
      <div className="mapping-choice__hint">
        {selected ? (selectedHint ?? t.mappingChoiceLabel) : (pendingHint ?? t.mappingChoiceHint)}
      </div>
      <div className="mapping-choice__options">
        {targets.map((target, i) => {
          const account = resolveApartmentAccount(
            target.apartmentNumber,
            target.kontoLokalu ?? null,
            apartmentPrefix,
          );
          const isSelected = selected?.apartmentNumber === target.apartmentNumber;
          return (
            <button
              key={target.apartmentNumber}
              type="button"
              className={`mapping-choice__option${isSelected ? ' is-selected' : ''}`}
              onClick={() => onSelect(isSelected ? null : target)}
              disabled={!account}
              data-tip={account ? `${target.apartmentNumber} → ${account}` : (noAccountHint ?? t.mappingChoiceNoAccountHint)}
            >
              {captions?.[i] && <span className="mapping-choice__caption">{captions[i]}</span>}
              <span className="mapping-choice__number">{target.apartmentNumber}</span>
              <span className="mapping-choice__account">{account || (noAccountLabel ?? t.mappingChoiceNoAccount)}</span>
            </button>
          );
        })}
      </div>
      {(matchText || (selected && resolved)) && (
        <div className="mapping-choice__footer">
          {matchText && (
            <span>
              <Icon name="map-pin" size={11} /> {matchText}
              {note ? ` — ${note}` : ''}
            </span>
          )}
          {selected && resolved && (
            <>
              <strong className="mapping-choice__resolved">
                {t.manualApartmentAccountPreview}: {resolved}
              </strong>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => onSelect(null)}
              >
                <Icon name="x" size={12} /> {t.mappingChoiceClear}
              </button>
            </>
          )}
        </div>
      )}
      {unbookable.length > 0 && (
        <div className="review-card__manual-hint review-card__manual-hint--warning">
          <Icon name="alert-triangle" size={12} /> {noAccountHint ?? t.mappingChoiceNoAccountHint}
        </div>
      )}
    </div>
  );
};

/** "listopad 2026" for `2026-11`. */
const monthName = (month: string, language: Language): string => {
  const [year, number] = month.split('-').map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString(language === 'pl' ? 'pl-PL' : 'en-GB', { month: 'long', year: 'numeric' });
};

// TransactionCard sub-component
interface TransactionCardProps {
  trn: TransactionForReview;
  idx: number;
  currentDecision: ReviewDecision | undefined;
  manualInput: string | undefined;
  /** "Konto lokalu" suffix typed for this row (the part after the prefix). */
  manualAccount: string | undefined;
  /**
   * The composed account the user confirmed despite its unusual width, if any.
   * Compared with the account now typed, so a further keystroke asks again.
   */
  manualAccountConfirmed: string | undefined;
  /** "Konto jest poprawne": book the typed account although its width is unusual. */
  onConfirmManualAccount: (index: number) => void;
  /** Fixed part of every apartment account in this conversion ("204"). */
  apartmentPrefix: string;
  manualContractorId: number | undefined;
  manualRemainingIncomeId: number | undefined;
  manualRemainingCostId: number | undefined;
  kontrahenci: Kontrahent[];
  remainingIncomeEntries: Kontrahent[];
  remainingCostEntries: Kontrahent[];
  /** The three lists above as pick-list options — built once by the screen. */
  contractorOptions: SearchableOption[];
  incomeOptions: SearchableOption[];
  costOptions: SearchableOption[];
  handleDecision: (index: number, action: 'accept' | 'reject' | 'clarify') => void;
  handleManualInput: (index: number, value: string) => void;
  handleManualAccountInput: (index: number, value: string) => void;
  handleManualContractorSelect: (index: number, contractorId: number | null) => void;
  handleManualRemainingIncomeSelect: (index: number, entryId: number | null) => void;
  handleManualRemainingCostSelect: (index: number, entryId: number | null) => void;
  language: Language;
  pdfLines?: string[];
  /** Address id the current acceptance concerns; null disables saving a rule. */
  adresId: number | null;
  /** Current apartment-mapping rules of that address (for detecting existing matches). */
  addressMappings: ApartmentMapping[];
  adresName: string | null | undefined;
  /** The statement's other payments a rule saved from this row could wrongly catch. */
  getOtherReadPayments: (trn: TransactionForReview) => NonNullable<RuleContext['payments']>;
  /** Persist an apartment-mapping rule under the current address and mark the
   *  given transaction as matched by it. Pass editId to update an existing rule.
   *  False when the user backed out of changing a proven rule: nothing was saved. */
  onSaveApartmentMapping: (
    index: number,
    phrases: string[],
    targets: ApartmentMappingTarget[],
    recognizedApartment: string | null,
    editId?: string,
  ) => Promise<boolean>;
  /** Ask whether to mark the matched rule certain (confirmation, then saved). */
  onMarkRuleCertain: (rule: ApartmentMapping) => void;
  /** Which of a multi-apartment rule's apartments the user picked for this row. */
  mappingChoice: ApartmentMappingTarget | undefined;
  /** Book this row onto one of the rule's apartments (null clears the choice). */
  onChooseMappingTarget: (index: number, target: ApartmentMappingTarget | null) => void;
  /** Expense counterpart of the apartment rule: teach a contractor the spelling
   *  this bank uses, so the deterministic matcher catches it next time — no AI. */
  onSaveAlternativeName: (index: number, contractorId: number, alternativeName: string) => Promise<void>;
  /** Every contractor expenses can be booked to, "Pozostałe koszty" included. */
  expenseContractors: Kontrahent[];
  /** The community's past bookings, once read; the source of "Poprzednio wybrano". */
  past: PastPayments | undefined;
  /** The same, awaited — for a check that must not run before they are read. */
  loadPast: () => Promise<PastPayments | undefined>;
  getOtherExpenses: (trn: TransactionForReview) => ExpenseReading[];
  /** Save an expense rule and book this row by it; `movedFrom` is the contractor an edited rule belonged to. */
  onSaveExpenseRule: (index: number, contractorId: number, rule: ExpenseRule, movedFrom?: number) => Promise<void>;
  onMarkExpenseRuleCertain: (hit: ExpenseRuleHit) => void;
  /** "Zapytaj asystenta o tę transakcję"; absent outside the app's assistant. */
  onAskAssistant?: (trn: TransactionForReview, position: number) => void;
  /** "Zgłoś problem": a task about how this row was recognised. The form's state
   *  is the screen's, so it outlives a card a filter takes off the list. */
  report: ReportState | undefined;
  onReportChange: (index: number, patch: Partial<ReportState>) => void;
  onReportProblem: (report: CardReport) => Promise<RecognitionReportResult>;
}

interface ReportState {
  open: boolean;
  comment: string;
  sending: boolean;
  result: RecognitionReportResult | null;
}

const NO_REPORT: ReportState = { open: false, comment: '', sending: false, result: null };

/** What a card knows of a report; the screen adds what only it holds. */
type CardReport = Omit<RecognitionReportRequest, 'tempConversionId' | 'pdfName' | 'recognised'>;

/**
 * One transaction. Memoized, and fed only stable handlers and per-row values by
 * the screen, so a keystroke in one card's field re-renders that card — not the
 * two hundred others of a long statement.
 */
const TransactionCard = React.memo(function TransactionCard({
  trn,
  idx,
  currentDecision,
  manualInput,
  manualAccount,
  manualAccountConfirmed,
  onConfirmManualAccount,
  apartmentPrefix,
  manualContractorId,
  manualRemainingIncomeId,
  manualRemainingCostId,
  kontrahenci,
  remainingIncomeEntries,
  remainingCostEntries,
  contractorOptions,
  incomeOptions,
  costOptions,
  handleDecision,
  handleManualInput,
  handleManualAccountInput,
  handleManualContractorSelect,
  handleManualRemainingIncomeSelect,
  handleManualRemainingCostSelect,
  language,
  pdfLines,
  adresId,
  addressMappings,
  adresName,
  getOtherReadPayments,
  onSaveApartmentMapping,
  onMarkRuleCertain,
  mappingChoice,
  onChooseMappingTarget,
  onSaveAlternativeName,
  expenseContractors,
  past,
  loadPast,
  getOtherExpenses,
  onSaveExpenseRule,
  onMarkExpenseRuleCertain,
  onAskAssistant,
  report,
  onReportChange,
  onReportProblem,
}: TransactionCardProps) {
  const [pdfResult, setPdfResult] = useState<PdfSearchMatch | null>(null);
  const [pdfSearching, setPdfSearching] = useState(false);
  const [pdfVisible, setPdfVisible] = useState(false);
  const [pdfSearchField, setPdfSearchField] = useState('');
  const [pdfHighlightTokens, setPdfHighlightTokens] = useState<string[]>([]);

  // Apartment-mapping rule form (income only)
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  /** Every phrase the rule fires on — the same payer as the bank writes them. */
  const [rulePhrases, setRulePhrases] = useState<string[]>([]);
  /**
   * For a row no rule caught: a rule of its own, or this row's phrase added to a
   * rule the payer already has (another spelling of the same payer).
   */
  const [ruleMode, setRuleMode] = useState<'new' | 'append'>('new');
  /** The rule the phrase is added to, in 'append' mode ('' until one is picked). */
  const [ruleAppendId, setRuleAppendId] = useState('');
  /**
   * The rule's apartments, each with its optional account symbol. A list rather
   * than a single field because one payer can own several apartments — and because
   * editing a rule that already has several must not quietly drop the extra ones.
   */
  const [ruleTargetDrafts, setRuleTargetDrafts] = useState<ApartmentTargetDraft[]>(
    apartmentTargetDrafts([]),
  );
  /** The reading the rule corrects ("4" for 43), or '' for a rule on its phrase alone. */
  const [ruleRecognized, setRuleRecognized] = useState('');
  const [ruleSaving, setRuleSaving] = useState(false);
  const [ruleSaved, setRuleSaved] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);
  /** What looks off about the rule; shown on the first click, the next click saves. */
  const [ruleWarningList, setRuleWarningList] = useState<RuleWarning[]>([]);
  /** Any change to the rule makes the user look at its warnings afresh. */
  const ruleTouched = () => {
    if (ruleError) setRuleError(null);
    if (ruleWarningList.length) setRuleWarningList([]);
  };

  // Alternative-name form (expense only)
  const [altFormOpen, setAltFormOpen] = useState(false);
  const [altContractorId, setAltContractorId] = useState<number | null>(null);
  const [altName, setAltName] = useState('');
  const [altSaving, setAltSaving] = useState(false);
  const [altSaved, setAltSaved] = useState(false);
  const [altError, setAltError] = useState<string | null>(null);

  // Expense-rule form; `saveAtOnce` when it opens from the proposal's "Zapisz regułę"
  const [expenseRuleForm, setExpenseRuleForm] = useState<{ saveAtOnce: boolean } | null>(null);
  const [expenseRuleSaved, setExpenseRuleSaved] = useState(false);

  const {
    open: reportOpen,
    comment: reportComment,
    sending: reportSending,
    result: reportResult,
  } = report ?? NO_REPORT;

  const t = translations[language];
  const notify = useNotify();

  // The rule (if any) that this transaction already matches — used to switch the
  // "link apartment" button into edit mode instead of adding a duplicate.
  const existingRule = React.useMemo<ApartmentMapping | null>(() => {
    if (trn.transactionType !== 'income') return null;
    if (!trn.extracted.matchedByManualMapping) return null;
    // The rule the conversion recorded as the one that fired, when it is still there:
    // exact, where the phrase search below can only guess among rules on one payer.
    const ref = trn.extracted.matchedRule;
    const byRef = ref && ref.adresId === adresId ? addressMappings.find(m => m.id === ref.ruleId) : undefined;
    if (byRef) return byRef;
    // Failing to recognize the rule here would cost the user the apartment picker,
    // so every phrase of every rule is tried, whitespace aside (phraseOccursIn).
    const byPhrase = rulesMatchingRow(trn, addressMappings);
    // One phrase may have several rules, each correcting another reading: the one
    // that fired is the one for the number this row was read as (none, for a
    // rule on its phrase alone).
    const read = normalizeRecognizedApartment(trn.extracted.recognizedApartment);
    return byPhrase.find(m => normalizeRecognizedApartment(m.recognizedApartment) === read)
      || byPhrase[0]
      || null;
  }, [addressMappings, adresId, trn]);

  /** The matched rule is certain: its payments book without acceptance (unless held for another reason). */
  const ruleCertain = !!existingRule && isRuleCertain(existingRule);
  /** A single-apartment rule that is not certain yet: the user may vouch for it here. */
  const canMarkCertain =
    trn.transactionType === 'income' && !!existingRule && !ruleCertain && canBeCertain(existingRule) && adresId != null;
  /** The rule has been confirmed month after month without an exception: the app proposes certainty. */
  const certainSuggested = canMarkCertain && !!existingRule && shouldSuggestCertain(existingRule);

  /**
   * The apartments the matched rule points at. More than one means the rule knows
   * the payer but not which of their apartments this transfer is for — the matcher
   * then leaves the number empty on purpose, and this row is resolved by picking
   * one of these instead of by accepting an extracted number.
   */
  const ruleTargets = React.useMemo<ApartmentMappingTarget[]>(
    () => (existingRule ? mappingTargets(existingRule) : []),
    [existingRule],
  );
  const needsApartmentChoice = trn.transactionType === 'income' && ruleTargets.length > 1;

  /**
   * The phrase this row offers a rule: the payer as the bank wrote them here, without
   * the booking date and the passing bank — and never a payment operator.
   */
  const { phrase: rowPhrase, intermediary: rowIntermediary } = React.useMemo(
    () => suggestRulePhrase(trn.original.counterparty || '', trn.original.description || ''),
    [trn.original.counterparty, trn.original.description],
  );

  const isExpense = trn.transactionType === 'expense';
  /** The expense rule that decided this row, while it still exists. */
  const expenseHit = React.useMemo<ExpenseRuleHit | null>(() => {
    const ref = trn.extracted.matchedExpenseRule;
    if (!isExpense || !ref) return null;
    const contractor = expenseContractors.find((entry) => entry.id === ref.kontrahentId);
    const rule = contractor?.reguly?.find((entry) => entry.id === ref.ruleId);
    return contractor && rule ? { contractor, rule } : null;
  }, [isExpense, trn, expenseContractors]);
  const expenseRuleCertain = !!expenseHit && isExpenseRuleCertain(expenseHit.rule, expenseHit.contractor);
  const expenseHitStats = expenseHit ? expenseRuleStats(expenseHit.rule, expenseHit.contractor) : null;
  const expenseCertainSuggested = !expenseRuleCertain && !!expenseHitStats
    && expenseHitStats.confirmed >= RULE_TRUST_MONTHS && expenseHitStats.deviated === 0;
  /** Without the database column (its SQL not run yet) contractors carry no list of rules at all. */
  const expenseRulesInstalled = expenseContractors.some((entry) => entry.reguly !== undefined);

  /** Where this payer or recipient went last time, when the past gives one answer. */
  const previousChoice = React.useMemo(() => {
    if (!past) return null;
    const text = `${trn.original.counterparty || ''} ${trn.original.description || ''}`.trim();
    return isExpense
      ? previousExpenseChoice({ text, recipient: trn.original.recipientAccount, loanPart: trn.loanPart }, past.expenses)
      : previousIncomeChoice(text, past.incomes);
  }, [past, isExpense, trn.original, trn.loanPart]);
  const previousContractor = React.useMemo(() => {
    if (!isExpense || !previousChoice) return undefined;
    const sharing = expenseContractors.filter((entry) => entry.kontoKontrahenta.trim() === previousChoice.account);
    if (sharing.length < 2) return sharing[0];
    // One account, several contractors: the one this transfer names.
    const text = phraseNeedle(`${trn.original.counterparty} ${trn.original.description}`);
    return sharing.find((entry) => [entry.nazwa, ...(entry.alternativeNames ?? [])]
      .some((name) => name.trim() !== '' && text.includes(phraseNeedle(name)))) ?? sharing[0];
  }, [isExpense, previousChoice, expenseContractors, trn.original]);
  const titleContractor = trn.titleContractorId != null
    ? expenseContractors.find((entry) => entry.id === trn.titleContractorId)
    : undefined;
  const pickContractor = (contractor: Kontrahent) =>
    hasTyp(contractor, 'Kontrahent')
      ? handleManualContractorSelect(trn.index, contractor.id)
      : handleManualRemainingCostSelect(trn.index, contractor.id);
  const pickedContractorId = manualContractorId ?? manualRemainingCostId;
  const pickedContractor = isExpense && pickedContractorId !== undefined
    ? expenseContractors.find((entry) => entry.id === pickedContractorId)
    : undefined;

  /**
   * What AI says of a transfer the fixed rules offer no phrase for; null until asked.
   * Asked once per row, when the form opens for a new rule.
   */
  const [phraseAdvice, setPhraseAdvice] = useState<RulePhraseAnswer | { status: 'searching' } | null>(null);
  /** The mode the form is in when the answer comes, not when it was asked. */
  const ruleModeRef = useRef(ruleMode);
  ruleModeRef.current = ruleMode;
  /** The advice is worth showing while it is about what the form holds. */
  const showPhraseAdvice =
    !existingRule && phraseAdvice !== null && phraseAdvice.status !== 'off'
    && (phraseAdvice.status !== 'found' || rulePhrases.includes(phraseAdvice.phrase));
  const offeredPhrase = rowPhrase || (phraseAdvice?.status === 'found' ? phraseAdvice.phrase : '');
  const askForPhrase = async () => {
    if (rowPhrase || (phraseAdvice && phraseAdvice.status !== 'unavailable')) return;
    setPhraseAdvice({ status: 'searching' });
    const answer = await window.electronAPI
      .rulePhraseAi({
        community: adresName ?? '',
        apartment: trn.extracted.apartmentNumber ?? '',
        payer: trn.original.counterparty || '',
        title: trn.original.description || '',
      })
      .catch((): RulePhraseAnswer => ({ status: 'unavailable' }));
    setPhraseAdvice(answer);
    // Only an empty field is filled: what the user typed meanwhile is theirs.
    if (answer.status === 'found' && ruleModeRef.current === 'new') {
      setRulePhrases((current) => (current.length ? current : [answer.phrase]));
    }
  };

  /** Load a rule into the form — the matched one, or the one the phrase is added to. */
  const loadRule = (rule: ApartmentMapping, extraPhrase?: string) => {
    setRulePhrases(mappingPhrases({
      matchText: rule.matchText,
      additionalMatchTexts: [...(rule.additionalMatchTexts ?? []), ...(extraPhrase ? [extraPhrase] : [])],
    }));
    setRuleTargetDrafts(apartmentTargetDrafts(mappingTargets(rule)));
    setRuleRecognized(rule.recognizedApartment ?? '');
  };

  /** What a rule made from this row goes by: the recipient's account, or the name when the bank gives none. */
  const expenseDraft: ExpenseRuleDraft = expenseHit
    ? { ...expenseHit.rule, kontrahentId: expenseHit.contractor.id }
    : {
        account: trn.original.recipientAccount ?? undefined,
        phrases: trn.original.recipientAccount || !rowPhrase ? [] : [rowPhrase],
        kontrahentId: pickedContractor?.id
          ?? expenseContractors.find((entry) => entry.nazwa === trn.matchedContractor?.contractorName
            && entry.kontoKontrahenta === trn.matchedContractor?.contractorAccount)?.id,
      };
  const openExpenseRuleForm = (saveAtOnce: boolean) => {
    setAltFormOpen(false);
    setExpenseRuleSaved(false);
    setExpenseRuleForm({ saveAtOnce });
  };

  /**
   * The rule proposal: the user has just given the same answer as every time before.
   * Never where earlier answers differed — a rule would then be wrong part of the time.
   */
  const proposalKey = isExpense
    ? trn.original.recipientAccount || phraseNeedle(rowPhrase)
    : adresId != null && rowPhrase ? `${adresId}|${phraseNeedle(rowPhrase)}` : '';
  const [proposalDismissed, setProposalDismissed] = useState(() => isRuleProposalDismissed(proposalKey));
  const answeredAccount = isExpense
    ? pickedContractor?.kontoKontrahenta.trim()
    : manualAccount?.trim()
      ? composeApartmentAccount(apartmentPrefix, manualAccount)
      : manualInput?.trim() ? resolveApartmentAccount(manualInput.trim(), null, apartmentPrefix) : null;
  const proposeRule = !!previousChoice?.unanimous
    && !!proposalKey && !proposalDismissed
    && currentDecision?.action === 'manual'
    && answeredAccount === previousChoice.account
    && (isExpense
      ? expenseRulesInstalled && !(pickedContractor && isSuspenseContractor(pickedContractor)) && !trn.extracted.matchedExpenseRule && !trn.loanPart && !expenseRuleForm && !expenseRuleSaved
      : !trn.extracted.matchedByManualMapping && !ruleFormOpen && !ruleSaved);

  const openRuleForm = () => {
    setRuleMode('new');
    setRuleAppendId('');
    if (existingRule) {
      loadRule(existingRule);
    } else {
      loadNewRule();
      void askForPhrase();
    }
    setRuleError(null);
    setRuleWarningList([]);
    setRuleSaved(false);
    setRuleFormOpen(true);
  };

  /** A rule of this row's own, from what the row and the user already say. */
  const loadNewRule = () => {
    setRulePhrases(offeredPhrase ? [offeredPhrase] : []);
    // What the user already stated for this row — the apartment they typed or
    // picked, or the account — so "assign it once, then make it stick" needs no
    // retyping.
    const typedAccount = manualAccount && composeApartmentAccount(apartmentPrefix, manualAccount);
    const stated = (manualInput && manualInput.trim())
      || mappingChoice?.apartmentNumber
      || (typedAccount && typedAccount === previousChoice?.account ? previousChoice.apartment : '')
      || '';
    // The number the text was read as is offered as the reading to correct when
    // the bank cut it ("103M4" of "103M43") or the user has just set another
    // apartment: then the rule should fire on that reading only.
    const read = normalizeRecognizedApartment(trn.extracted.apartmentNumber);
    const typed = normalizeRecognizedApartment(stated);
    setRuleRecognized(
      read && (trn.extracted.truncatedField || (typed && typed !== read)) ? read : '',
    );
    setRuleTargetDrafts(
      apartmentTargetDrafts([
        {
          apartmentNumber: stated || trn.extracted.apartmentNumber || '',
          kontoLokalu: typedAccount || mappingChoice?.kontoLokalu || trn.extracted.accountOverride || '',
        },
      ]),
    );
  };

  /** New rule, or this row's phrase added to one the payer already has. */
  const switchRuleMode = (mode: 'new' | 'append') => {
    if (mode === ruleMode) return;
    setRuleMode(mode);
    setRuleAppendId('');
    setRuleError(null);
    setRuleWarningList([]);
    if (mode === 'new') loadNewRule();
  };

  const pickAppendRule = (id: string) => {
    const rule = addressMappings.find((m) => m.id === id);
    setRuleAppendId(rule ? id : '');
    setRuleError(null);
    setRuleWarningList([]);
    if (rule) loadRule(rule, offeredPhrase || undefined);
  };

  /** Account widths this community's rules use — what a typed "Konto lokalu" is held against. */
  const accountWidths = React.useMemo(() => knownAccountWidths(addressMappings), [addressMappings]);

  /** The address's rules to add a phrase to, searchable by any phrase, apartment or note. */
  const appendOptions = React.useMemo<SearchableOption[]>(
    () => addressMappings.map((m) => {
      const phrases = mappingPhrases(m);
      const apartments = mappingTargets(m).map((target) => target.apartmentNumber);
      const hint = [
        `→ ${apartments.join(', ')}`,
        ...(m.recognizedApartment ? [t.apartmentMappingRecognizedShort.replace('{apartment}', m.recognizedApartment)] : []),
        ...(phrases.length > 1 ? [t.rulePhraseCount.replace('{count}', String(phrases.length))] : []),
      ].join(' · ');
      return {
        value: m.id,
        label: phrases[0] ?? m.matchText,
        hint,
        keywords: [...phrases, ...apartments, m.note ?? ''].join(' '),
      };
    }),
    [addressMappings, t],
  );

  const submitRule = async () => {
    const phrases = rulePhrases.map((phrase) => phrase.trim()).filter(Boolean);
    const editId = existingRule?.id ?? (ruleMode === 'append' ? ruleAppendId : undefined);
    if (ruleMode === 'append' && !existingRule && !ruleAppendId) {
      setRuleError(t.ruleAppendPickMissing);
      return;
    }
    if (phrases.length === 0) {
      setRuleError(t.fillAllFields);
      return;
    }
    const intermediary = phrases.map(paymentIntermediary).find(Boolean);
    if (intermediary) {
      setRuleError(t.ruleIntermediary.replace('{name}', intermediary));
      return;
    }
    const recognizedApartment = normalizeRecognizedApartment(ruleRecognized);
    if (ruleRecognized.trim() && !recognizedApartment) {
      setRuleError(t.apartmentMappingRecognizedInvalid);
      return;
    }
    // Saved from this row, the rule has to catch this row — on the next run, not
    // only on this screen, which marks the row matched at once. A phrase that is
    // not in the transfer, or a reading the row was not read as, would look
    // booked here and miss next month.
    if (!phraseOccursIn(trn, phrases)) {
      setRuleError(t.ruleMissesRow);
      return;
    }
    const read = rowReading(trn);
    if (recognizedApartment && read !== undefined && recognizedApartment !== read) {
      setRuleError(
        (read ? t.ruleMissesReading.replace('{read}', read) : t.ruleMissesReadingNone)
          .replace('{recognized}', recognizedApartment),
      );
      return;
    }
    const targetsError = validateApartmentTargets(ruleTargetDrafts, language);
    if (targetsError) {
      setRuleError(targetsError);
      return;
    }
    setRuleSaving(true);
    setRuleError(null);
    try {
      const found = ruleWarnings(
        addressMappings,
        { phrases, recognizedApartment, targets: apartmentTargetsFromDrafts(ruleTargetDrafts) },
        editId || undefined,
        { communityName: adresName, payments: getOtherReadPayments(trn), pastBookings: (await loadPast())?.incomes },
      );
      if (found.length && ruleWarningsKey(found) !== ruleWarningsKey(ruleWarningList)) {
        setRuleWarningList(found);
        return;
      }
      const saved = await onSaveApartmentMapping(
        trn.index,
        phrases,
        apartmentTargetsFromDrafts(ruleTargetDrafts),
        recognizedApartment,
        editId || undefined,
      );
      if (!saved) return;
      setRuleSaved(true);
      setRuleWarningList([]);
      setRuleFormOpen(false);
    } catch (e: unknown) {
      setRuleError(ipcErrorMessage(e, t.errorUnexpected));
    } finally {
      setRuleSaving(false);
    }
  };

  const openAltForm = () => {
    // Default to the contractor the user just picked for this row — the usual
    // flow is "assign it manually, then teach the matcher so it sticks".
    setAltContractorId(manualContractorId ?? null);
    // The bank's own rendering of the vendor is exactly the string that has to
    // match next month, wrapping damage and all.
    setAltName(trn.original.counterparty || trn.original.description || '');
    setAltError(null);
    setAltSaved(false);
    setAltFormOpen(true);
  };

  const submitAltName = async () => {
    const name = altName.trim();
    if (!altContractorId || !name) {
      setAltError(t.fillAllFields);
      return;
    }
    setAltSaving(true);
    setAltError(null);
    try {
      await onSaveAlternativeName(trn.index, altContractorId, name);
      setAltSaved(true);
      setAltFormOpen(false);
    } catch (e: unknown) {
      setAltError(ipcErrorMessage(e, t.errorUnexpected));
    } finally {
      setAltSaving(false);
    }
  };

  const submitReport = async () => {
    const comment = reportComment.trim();
    if (!comment) return;
    onReportChange(trn.index, { sending: true });
    try {
      const fragment = pdfLines?.length
        ? searchTransactionInPdf(pdfLines, {
          amount: trn.original.amount,
          description: trn.original.description,
          counterparty: trn.original.counterparty,
          date: trn.original.date,
        })
        : null;
      const result = await onReportProblem({
        position: idx + 1,
        comment,
        transaction: trn,
        decision: currentDecision ?? null,
        manualInput: manualInput?.trim() || null,
        manualAccount: manualAccount?.trim() || null,
        mappingChoice: mappingChoice ?? null,
        pdfFragment: fragment?.matchedText ?? null,
      });
      onReportChange(trn.index, { sending: false, result, comment: '', open: false });
    } catch (e: unknown) {
      onReportChange(trn.index, { sending: false });
      notify.error(ipcErrorMessage(e, t.errorUnexpected));
    }
  };

  const handlePdfLookup = (field: 'opis' | 'kontrahent', extraTokens: string[] = []) => {
    if (!pdfLines || pdfLines.length === 0) return;
    
    // If already showing for the same field, toggle off
    if (pdfVisible && pdfSearchField === field) {
      setPdfVisible(false);
      return;
    }
    
    setPdfSearching(true);
    setPdfVisible(true);
    setPdfSearchField(field);
    
    // Build highlight tokens from the field
    const text = field === 'opis' ? trn.original.description : trn.original.counterparty;
    const tokens = text.replace(/[˙�]/g, '').split(/\s+/).filter(w => w.length >= 3).slice(0, 6);
    // Also add amount as highlight
    tokens.push(trn.original.amount.toFixed(2).replace('.', ','));
    tokens.push(...extraTokens.filter(Boolean));
    setPdfHighlightTokens(tokens);
    
    // Run search (synchronous but wrap in setTimeout to show loading state)
    setTimeout(() => {
      const result = searchTransactionInPdf(pdfLines, {
        amount: trn.original.amount,
        description: trn.original.description,
        counterparty: trn.original.counterparty,
        date: trn.original.date,
      });
      setPdfResult(result);
      setPdfSearching(false);
    }, 50);
  };

  // The card's frame says where the decision stands — undecided, accepted,
  // rejected / to clarify, or resolved by hand.
  const decisionTone = !currentDecision
    ? ''
    : currentDecision.action === 'accept'
      ? ' is-accepted'
      : currentDecision.action === 'reject'
        ? ' is-rejected'
        : currentDecision.action === 'clarify'
          ? ' is-clarify'
          : ' is-manual';

  const hasPdf = !!pdfLines && pdfLines.length > 0;

  // An apartment number read off the very end of a field the bank cut at its
  // length limit: the PDF statement prints the field whole, so it is looked up
  // there and shown at once. Only a proposal — the user sets it with a click.
  const truncatedField = trn.transactionType === 'income' ? trn.extracted.truncatedField ?? null : null;
  const cutApartment = trn.extracted.apartmentNumber ?? '';
  const cutCheck = useMemo(
    () => truncatedField && pdfLines?.length
      ? checkCutInPdf(pdfLines, {
          amount: trn.original.amount,
          cutField: truncatedField,
          apartment: cutApartment,
          counterparty: trn.original.counterparty,
        })
      : null,
    [truncatedField, pdfLines, trn.original.amount, trn.original.counterparty, cutApartment],
  );
  // The bank's reading and the PDF's longer number are two answers to one question,
  // and only the user can say which is right: both are offered, neither is picked
  // for them, and picking one is the decision — there is nothing to accept.
  const cutOptions = React.useMemo<ApartmentMappingTarget[] | null>(
    () => cutCheck?.kind === 'longer' && cutApartment && cutCheck.apartment !== cutApartment
      ? [
          { apartmentNumber: cutApartment, ...(trn.extracted.accountOverride ? { kontoLokalu: trn.extracted.accountOverride } : {}) },
          { apartmentNumber: cutCheck.apartment },
        ]
      : null,
    [cutCheck, cutApartment, trn.extracted.accountOverride],
  );
  const cutChoiceShown = !!cutOptions && !needsApartmentChoice
    && !(manualInput && manualInput.trim()) && !(manualAccount && manualAccount.trim());
  const cutInCounterparty = !!truncatedField
    && trn.original.counterparty.replace(/\s+/g, '').includes(truncatedField.replace(/\s+/g, ''));
  const cutAutoOpened = useRef(false);
  useEffect(() => {
    if (!truncatedField || !hasPdf || cutAutoOpened.current) return;
    cutAutoOpened.current = true;
    const pdfToken = cutCheck && cutCheck.pdfText ? cutCheck.pdfText.split(/\s+/).pop() ?? '' : '';
    handlePdfLookup(cutInCounterparty ? 'kontrahent' : 'opis', [pdfToken]);
    // Once per card, on the first render that has the PDF.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [truncatedField, hasPdf]);
  const lookup = (field: 'opis' | 'kontrahent', text: string) =>
    hasPdf ? (
      <button
        type="button"
        className={`pdf-lookup${pdfVisible && pdfSearchField === field ? ' is-active' : ''}`}
        onClick={() => handlePdfLookup(field)}
        data-tip={t.revPdfLookupTitle}
      >
        {text}
      </button>
    ) : (
      text
    );

  const conf = trn.transactionType === 'income'
    ? trn.extracted.confidence
    : (trn.matchedContractor?.confidence || 0);
  const confTone = conf >= 85 ? 'is-high' : conf >= 60 ? 'is-mid' : 'is-low';

  return (
  <article className={`review-card${decisionTone}`}>
    {/* Transaction Header */}
    <header className="review-card__head">
      <h3 className="review-card__title">{t.revTransaction} #{idx + 1}</h3>
      <span className={`review-badge ${trn.transactionType === 'income' ? 'is-income' : 'is-expense'}`}>
        <Icon name={trn.transactionType === 'income' ? 'coins' : 'arrow-right'} size={11} />
        {trn.transactionType === 'income' ? t.revIncomeBadge : t.revExpenseBadge}
      </span>
      <span className={`review-badge conf ${confTone}`}>
        {trn.transactionType === 'income' ? t.revConfidence : t.revMatch}: {conf}%
      </span>
      <div className="review-card__head-actions">
        <button
          type="button"
          className="button button-small button-subtle"
          onClick={() => onReportChange(trn.index, { open: !reportOpen, result: null })}
          aria-expanded={reportOpen}
          data-tip={t.revReportTip}
        >
          <Icon name="alert-triangle" size={13} /> {t.revReport}
        </button>
        {onAskAssistant && (
          <button
            type="button"
            className="review-card__ask button button-small button-subtle"
            onClick={() => onAskAssistant(trn, idx)}
            data-tip={t.asyZapytajOTransakcjeTip}
          >
            <Icon name="bot" size={13} /> {t.asyZapytajOTransakcje}
          </button>
        )}
      </div>
    </header>

    {reportOpen && (
      <div className="inline-form review-card__report">
        <FormField label={t.revReportComment} hint={t.revReportHint}>
          <textarea
            rows={3}
            autoFocus
            value={reportComment}
            maxLength={RECOGNITION_REPORT_COMMENT_MAX}
            onChange={(e) => onReportChange(trn.index, { comment: (e.target as HTMLTextAreaElement).value })}
            placeholder={t.revReportPlaceholder}
          />
        </FormField>
        <div className="inline-form__actions">
          <button
            type="button"
            className="button button-small button-secondary"
            onClick={() => onReportChange(trn.index, { open: false })}
            disabled={reportSending}
          >
            {t.cancel}
          </button>
          <button
            type="button"
            className="button button-small button-success"
            onClick={submitReport}
            disabled={reportSending || !reportComment.trim()}
          >
            <Icon name={reportSending ? 'loader' : 'check'} size={13} className={reportSending ? 'icon-spin' : undefined} />{' '}
            {t.revReportSend}
          </button>
        </div>
      </div>
    )}
    {reportResult && !reportOpen && (
      <div className="inline-status is-success review-card__report-status" role="status">
        <Icon name="check-circle" size={14} />{' '}
        {(reportResult.assigned ? t.revReportSent : t.revReportSentUnassigned)
          .replace('{id}', String(reportResult.zadanieId))}
      </div>
    )}

    <div className="review-card__grid">
      {/* Original Data */}
      <section className="review-card__block">
        <h4 className="review-card__block-title">
          <Icon name="file-text" size={14} /> {t.revStatementData}
        </h4>
        <dl className="facts">
          <dt>{t.revDate}</dt>
          <dd>{trn.original.date}</dd>
          <dt>{t.revAmount}</dt>
          <dd className="review-card__amount">{trn.original.amount} PLN</dd>
          <dt>{t.revDescription}</dt>
          <dd>{lookup('opis', trn.original.description)}</dd>
          <dt>{t.revCounterparty}</dt>
          <dd>{lookup('kontrahent', trn.original.counterparty)}</dd>
        </dl>
        {hasPdf && <div className="form-field__hint">{t.revPdfLookupHint}</div>}
      </section>

      {/* Extracted Data */}
      {trn.transactionType === 'income' && (
        <section className="review-card__block">
          <h4 className="review-card__block-title">
            <Icon name="search" size={14} /> {t.revExtracted}
            {trn.extracted.matchedByManualMapping && (
              <span className="form-section__badge is-accent">
                <Icon name="check-circle" size={11} /> {t.matchedByMapping}
                {trn.extracted.recognizedApartment && (
                  <> · {t.revRuleCorrectedReading.replace('{apartment}', trn.extracted.recognizedApartment)}</>
                )}
              </span>
            )}
            {ruleCertain && (
              <span className="form-section__badge is-accent" data-tip={t.ruleCertainBadgeTip}>
                <Icon name="shield" size={11} /> {t.ruleCertainBadge}
              </span>
            )}
          </h4>
          <dl className="facts">
            <dt>{t.revAddress}</dt>
            <dd>{trn.extracted.fullAddress || <span className="cell-empty">{t.revNotFound}</span>}</dd>
            <dt>{t.revStreet}</dt>
            <dd>{trn.extracted.streetName || <span className="cell-empty">—</span>}</dd>
            <dt>{t.revBuilding}</dt>
            <dd>{trn.extracted.buildingNumber || <span className="cell-empty">—</span>}</dd>
            <dt>{t.revApartment}</dt>
            <dd>{trn.extracted.apartmentNumber || <span className="cell-empty">{t.revNotFound}</span>}</dd>
            <dt>{t.revTenant}</dt>
            <dd>{trn.extracted.tenantName || <span className="cell-empty">—</span>}</dd>
          </dl>
        </section>
      )}

      {/* Contractor Data (for expenses) */}
      {trn.transactionType === 'expense' && trn.matchedContractor && (
        <section className="review-card__block">
          <h4 className="review-card__block-title">
            <Icon name="briefcase" size={14} /> {t.revMatchedContractor}
            {expenseHit && trn.matchedContractor.contractorAccount?.trim() === expenseHit.contractor.kontoKontrahenta.trim() && (
              <span className="form-section__badge is-accent" data-tip={expenseRuleLabel(expenseHit.rule)}>
                <Icon name="check-circle" size={11} /> {t.matchedByMapping}
              </span>
            )}
            {expenseRuleCertain && (
              <span className="form-section__badge is-accent" data-tip={t.ruleCertainBadgeTip}>
                <Icon name="shield" size={11} /> {t.ruleCertainBadge}
              </span>
            )}
          </h4>
          <dl className="facts">
            <dt>{t.revContractorName}</dt>
            <dd>{trn.matchedContractor.contractorName || <span className="cell-empty">{t.revNotFound}</span>}</dd>
            <dt>{t.revContractorAccount}</dt>
            <dd className="cell-mono">{trn.matchedContractor.contractorAccount || <span className="cell-empty">—</span>}</dd>
            <dt>{t.revMatch}</dt>
            <dd>{trn.matchedContractor.confidence}%</dd>
          </dl>
        </section>
      )}
    </div>

    {/* PDF Search Result Panel */}
    {pdfVisible && (
      <PdfPanel
        language={language}
        searchResult={pdfSearching ? null : pdfResult}
        searching={pdfSearching}
        searchField={pdfSearchField}
        onClose={() => setPdfVisible(false)}
        highlightTokens={pdfHighlightTokens}
      />
    )}

    {trn.extracted.reasoning && (trn.transactionType === 'income' || trn.matchedContractor) && (
      <div className="callout callout--muted review-card__reasoning">
        <Icon name="sparkles" size={16} />
        <div className="callout__body">
          <span className="callout__title">{t.revAiReasoning}:</span> {trn.extracted.reasoning}
        </div>
      </div>
    )}

    {trn.extracted.holdReason && !(trn.extracted.holdReason === 'truncated-field' && truncatedField) && (
      <div className="callout callout--warning review-card__reasoning" role="note">
        <Icon name="alert-triangle" size={16} />
        <div className="callout__body">
          <span className="callout__title">{t.revHoldTitle}:</span> {t[HOLD_REASON_KEYS[trn.extracted.holdReason]]}
        </div>
      </div>
    )}

    {truncatedField && (() => {
      const shownField = truncatedField.length > 36 ? truncatedField.slice(-36).trimStart() : truncatedField;
      let pdfNote: string;
      if (!hasPdf) pdfNote = t.revCutNoPdf;
      else if (!cutCheck || (cutCheck.kind === 'unclear' && !cutCheck.pdfText)) pdfNote = t.revCutPdfNotFound;
      else if (cutCheck.kind === 'longer') {
        pdfNote = t.revCutPdfLonger.replace('{pdf}', cutCheck.pdfText).replace('{apartment}', cutCheck.apartment);
      } else if (cutCheck.kind === 'same') pdfNote = t.revCutPdfSame.replace('{pdf}', cutCheck.pdfText);
      else pdfNote = t.revCutPdfUnclear.replace('{pdf}', cutCheck.pdfText);
      return (
        <div className="callout callout--warning review-card__reasoning" role="note">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">
            <span className="callout__title">{t.revCutTitle}:</span>{' '}
            {t.revCutText.replace('{apartment}', cutApartment).replace('{field}', shownField)}
            <div className="review-card__cut-pdf">
              <Icon name="file-text" size={12} />
              <span>{pdfNote}</span>
            </div>
            {/* The bank's reading and the PDF's, side by side in this same box: the
                callout says why there are two, the halves are the answer. */}
            {cutChoiceShown && cutOptions && (
              <ApartmentChoicePanel
                language={language}
                targets={cutOptions}
                apartmentPrefix={apartmentPrefix}
                selected={mappingChoice}
                onSelect={(target) => onChooseMappingTarget(trn.index, target)}
                pendingLabel={t.revCutChoiceLabel}
                pendingHint={t.revCutChoiceHint}
                selectedLabel={t.revCutChoiceSelected}
                selectedHint={t.revCutChoiceSelectedHint}
                captions={[t.revCutChoiceRead, t.revCutChoicePdf]}
                split
                embedded
                noAccountHint={t.revCutChoiceNoAccountHint}
                noAccountLabel={t.revCutChoiceNoAccount}
              />
            )}
          </div>
        </div>
      );
    })()}

    {/* Highlighted Apartment Number Box (for income) */}
    {trn.transactionType === 'income' && (() => {
      // A rule with several apartments has no number to highlight until the user
      // picks one, so the picker stands where the matched number normally would.
      if (needsApartmentChoice) {
        return (
          <ApartmentChoicePanel
            language={language}
            targets={ruleTargets}
            apartmentPrefix={apartmentPrefix}
            matchText={existingRule?.matchText || ''}
            note={existingRule?.note}
            selected={mappingChoice}
            onSelect={(target) => onChooseMappingTarget(trn.index, target)}
          />
        );
      }

      // The bank's reading and the PDF's are offered in the cut-field callout above,
      // which stands in for this box until the user picks one. A number typed by
      // hand below replaces both.
      if (cutChoiceShown) return null;

      const extractedApt = trn.extracted.apartmentNumber;
      const manualApt = manualInput?.trim();
      const isManuallyEdited = manualApt && manualApt.length > 0 && manualApt !== extractedApt;
      const displayValue = isManuallyEdited ? manualApt : extractedApt;
      // A lettered apartment was read correctly but has no account to go to, so the
      // box must not look like a finished match — the number alone is not a booking.
      const awaitingAccount = !isManuallyEdited && trn.extracted.needsAccount === true;

      if (displayValue && displayValue.length > 0) {
        const tone = awaitingAccount ? 'is-warning' : isManuallyEdited ? 'is-manual' : 'is-ok';
        const icon = awaitingAccount ? 'alert-triangle' : isManuallyEdited ? 'edit' : 'check-circle';
        return (
          <div className={`apt-result ${tone}`}>
            <div className="apt-result__label">
              <Icon name={icon} size={12} />
              {awaitingAccount
                ? t.apartmentNeedsAccountLabel
                : isManuallyEdited
                  ? t.revApartmentManual
                  : t.revApartmentMatched}
            </div>
            <div className="apt-result__value">{displayValue}</div>
            {awaitingAccount && <div className="apt-result__hint">{t.apartmentNeedsAccountHint}</div>}
          </div>
        );
      }
      // No apartment number is available.
      return (
        <div className="apt-result is-missing">
          <div className="apt-result__label">
            <Icon name="alert-triangle" size={12} /> {t.revApartment}
          </div>
          <div className="apt-result__value">{t.revNotFound}</div>
        </div>
      );
    })()}

    {/* Highlighted contractor box (for expense) — same box as the income one:
        what the row will be booked to, matched or picked by hand. */}
    {trn.transactionType === 'expense' && (() => {
      const manualCost = manualRemainingCostId != null
        ? remainingCostEntries.find(k => k.id === manualRemainingCostId)
        : undefined;
      const manualContractor = manualContractorId != null
        ? kontrahenci.find(k => k.id === manualContractorId)
        : undefined;
      const picked = manualCost || manualContractor;

      if (picked) {
        return (
          <div className="apt-result apt-result--text is-manual">
            <div className="apt-result__label">
              <Icon name="edit" size={12} />
              {manualCost ? t.revOtherCostManualBox : t.revContractorManualBox}
            </div>
            <div className="apt-result__value">
              {picked.nazwa}
              {picked.kontoKontrahenta && <span className="apt-result__account">{picked.kontoKontrahenta}</span>}
            </div>
          </div>
        );
      }
      if (trn.matchedContractor?.contractorName) {
        return (
          <div className="apt-result apt-result--text is-ok">
            <div className="apt-result__label">
              <Icon name="check-circle" size={12} /> {t.revContractorMatchedBox}
            </div>
            <div className="apt-result__value">
              {trn.matchedContractor.contractorName}
              {trn.matchedContractor.contractorAccount && (
                <span className="apt-result__account">{trn.matchedContractor.contractorAccount}</span>
              )}
            </div>
          </div>
        );
      }
      return (
        <div className="apt-result apt-result--text is-missing">
          <div className="apt-result__label">
            <Icon name="alert-triangle" size={12} /> {t.revContractorMissingBox}
          </div>
          <div className="apt-result__value">{t.revNotFound}</div>
        </div>
      );
    })()}

    {/* Action zone — decision + manual input + status */}
    {(() => {
      const hasManualNumber = !!(manualInput && manualInput.trim().length > 0);
      const hasManualAccount = !!(manualAccount && manualAccount.trim().length > 0);
      const manualNumberIsLettered = hasManualNumber && isLetteredApartment(manualInput!.trim());
      const composedManualAccount = hasManualAccount
        ? composeApartmentAccount(apartmentPrefix, manualAccount!)
        : null;
      // An account one character wider or narrower than this community's apartment
      // accounts is most often a zero too many or too few; it is booked only once the
      // user says it is right.
      const manualAccountDoubt = composedManualAccount && manualAccountConfirmed !== composedManualAccount
        ? accountWidthDoubt(composedManualAccount, accountWidths)
        : null;
      const hasManualOverride = hasManualNumber
        || hasManualAccount
        || mappingChoice !== undefined
        || manualContractorId !== undefined
        || manualRemainingIncomeId !== undefined
        || manualRemainingCostId !== undefined;
      // What the row would be booked to as it stands: the past is worth a line only when it says otherwise.
      const proposedAccount = isExpense
        ? trn.matchedContractor?.contractorAccount?.trim() || null
        : trn.extracted.accountOverride
          || (trn.extracted.apartmentNumber ? resolveApartmentAccount(trn.extracted.apartmentNumber, null, apartmentPrefix) : null);
      const offerPrevious = !!previousChoice
        && previousChoice.account !== proposedAccount
        && trn.extracted.holdReason !== 'reversal' && trn.extracted.holdReason !== 'batch-booking'
        && !trn.extracted.matchedByManualMapping && !trn.extracted.matchedExpenseRule
        && (isExpense
          ? !!previousContractor && previousContractor.id !== titleContractor?.id
          : previousChoice.account.startsWith(`${apartmentPrefix}-`));

      return (
        <div className="review-card__actions">
          <h4 className="review-card__actions-title">
            <Icon name="check-circle" size={12} /> {t.revDecision}
          </h4>

          <div className="review-card__actions-row">
            {/* No "Akceptuj" for an apartment with no account: accepting would look
                like a decision while the payment still ends up unrecognized. Such a
                row is resolved by giving an account, not by confirming the number.
                Nor while the bank's reading and the PDF's are offered side by side:
                picking one of them is the decision. */}
            {((trn.transactionType === 'expense' && trn.matchedContractor?.contractorName)
              || (trn.transactionType === 'income' && trn.extracted.apartmentNumber && trn.extracted.needsAccount !== true && !cutChoiceShown)) && (
              <button
                type="button"
                onClick={() => handleDecision(trn.index, 'accept')}
                disabled={hasManualOverride}
                className={`button button-success${currentDecision?.action === 'accept' ? ' is-selected' : ''}`}
              >
                <Icon name="check" size={14} /> {t.revAccept}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleDecision(trn.index, 'reject')}
              disabled={hasManualOverride}
              className={`button button-danger${currentDecision?.action === 'reject' ? ' is-selected' : ''}`}
            >
              <Icon name="x" size={14} /> {t.revReject}
            </button>
            <button
              type="button"
              onClick={() => handleDecision(trn.index, 'clarify')}
              disabled={hasManualOverride}
              className={`button button-warning${currentDecision?.action === 'clarify' ? ' is-selected' : ''}`}
              data-tip={t.revClarifyHint}
            >
              <Icon name="info" size={14} /> {t.revClarify}
            </button>
            {trn.transactionType === 'income' && (
              <button
                type="button"
                onClick={() => (ruleFormOpen ? setRuleFormOpen(false) : openRuleForm())}
                disabled={adresId == null || ruleSaving}
                className={`button button-info${ruleFormOpen ? ' is-selected' : ''}`}
                data-tip={adresId == null ? t.apartmentMappingNeedsAddress : (existingRule ? t.editApartmentLink : t.saveApartmentMappingRule)}
              >
                <Icon name={existingRule ? 'edit' : 'map-pin'} size={14} /> {existingRule ? t.editApartmentLink : t.linkApartment}
              </button>
            )}
            {canMarkCertain && existingRule && (
              <button
                type="button"
                onClick={() => onMarkRuleCertain(existingRule)}
                className="button button-info"
                data-tip={t.ruleMarkCertainTip}
              >
                <Icon name="shield" size={14} /> {t.ruleMarkCertain}
              </button>
            )}
            {trn.transactionType === 'expense' && (
              <button
                type="button"
                onClick={() => { if (altFormOpen) setAltFormOpen(false); else { setExpenseRuleForm(null); openAltForm(); } }}
                className={`button button-info${altFormOpen ? ' is-selected' : ''}`}
                data-tip={t.addAlternativeNameTooltip}
              >
                <Icon name="edit" size={14} /> {t.addAlternativeNameAction}
              </button>
            )}
            {isExpense && expenseRulesInstalled && (
              <button
                type="button"
                onClick={() => (expenseRuleForm ? setExpenseRuleForm(null) : openExpenseRuleForm(false))}
                className={`button button-info${expenseRuleForm ? ' is-selected' : ''}`}
                data-tip={t.expRuleActionTip}
              >
                <Icon name="briefcase" size={14} /> {expenseHit ? t.expRuleEdit : t.expRuleSave}
              </button>
            )}
            {expenseHit && !expenseRuleCertain && (
              <button
                type="button"
                onClick={() => onMarkExpenseRuleCertain(expenseHit)}
                className="button button-info"
                data-tip={t.expRuleMarkCertainTip}
              >
                <Icon name="shield" size={14} /> {t.ruleMarkCertain}
              </button>
            )}
          </div>

          {!hasManualOverride && !currentDecision && (
            <>
              {trn.loanPart && (
                <div className="review-card__manual-hint">
                  <Icon name="info" size={12} /> {trn.loanPart === 'capital' ? t.revLoanCapital : t.revLoanInterest}
                </div>
              )}
              {titleContractor && (
                <div className="review-card__manual-hint review-card__suggestion">
                  <Icon name="file-text" size={12} />
                  <span>{fill(t.revTitleAccount, { target: expenseRuleTargetText(titleContractor) })}</span>
                  <button type="button" className="button button-small button-secondary" onClick={() => pickContractor(titleContractor)}>
                    <Icon name="check" size={12} /> {t.revSuggestionPick}
                  </button>
                </div>
              )}
              {offerPrevious && previousChoice && (
                <div className="review-card__manual-hint review-card__suggestion">
                  <Icon name="clock" size={12} />
                  <span>
                    {fill(t.revPreviousChoice, {
                      target: previousContractor
                        ? expenseRuleTargetText(previousContractor)
                        : fill(t.ruleTargetApartmentAccount, { apartment: previousChoice.apartment ?? '', account: previousChoice.account }),
                      month: monthName(previousChoice.month, language),
                    })}
                  </span>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => (previousContractor
                      ? pickContractor(previousContractor)
                      : handleManualAccountInput(trn.index, previousChoice.account.slice(apartmentPrefix.length + 1)))}
                  >
                    <Icon name="check" size={12} /> {t.revSuggestionPick}
                  </button>
                </div>
              )}
            </>
          )}

          {proposeRule && (
            <div className="review-card__manual-hint review-card__suggestion">
              <Icon name="sparkles" size={12} />
              <span>
                {fill(isExpense ? t.revRuleProposalExpense : t.revRuleProposalIncome, {
                  what: isExpense ? expenseRuleLabel({ account: expenseDraft.account, phrases: expenseDraft.phrases }) : `„${rowPhrase}”`,
                  target: pickedContractor
                    ? expenseRuleTargetText(pickedContractor)
                    : fill(t.ruleTargetApartmentAccount, { apartment: previousChoice?.apartment ?? '', account: previousChoice?.account ?? '' }),
                })}
              </span>
              <button
                type="button"
                className="button button-small button-success"
                onClick={() => (isExpense ? openExpenseRuleForm(true) : openRuleForm())}
              >
                <Icon name="check" size={12} /> {t.expRuleSave}
              </button>
              {isExpense && (
                <button type="button" className="button button-small button-secondary" onClick={() => openExpenseRuleForm(false)}>
                  <Icon name="edit" size={12} /> {t.revRuleProposalChange}
                </button>
              )}
              <button
                type="button"
                className="button button-small button-subtle"
                onClick={() => { dismissRuleProposal(proposalKey); setProposalDismissed(true); }}
                data-tip={t.revRuleProposalNeverTip}
              >
                {t.revRuleProposalNever}
              </button>
            </div>
          )}

          {expenseCertainSuggested && expenseHitStats && (
            <div className="review-card__manual-hint review-card__manual-hint--ok">
              <Icon name="shield" size={12} />{' '}
              {fill(t.ruleSuggestCertain, { months: monthsLabel(expenseHitStats.confirmed, language) })}
            </div>
          )}

          {certainSuggested && existingRule && (
            <div className="review-card__manual-hint review-card__manual-hint--ok">
              <Icon name="shield" size={12} />{' '}
              {fill(t.ruleSuggestCertain, { months: monthsLabel(ruleTrustStats(existingRule).confirmed, language) })}
            </div>
          )}

          {hasManualOverride && (
            <div className="review-card__manual-hint review-card__manual-hint--warning">
              <Icon name="alert-triangle" size={12} /> {t.revClearManualFirst}
            </div>
          )}

          {/* Manual Input (only for income) — three mutually exclusive ways to say
              where this payment goes: the apartment number, the account symbol
              outright, or a "Pozostałe przychody" entry. Each disables the others,
              so two of them can never disagree about one transaction. */}
          {trn.transactionType === 'income' && (
            <div className="review-card__manual">
              <div className="review-card__manual-field review-card__manual-field--narrow">
                <label className="review-card__manual-label">{t.manualApartmentNumber}</label>
                <input
                  type="text"
                  value={manualInput || ''}
                  onChange={(e) => handleManualInput(trn.index, (e.target as HTMLInputElement).value)}
                  placeholder={t.revManualApartmentPlaceholder}
                  disabled={manualRemainingIncomeId !== undefined || hasManualAccount}
                />
                {manualNumberIsLettered && (
                  <div className="review-card__manual-hint review-card__manual-hint--warning">
                    <Icon name="alert-triangle" size={12} /> {t.manualApartmentLetterBlocked}
                  </div>
                )}
              </div>
              <div className="review-card__manual-field review-card__manual-field--narrow">
                <label className="review-card__manual-label">{t.manualApartmentAccount}</label>
                <div className="review-card__account-input">
                  <span className="review-card__account-prefix">{apartmentPrefix}-</span>
                  <input
                    type="text"
                    value={manualAccount || ''}
                    onChange={(e) => handleManualAccountInput(trn.index, (e.target as HTMLInputElement).value)}
                    placeholder={t.manualApartmentAccountPlaceholder}
                    disabled={manualRemainingIncomeId !== undefined || hasManualNumber}
                  />
                </div>
                {/* The composed symbol is echoed back rather than padded silently:
                    conventions for lettered apartments vary, so the user has to see
                    exactly what will land in the accounting file. */}
                {composedManualAccount && !manualAccountDoubt && (
                  <div className="review-card__manual-hint review-card__manual-hint--ok">
                    {t.manualApartmentAccountPreview}: <strong>{composedManualAccount}</strong>
                  </div>
                )}
                {composedManualAccount && manualAccountDoubt && (
                  <div className="review-card__manual-hint review-card__manual-hint--warning">
                    <Icon name="alert-triangle" size={12} />{' '}
                    {t.manualAccountWidthDoubt
                      .replace('{account}', composedManualAccount)
                      .replace('{width}', String(manualAccountDoubt.width))
                      .replace('{expected}', manualAccountDoubt.expected.join(t.ruleWarnOr))}{' '}
                    <button
                      type="button"
                      className="button button-small button-secondary"
                      onClick={() => onConfirmManualAccount(trn.index)}
                    >
                      <Icon name="check" size={12} /> {t.manualAccountWidthConfirm}
                    </button>
                  </div>
                )}
                {manualAccount && manualAccount.trim().length > 0 && !composedManualAccount && (
                  <div className="review-card__manual-hint review-card__manual-hint--warning">
                    <Icon name="alert-triangle" size={12} /> {t.manualApartmentAccountInvalid}
                  </div>
                )}
              </div>
              <div className="review-card__manual-field review-card__manual-field--wide">
                <label className="review-card__manual-label">{t.revOtherIncome}</label>
                <SearchableContractorSelect
                  options={incomeOptions}
                  selectedContractorId={manualRemainingIncomeId !== undefined ? manualRemainingIncomeId : null}
                  onChange={(entryId) => handleManualRemainingIncomeSelect(trn.index, entryId)}
                  placeholder={t.revOtherIncomePick}
                  searchPlaceholder={t.revSearchByName}
                  emptyText={t.revNoContractors}
                  disabled={hasManualNumber || hasManualAccount}
                />
              </div>
            </div>
          )}

          {/* Save apartment-mapping rule (only for income) — remembers this payer
              for future statements under the address this acceptance concerns. */}
          {trn.transactionType === 'income' && ruleFormOpen && (() => {
            // A row no rule caught may belong to a payer who already has one, written
            // the way the bank spelled them another month: then this row's phrase is
            // added to that rule rather than starting a second one.
            const offerAppend = !existingRule && addressMappings.length > 0;
            const awaitingPick = offerAppend && ruleMode === 'append' && !ruleAppendId;
            return (
              <div className="inline-form">
                <div className="form-field__hint">{t.apartmentMappingsHint}</div>
                {offerAppend && (
                  <ChoiceCards
                    single
                    options={[
                      { value: 'new', label: t.ruleModeNew, hint: t.ruleModeNewHint },
                      { value: 'append', label: t.ruleModeAppend, hint: t.ruleModeAppendHint },
                    ]}
                    selected={[ruleMode]}
                    onToggle={switchRuleMode}
                    disabled={ruleSaving}
                  />
                )}
                {offerAppend && ruleMode === 'append' && (
                  <FormField label={t.ruleAppendPick}>
                    <SearchableSelect
                      value={ruleAppendId || null}
                      options={appendOptions}
                      onChange={pickAppendRule}
                      placeholder={t.ruleAppendPickPlaceholder}
                      searchPlaceholder={t.ruleAppendSearch}
                      emptyText={t.noApartmentMappingsFound}
                      disabled={ruleSaving}
                      overlay
                      menuMinWidth={420}
                      menuMaxWidth={720}
                    />
                  </FormField>
                )}
                {!awaitingPick && (
                  // What is being checked and saved is what was there when Save was clicked.
                  <fieldset className="form-lock" disabled={ruleSaving}>
                    {!existingRule && rowIntermediary && (
                      <div className="review-card__manual-hint review-card__manual-hint--warning">
                        <Icon name="alert-triangle" size={12} />{' '}
                        {(offeredPhrase ? t.ruleIntermediaryPayer : t.ruleIntermediary).replace('{name}', rowIntermediary)}
                      </div>
                    )}
                    {showPhraseAdvice && phraseAdvice && (
                      <div className="review-card__manual-hint">
                        <Icon
                          name={phraseAdvice.status === 'searching' ? 'loader' : 'info'}
                          size={12}
                          className={phraseAdvice.status === 'searching' ? 'icon-spin' : undefined}
                        />{' '}
                        {phraseAdvice.status === 'searching' ? t.rulePhraseSearching
                          : phraseAdvice.status === 'found' ? t.rulePhraseFound
                            : phraseAdvice.status === 'none' ? t.rulePhraseNone
                              : t.rulePhraseUnavailable}
                      </div>
                    )}
                    <FormField label={t.apartmentMappingPhrases} hint={t.apartmentMappingPhrasesHint}>
                      <TagInput
                        values={rulePhrases}
                        onChange={(next) => { setRulePhrases(next); ruleTouched(); }}
                        placeholder={t.apartmentMappingMatchTextPlaceholder}
                        addLabel={t.add}
                        removeLabel={t.remove}
                      />
                    </FormField>
                    <FormField label={t.apartmentMappingRecognized} hint={t.apartmentMappingRecognizedHint}>
                      <input
                        type="text"
                        value={ruleRecognized}
                        onChange={(e) => { setRuleRecognized((e.target as HTMLInputElement).value); ruleTouched(); }}
                        placeholder={t.apartmentMappingRecognizedPlaceholder}
                      />
                    </FormField>
                    <FormField
                      label={t.apartmentMappingApartments}
                      hint={<>{t.apartmentMappingApartmentsHint} {t.apartmentMappingAccountHint}</>}
                      error={ruleError}
                    >
                      <ApartmentTargetsEditor
                        language={language}
                        drafts={ruleTargetDrafts}
                        onChange={(next) => { setRuleTargetDrafts(next); ruleTouched(); }}
                        accountPlaceholder={`np. ${apartmentPrefix}-00017A`}
                        disabled={ruleSaving}
                      />
                    </FormField>
                  </fieldset>
                )}
                {!ruleError && (
                  <RuleWarningsCallout
                    language={language}
                    warnings={ruleWarningList}
                    onReplacePhrase={(from, to) => { setRulePhrases(rulePhrases.map((phrase) => (phrase === from ? to : phrase))); ruleTouched(); }}
                    // A second rule for a payer who already has one: add the phrase there.
                    onAppendTo={offerAppend && ruleMode === 'new' ? (rule) => { setRuleMode('append'); pickAppendRule(rule.id); } : undefined}
                  />
                )}
                <div className="inline-form__actions">
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() => setRuleFormOpen(false)}
                    disabled={ruleSaving}
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    className="button button-small button-success"
                    onClick={submitRule}
                    disabled={ruleSaving || awaitingPick || apartmentTargetsFromDrafts(ruleTargetDrafts).length === 0}
                  >
                    <Icon name={ruleSaving ? 'loader' : 'check'} size={13} className={ruleSaving ? 'icon-spin' : undefined} />{' '}
                    {ruleWarningList.length ? t.ruleWarnSaveAnyway : existingRule ? t.save : ruleMode === 'append' ? t.ruleAppendSave : t.saveApartmentMappingRule}
                  </button>
                </div>
              </div>
            );
          })()}
          {trn.transactionType === 'income' && ruleSaved && !ruleFormOpen && (
            <div className="inline-status is-success">
              <Icon name="check-circle" size={14} /> {t.apartmentMappingSaved}
            </div>
          )}

          {/* Manual Contractor Selection (only for expense) */}
          {trn.transactionType === 'expense' && (
            <div className="review-card__manual">
              <div className="review-card__manual-field">
                <label className="review-card__manual-label">
                  {trn.matchedContractor?.contractorName ? t.revContractorChange : t.revContractorPick}
                </label>
                <SearchableContractorSelect
                  options={contractorOptions}
                  selectedContractorId={manualContractorId !== undefined ? manualContractorId : null}
                  onChange={(contractorId) => handleManualContractorSelect(trn.index, contractorId)}
                  placeholder={t.revContractorNone}
                  searchPlaceholder={t.revContractorSearch}
                  emptyText={t.revNoContractors}
                  disabled={manualRemainingCostId !== undefined}
                />
              </div>
              <div className="review-card__manual-field">
                <label className="review-card__manual-label">{t.revOtherCosts}</label>
                <SearchableContractorSelect
                  options={costOptions}
                  selectedContractorId={manualRemainingCostId !== undefined ? manualRemainingCostId : null}
                  onChange={(entryId) => handleManualRemainingCostSelect(trn.index, entryId)}
                  placeholder={t.revOtherCostsPick}
                  searchPlaceholder={t.revSearchByName}
                  emptyText={t.revNoContractors}
                  disabled={manualContractorId !== undefined}
                />
              </div>
            </div>
          )}

          {/* Teach a contractor this bank's spelling (expense only). Saved onto the
              contractor, so it applies to every future statement, not just this one. */}
          {trn.transactionType === 'expense' && altFormOpen && (
            <div className="inline-form">
              <div className="form-field__hint">{t.addAlternativeNameHint}</div>
              <FormRow>
                <FormField label={t.addAlternativeNameContractor}>
                  <SearchableContractorSelect
                    options={contractorOptions}
                    selectedContractorId={altContractorId}
                    onChange={(contractorId) => { setAltContractorId(contractorId); if (altError) setAltError(null); }}
                    placeholder={t.addAlternativeNameContractorPlaceholder}
                    searchPlaceholder={t.revContractorSearch}
                    emptyText={t.revNoContractors}
                  />
                </FormField>
                <FormField label={t.addAlternativeNameLabel} error={altError}>
                  <input
                    type="text"
                    value={altName}
                    onChange={(e) => { setAltName((e.target as HTMLInputElement).value); if (altError) setAltError(null); }}
                    placeholder={t.addAlternativeNamePlaceholder}
                  />
                </FormField>
              </FormRow>
              <div className="inline-form__actions">
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => setAltFormOpen(false)}
                  disabled={altSaving}
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  className="button button-small button-success"
                  onClick={submitAltName}
                  disabled={altSaving || !altContractorId || !altName.trim()}
                >
                  <Icon name={altSaving ? 'loader' : 'check'} size={13} className={altSaving ? 'icon-spin' : undefined} />{' '}
                  {t.addAlternativeNameSave}
                </button>
              </div>
            </div>
          )}
          {trn.transactionType === 'expense' && altSaved && !altFormOpen && (
            <div className="inline-status is-success">
              <Icon name="check-circle" size={14} /> {t.addAlternativeNameSaved}
            </div>
          )}

          {isExpense && expenseRuleForm && (
            <ExpenseRuleForm
              language={language}
              idPrefix={`exp-rule-${trn.index}`}
              contractors={expenseContractors}
              draft={expenseDraft}
              edited={expenseHit ? { rule: expenseHit.rule, owner: expenseHit.contractor } : undefined}
              row={{
                description: trn.original.description,
                counterparty: trn.original.counterparty,
                recipient: trn.original.recipientAccount,
              }}
              loanPart={trn.loanPart}
              payments={getOtherExpenses(trn)}
              loadPast={async () => (await loadPast())?.expenses}
              saveAtOnce={expenseRuleForm.saveAtOnce}
              onSave={async (contractorId, rule) => {
                await onSaveExpenseRule(trn.index, contractorId, rule, expenseHit?.contractor.id);
                setExpenseRuleForm(null);
                setExpenseRuleSaved(true);
              }}
              onCancel={() => setExpenseRuleForm(null)}
            />
          )}
          {isExpense && expenseRuleSaved && !expenseRuleForm && (
            <div className="inline-status is-success">
              <Icon name="check-circle" size={14} /> {t.expRuleSaved}
            </div>
          )}

          {/* Current Decision Status */}
          {currentDecision && (() => {
            let tone = 'is-success';
            let iconName: React.ComponentProps<typeof Icon>['name'] = 'check-circle';
            let label: string = t.revStatusAccepted;

            if (currentDecision.action === 'reject') {
              tone = 'is-danger';
              iconName = 'x-circle';
              label = t.revStatusRejected;
            } else if (currentDecision.action === 'clarify') {
              tone = 'is-warning';
              iconName = 'info';
              label = t.revStatusClarify;
            } else if (currentDecision.action === 'manual') {
              tone = 'is-manual';
              iconName = 'edit';
              if (trn.transactionType === 'income' && currentDecision.manualRemainingIncomeId) {
                const entry = remainingIncomeEntries.find(k => k.id === currentDecision.manualRemainingIncomeId);
                label = `${t.revStatusOtherIncome}: ${entry?.nazwa || t.revUnknown} (${entry?.kontoKontrahenta || ''})`;
              } else if (trn.transactionType === 'income' && mappingChoice) {
                const account = resolveApartmentAccount(
                  mappingChoice.apartmentNumber,
                  mappingChoice.kontoLokalu ?? null,
                  apartmentPrefix,
                );
                label = `${cutOptions && !needsApartmentChoice ? t.revCutChoiceStatus : t.mappingChoiceStatus}: ${mappingChoice.apartmentNumber}${account ? ` → ${account}` : ''}`;
              } else if (trn.transactionType === 'income' && currentDecision.manualApartmentNumber) {
                label = `${t.revStatusManualApartment}: ${currentDecision.manualApartmentNumber}`;
              } else if (trn.transactionType === 'expense' && currentDecision.manualRemainingCostId) {
                const entry = remainingCostEntries.find(k => k.id === currentDecision.manualRemainingCostId);
                label = `${t.revStatusOtherCost}: ${entry?.nazwa || t.revUnknown} (${entry?.kontoKontrahenta || ''})`;
              } else if (trn.transactionType === 'expense' && currentDecision.manualContractorId) {
                const selectedContractor = kontrahenci.find(k => k.id === currentDecision.manualContractorId);
                label = `${t.revStatusManualContractor}: ${selectedContractor?.nazwa || t.revUnknown}`;
              } else {
                label = t.revStatusManual;
              }
            }

            return (
              <div className={`review-card__status ${tone}`} role="status">
                <Icon name={iconName} size={14} />
                <span>{label}</span>
              </div>
            );
          })()}
        </div>
      );
    })()}
  </article>
  );
});

/** `map` without `key` — the same map when there was nothing to drop, so nothing re-renders. */
function withoutKey<V>(map: Map<number, V>, key: number): Map<number, V> {
  if (!map.has(key)) return map;
  const next = new Map(map);
  next.delete(key);
  return next;
}

/**
 * How many cards are put on screen at once. A statement of several hundred
 * rows used to mount every card in one go before the screen showed at all; now
 * the first ones appear at once and the rest follow a batch per tick. Every row
 * is still there within a moment, and the decisions the footer counts never
 * depended on what is drawn.
 */
const CARDS_FIRST = 40;
const CARDS_STEP = 40;

interface TransactionReviewScreenProps {
  reviewData: ConversionReviewData;
  language: Language;
  hasMoreFiles: boolean;
  remainingCount: number;
  onFinalizeAndNext: (decisions: ReviewDecision[]) => Promise<void>;
  onFinalizeAndStop: (decisions: ReviewDecision[]) => Promise<void>;
  onSkip: () => void;
  onCancel: () => void;
}

export const TransactionReviewScreen: React.FC<TransactionReviewScreenProps> = ({
  reviewData,
  language,
  hasMoreFiles,
  remainingCount,
  onFinalizeAndNext,
  onFinalizeAndStop,
  onSkip,
  onCancel,
}) => {
  const t = translations[language];
  const notify = useNotify();
  /**
   * The rows as this screen shows them. A copy, replaced row by row — never the
   * props edited in place: the AI re-match and a newly saved apartment rule both
   * change rows, and writing into `reviewData` behind React's back left the
   * memoized counts and search results showing the rows as they were before.
   */
  const [transactions, setTransactions] = useState<TransactionForReview[]>(reviewData.transactions);
  /**
   * Payments a certain rule books without acceptance — shown folded, for a look
   * and a way back. A row sent back moves into `transactions` and has to be decided.
   */
  const [autoRuleRows, setAutoRuleRows] = useState<TransactionForReview[]>(reviewData.autoRuleRows ?? []);
  const [decisions, setDecisions] = useState<Map<number, ReviewDecision>>(new Map());
  
  // Manual inputs start empty - extracted values are shown in the input field as default
  const [manualInputs, setManualInputs] = useState<Map<number, string>>(new Map());
  /**
   * "Konto lokalu" suffixes typed per row — the part after the prefix, e.g. "00017A".
   * Kept apart from manualInputs because the two are different statements: one names
   * the apartment and lets the app derive the account, the other names the account
   * outright. Lettered apartments can only be booked through this one.
   */
  const [manualAccounts, setManualAccounts] = useState<Map<number, string>>(new Map());
  /**
   * Per row, the composed account the user confirmed although its width is unusual
   * for this community ("Konto jest poprawne"). Until then such an account is not
   * booked: one zero too many is the usual typo (204-0090004).
   */
  const [confirmedAccounts, setConfirmedAccounts] = useState<Map<number, string>>(new Map());
  const [manualContractorIds, setManualContractorIds] = useState<Map<number, number | null>>(new Map());
  const [manualRemainingIncomeIds, setManualRemainingIncomeIds] = useState<Map<number, number | null>>(new Map());
  const [manualRemainingCostIds, setManualRemainingCostIds] = useState<Map<number, number | null>>(new Map());
  /**
   * Which apartment the user picked for a row matched by a rule that names several
   * of them. Its own map rather than a manualInput, because the pair (apartment,
   * account) comes from the rule as one unit — the two manual fields are mutually
   * exclusive precisely so a hand-typed pair can never disagree, and a pick from a
   * rule needs both halves at once.
   */
  const [mappingChoices, setMappingChoices] = useState<Map<number, ApartmentMappingTarget>>(new Map());
  
  const [kontrahenci, setKontrahenci] = useState<Kontrahent[]>([]);
  const [contractorSortOrder, setContractorSortOrder] = useState<ContractorSortOrder>('name-asc');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRerunningExpenseAI, setIsRerunningExpenseAI] = useState(false);
  const [rerunProgress, setRerunProgress] = useState<{ label: string; percent: number } | null>(null);
  // Frozen at the start of a run: the candidate list shrinks once results merge,
  // and the loader should keep showing what it actually set out to process.
  const [expenseRerunCount, setExpenseRerunCount] = useState(0);
  const [filter, setFilter] = useState<'all' | 'income' | 'expense' | 'undecided'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [addressMappings, setAddressMappings] = useState<ApartmentMapping[]>([]);
  // Read by the stable "Konto lokalu" handlers, which must not change identity on
  // every keystroke (each card is memoized on them).
  const accountWidthsRef = useRef<number[]>([]);
  accountWidthsRef.current = useMemo(() => knownAccountWidths(addressMappings), [addressMappings]);
  const manualAccountsRef = useRef(manualAccounts);
  manualAccountsRef.current = manualAccounts;
  const confirmedAccountsRef = useRef(confirmedAccounts);
  confirmedAccountsRef.current = confirmedAccounts;
  // Statement lines the parser could not read are not in the file; it is written
  // only once the user has said they saw that.
  const droppedLines = reviewData.droppedLines ?? [];
  const [droppedAcknowledged, setDroppedAcknowledged] = useState(false);
  const droppedOk = droppedLines.length === 0 || droppedAcknowledged;

  // Fixed part of every apartment account in this conversion, decided by the
  // account type of the community account the file belongs to.
  const apartmentPrefix = reviewData.apartmentPrefix || DEFAULT_ACCOUNT_CONFIG.apartmentPrefix;

  // Filter kontrahenci by type, then order per the user's preference so every
  // pick-list in the review screen is sorted consistently. A contractor can hold
  // several roles (`typy`), so it may legitimately appear in more than one list.
  // Memoized so the three filters + sorts don't re-run on every keystroke/click.
  const contractorEntries = useMemo(
    () => sortKontrahenci(kontrahenci.filter(k => hasTyp(k, 'Kontrahent')), contractorSortOrder),
    [kontrahenci, contractorSortOrder],
  );
  const remainingIncomeEntries = useMemo(
    () => sortKontrahenci(kontrahenci.filter(k => hasTyp(k, 'Pozostałe przychody')), contractorSortOrder),
    [kontrahenci, contractorSortOrder],
  );
  const remainingCostEntries = useMemo(
    () => sortKontrahenci(kontrahenci.filter(k => hasTyp(k, 'Pozostałe koszty')), contractorSortOrder),
    [kontrahenci, contractorSortOrder],
  );
  const expenseContractors = useMemo(
    () => sortKontrahenci(kontrahenci.filter(takesExpenses), contractorSortOrder),
    [kontrahenci, contractorSortOrder],
  );
  const expenseRuleIndex = useMemo(() => indexExpenseRules(expenseContractors), [expenseContractors]);
  // The same lists as pick-list options, once for every card.
  const contractorOptions = useMemo(() => contractorEntries.map(contractorOption), [contractorEntries]);
  const incomeOptions = useMemo(() => remainingIncomeEntries.map(contractorOption), [remainingIncomeEntries]);
  const costOptions = useMemo(() => remainingCostEntries.map(contractorOption), [remainingCostEntries]);

  // Past bookings are read once for the whole screen, in the background: the cards
  // come up without them and gain "Poprzednio wybrano" when they arrive.
  const loadPast = usePastBookings(reviewData.adresName, true);
  const [past, setPast] = useState<PastPayments>();
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Each wait is limited; an archive of many files may need more than one.
      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        const read = await loadPast();
        if (cancelled) return;
        if (read) { setPast(read); return; }
      }
    })();
    return () => { cancelled = true; };
  }, [loadPast]);

  // Load kontrahenci + sort preference on mount
  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      try {
        const [result, settings] = await Promise.all([
          window.electronAPI.getKontrahenci(),
          window.electronAPI.getSettings(),
        ]);
        if (cancelled) return;
        setKontrahenci(result);
        setContractorSortOrder(settings.contractorSortOrder ?? 'name-asc');
      } catch (error) {
        // Without the contractor lists every pick-list on this screen would be empty.
        if (!cancelled) notify.error(ipcErrorMessage(error, t.errorUnexpected));
      }
    };
    void loadData();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the current apartment-mapping rules of the address this acceptance
  // concerns, so matched income rows can offer "edit rule" instead of "add".
  useEffect(() => {
    if (reviewData.adresId == null) {
      setAddressMappings([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const adresy = await window.electronAPI.getAdresy();
      const adres = adresy.find(a => a.id === reviewData.adresId);
      if (!cancelled) setAddressMappings(adres?.apartmentMappings || []);
    })();
    return () => { cancelled = true; };
  }, [reviewData.adresId]);

  // Progress for the on-demand expense re-match. The main process reports it on
  // the same channel a conversion uses, so it is filtered down to this file.
  useEffect(() => {
    if (!window.electronAPI?.onConversionProgress) return;
    const unsubscribe = window.electronAPI.onConversionProgress((p: any) => {
      if (p?.fileName !== reviewData.fileName) return;
      setRerunProgress({ label: p.label, percent: p.percent });
    });
    return () => {
      try { unsubscribe?.(); } catch { /* ignore */ }
    };
  }, [reviewData.fileName]);

  /**
   * Expenses worth sending back to the AI: still without a contractor, and not
   * touched by the user in this session. Anything the user already decided,
   * picked a contractor for, or typed into is left alone — a re-match must never
   * overwrite work done two minutes ago in this very screen. Computed over the
   * whole set, not the filtered view, so the active filter can't silently
   * shrink the batch.
   */
  const expenseRerunIndices = useMemo(() => {
    const untouched = (index: number) =>
      !decisions.has(index) &&
      !manualContractorIds.has(index) &&
      !manualRemainingCostIds.has(index) &&
      !manualInputs.has(index);
    return transactions
      .filter(
        (trn) =>
          trn.transactionType === 'expense' &&
          !trn.matchedContractor?.contractorName &&
          untouched(trn.index),
      )
      .map((trn) => trn.index);
  }, [transactions, decisions, manualContractorIds, manualRemainingCostIds, manualInputs]);

  const handleRerunExpenseAI = async () => {
    if (isRerunningExpenseAI || expenseRerunIndices.length === 0) return;

    setIsRerunningExpenseAI(true);
    setExpenseRerunCount(expenseRerunIndices.length);
    setRerunProgress({ label: t.rerunExpenseAIStarting, percent: 0 });
    try {
      const result = await window.electronAPI.rerunExpenseAI(
        reviewData.tempConversionId,
        expenseRerunIndices,
        reviewData.fileName,
      );

      if (!result.success) {
        notify.error(`${t.rerunExpenseAIFailed}: ${ipcErrorMessage(result.error, '')}`);
        return;
      }

      // Merge the refreshed rows as new row objects, matching how the
      // apartment-mapping rule flow updates this screen. Indices are stable, so
      // all per-row local state (decisions, manual picks) stays aligned.
      const updatedByIndex = new Map((result.updated ?? []).map((u) => [u.index, u]));
      if (updatedByIndex.size > 0) {
        setTransactions((prev) =>
          prev.map((trn) => {
            const updated = updatedByIndex.get(trn.index);
            return updated
              ? { ...trn, extracted: updated.extracted, matchedContractor: updated.matchedContractor }
              : trn;
          }),
        );
      }

      const matched = result.matchedCount ?? 0;
      const processed = result.processedCount ?? 0;
      if (matched > 0) {
        notify.success(`${t.rerunExpenseAIMatched} ${matched}/${processed}`);
      } else {
        notify.warning(t.rerunExpenseAINoMatches);
      }
    } catch (error) {
      notify.error(
        `${t.rerunExpenseAIFailed}: ${ipcErrorMessage(error, t.errorUnexpected)}`,
      );
    } finally {
      setIsRerunningExpenseAI(false);
      setRerunProgress(null);
    }
  };

  // Free-text search across every field of a transaction.
  const matchesSearch = (trn: TransactionForReview): boolean => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      trn.original.date,
      String(trn.original.amount),
      trn.original.description,
      trn.original.counterparty,
      trn.extracted.apartmentNumber,
      trn.extracted.fullAddress,
      trn.extracted.streetName,
      trn.extracted.buildingNumber,
      trn.extracted.tenantName,
      trn.matchedContractor?.contractorName,
      trn.matchedContractor?.contractorAccount,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  };

  // Stable position of each transaction in the original list — built once so the
  // render loops below don't do an O(n) indexOf per row (was O(n²) per render).
  // By the row's index, not its object: a refreshed row is a new object.
  const transactionPosition = useMemo(() => {
    const m = new Map<number, number>();
    transactions.forEach((trn, i) => m.set(trn.index, i));
    return m;
  }, [transactions]);

  // Filter transactions based on selected filter + search term. Memoized so a
  // keystroke/decision doesn't re-scan every transaction five times per render.
  const filteredTransactions = useMemo(() => transactions.filter(trn => {
    if (!matchesSearch(trn)) return false;
    if (filter === 'all') return true;
    if (filter === 'undecided') return !decisions.has(trn.index);
    return trn.transactionType === filter;
  }), [transactions, filter, decisions, searchTerm]);

  // Group transactions by type
  const incomeTransactions = useMemo(
    () => filteredTransactions.filter(trn => trn.transactionType === 'income'),
    [filteredTransactions],
  );
  const expenseTransactions = useMemo(
    () => filteredTransactions.filter(trn => trn.transactionType === 'expense'),
    [filteredTransactions],
  );

  // Count totals for filter badges
  const { totalIncome, totalExpense } = useMemo(() => ({
    totalIncome: transactions.filter(trn => trn.transactionType === 'income').length,
    totalExpense: transactions.filter(trn => trn.transactionType === 'expense').length,
  }), [transactions]);
  const totalUndecided = useMemo(
    () => transactions.filter(trn => !decisions.has(trn.index)).length,
    [transactions, decisions],
  );

  // Cards go on screen in batches — see CARDS_FIRST. Only what is drawn is
  // staggered; filters, counts and the decisions work on every row.
  const [cardLimit, setCardLimit] = useState(CARDS_FIRST);
  useEffect(() => {
    if (cardLimit >= filteredTransactions.length) return;
    const timer = setTimeout(() => setCardLimit((n) => n + CARDS_STEP), 16);
    return () => clearTimeout(timer);
  }, [cardLimit, filteredTransactions.length]);

  // Every handler below is handed to the memoized cards, so each keeps one
  // identity for the screen's life and reads state only through updaters.
  const handleDecision = useCallback((index: number, action: 'accept' | 'reject' | 'clarify') => {
    setDecisions(prev => new Map(prev).set(index, { index, action }));
    // Clear manual input if switching away from manual
    setManualInputs(prev => withoutKey(prev, index));
    // Accept/reject/clarify replace the destination outright, so a pick from a
    // multi-apartment rule must not stay highlighted as if it still applied.
    setMappingChoices(prev => withoutKey(prev, index));
    setManualAccounts(prev => withoutKey(prev, index));
    // Clear manual contractor selection if switching away from manual
    setManualContractorIds(prev => withoutKey(prev, index));
    // Clear remaining income/cost selections
    setManualRemainingIncomeIds(prev => withoutKey(prev, index));
    setManualRemainingCostIds(prev => withoutKey(prev, index));
  }, []);

  /** Forget a rule pick for this row — used whenever a competing assignment wins. */
  const clearMappingChoice = useCallback((index: number) => {
    setMappingChoices(prev => withoutKey(prev, index));
  }, []);

  /**
   * Book this row onto one of the apartments its rule names (null clears the pick).
   *
   * The decision carries both halves of the rule's entry: the account symbol is
   * what the exporters book to, the number is what makes the record readable. They
   * come from one rule entry, so unlike two hand-typed fields they cannot disagree.
   * A lettered apartment with no account on the rule is not offered at all — there
   * would be nothing to book it to — so `resolveApartmentAccount` never fails here.
   */
  const handleMappingChoice = useCallback((index: number, target: ApartmentMappingTarget | null) => {
    if (!target) {
      setMappingChoices(prev => {
        const next = new Map(prev);
        next.delete(index);
        return next;
      });
      setDecisions(prev => {
        const next = new Map(prev);
        next.delete(index);
        return next;
      });
      return;
    }

    const account = resolveApartmentAccount(
      target.apartmentNumber,
      target.kontoLokalu ?? null,
      apartmentPrefix,
    );
    if (!account) return;

    setMappingChoices(prev => new Map(prev).set(index, target));
    // The other ways of resolving this row are mutually exclusive with the pick.
    setManualInputs(prev => { const m = new Map(prev); m.delete(index); return m; });
    setManualAccounts(prev => { const m = new Map(prev); m.delete(index); return m; });
    setManualRemainingIncomeIds(prev => { const m = new Map(prev); m.delete(index); return m; });
    setDecisions(prev => new Map(prev).set(index, {
      index,
      action: 'manual',
      manualApartmentNumber: target.apartmentNumber,
      manualApartmentAccount: account,
    }));
  }, [apartmentPrefix]);

  const handleManualInput = useCallback((index: number, value: string) => {
    clearMappingChoice(index);
    // If value is empty or only whitespace, remove from manual inputs and clear decision
    const empty = !value || value.trim().length === 0;
    setManualInputs(prev => {
      const next = new Map(prev);
      if (empty) next.delete(index);
      else next.set(index, value);
      return next;
    });
    setDecisions(prev => {
      const next = new Map(prev);
      // A lettered number ("17A") names the apartment but not its account, and the
      // app must not invent one — the row stays undecided until the user uses
      // "Konto lokalu" instead. The field shows why.
      if (empty || isLetteredApartment(value.trim())) {
        next.delete(index);
      } else {
        // Set manual input and create manual decision
        next.set(index, {
          index,
          action: 'manual',
          manualApartmentNumber: value,
        });
      }
      return next;
    });
  }, [clearMappingChoice]);

  /**
   * "Konto lokalu": the user states the account symbol outright. Used for lettered
   * apartments, whose symbol the app is not allowed to derive — see
   * resolveApartmentAccount. The value stored is the suffix; the prefix is fixed by
   * the account type and only shown.
   */
  const handleManualAccountInput = useCallback((index: number, value: string) => {
    clearMappingChoice(index);
    const account = composeApartmentAccount(apartmentPrefix, value);
    const empty = !value || value.trim().length === 0;
    setManualAccounts(prev => {
      const next = new Map(prev);
      if (empty) next.delete(index);
      else next.set(index, value);
      return next;
    });
    // An account of a width this community does not use waits for "Konto jest
    // poprawne" — see confirmedAccounts.
    const doubtful = !!account
      && confirmedAccountsRef.current.get(index) !== account
      && accountWidthDoubt(account, accountWidthsRef.current) !== null;
    setDecisions(prev => {
      const next = new Map(prev);
      // While the symbol is still incomplete there is nothing to book yet, so no
      // decision is recorded — the row stays undecided rather than half-decided.
      if (!empty && account && !doubtful) {
        next.set(index, {
          index,
          action: 'manual',
          manualApartmentAccount: account,
        });
      } else {
        next.delete(index);
      }
      return next;
    });
  }, [apartmentPrefix, clearMappingChoice]);

  /**
   * The payments a phrase of this row's rule must not catch: read as an apartment on
   * their own, without a rule. The same payer read as the same number as this row is
   * left out — that is the very misreading the rule is being written for.
   */
  const getOtherReadPayments = useCallback((own: TransactionForReview) => {
    const ownPayer = phraseNeedle(own.original.counterparty || '');
    const ownReading = rowReading(own);
    return transactions.flatMap((other) => {
      if (other.index === own.index || other.transactionType !== 'income' || other.extracted.matchedByManualMapping) return [];
      const apartment = rowReading(other);
      if (!apartment) return [];
      const payer = (other.original.counterparty || '').trim();
      if (apartment === ownReading && phraseNeedle(payer) === ownPayer) return [];
      return [{ payer, apartment, text: `${other.original.counterparty} ${other.original.description}` }];
    });
  }, [transactions]);

  /** The statement's expenses matched without a rule, which a rule from this row must not take. */
  const getOtherExpenses = useCallback((own: TransactionForReview): ExpenseReading[] =>
    transactions.flatMap((other) => {
      const account = other.matchedContractor?.contractorAccount?.trim();
      if (other.index === own.index || other.transactionType !== 'expense' || !account || other.extracted.matchedExpenseRule) return [];
      return [{
        description: other.original.description,
        counterparty: other.original.counterparty,
        recipient: other.original.recipientAccount,
        account,
      }];
    }), [transactions]);

  /** "Konto jest poprawne": book the typed account despite its unusual width. */
  const handleConfirmManualAccount = useCallback((index: number) => {
    const account = composeApartmentAccount(apartmentPrefix, manualAccountsRef.current.get(index) ?? '');
    if (!account) return;
    setConfirmedAccounts(prev => new Map(prev).set(index, account));
    setDecisions(prev => new Map(prev).set(index, {
      index,
      action: 'manual',
      manualApartmentAccount: account,
    }));
  }, [apartmentPrefix]);

  const handleManualContractorSelect = useCallback((index: number, contractorId: number | null) => {
    // If contractorId is null, remove from manual selections and clear decision;
    // otherwise set manual contractor selection and create manual decision.
    setManualContractorIds(prev => {
      const next = new Map(prev);
      if (contractorId === null) next.delete(index);
      else next.set(index, contractorId);
      return next;
    });
    setDecisions(prev => {
      const next = new Map(prev);
      if (contractorId === null) next.delete(index);
      else next.set(index, { index, action: 'manual', manualContractorId: contractorId });
      return next;
    });
  }, []);

  const handleManualRemainingIncomeSelect = useCallback((index: number, entryId: number | null) => {
    clearMappingChoice(index);
    setManualRemainingIncomeIds(prev => {
      const next = new Map(prev);
      if (entryId === null) next.delete(index);
      else next.set(index, entryId);
      return next;
    });
    setDecisions(prev => {
      const next = new Map(prev);
      if (entryId === null) next.delete(index);
      else next.set(index, { index, action: 'manual', manualRemainingIncomeId: entryId });
      return next;
    });
  }, [clearMappingChoice]);

  const handleManualRemainingCostSelect = useCallback((index: number, entryId: number | null) => {
    setManualRemainingCostIds(prev => {
      const next = new Map(prev);
      if (entryId === null) next.delete(index);
      else next.set(index, entryId);
      return next;
    });
    setDecisions(prev => {
      const next = new Map(prev);
      if (entryId === null) next.delete(index);
      else next.set(index, { index, action: 'manual', manualRemainingCostId: entryId });
      return next;
    });
  }, []);

  // The assistant reads this screen when asked (its `biezacy_ekran` tool) —
  // built only at that moment, never on render.
  const asystent = useAsystent();
  const zapytajAsystenta = asystent?.zapytaj;
  useAsystentEkran(() => ({
    tytul: `Przegląd transakcji — ${reviewData.fileName}`,
    dane: opisPrzegladu({
      fileName: reviewData.fileName,
      bankName: reviewData.bankName,
      adresName: reviewData.adresName,
      transactions,
      decisions,
      powodWstrzymania: (trn) => (trn.extracted.holdReason ? t[HOLD_REASON_KEYS[trn.extracted.holdReason]] : null),
    }),
  }));
  const askAssistant = useCallback(
    (trn: TransactionForReview, position: number) =>
      zapytajAsystenta?.(
        t.asyPytanieOTransakcje
          .replace('{n}', String(position + 1))
          .replace('{date}', trn.original.date)
          .replace('{amount}', `${trn.original.amount} PLN`)
          .replace('{who}', trn.original.counterparty || trn.original.description.slice(0, 60)),
      ),
    [zapytajAsystenta, t],
  );

  const [reports, setReports] = useState<Map<number, ReportState>>(new Map());
  const changeReport = useCallback((index: number, patch: Partial<ReportState>) => {
    setReports((prev) => new Map(prev).set(index, { ...(prev.get(index) ?? NO_REPORT), ...patch }));
  }, []);
  const reportProblem = useCallback(
    (report: CardReport) =>
      window.electronAPI.reportRecognitionProblem({
        ...report,
        recognised: reviewData.transactions.find((r) => r.index === report.transaction.index)
          ?? report.transaction,
        tempConversionId: reviewData.tempConversionId,
        pdfName: reviewData.pdfPath?.split(/[\\/]/).pop() ?? null,
      }),
    [reviewData],
  );

  // Save a new apartment-mapping rule under the address this acceptance concerns.
  // The rule is auto-attached to reviewData.adresId (no address picker needed).
  // Afterwards the current transaction is treated as a confirmed match (same as
  // on subsequent runs): apartment filled in, flagged, and accepted.
  /**
   * Append a spelling to a contractor's alternative names, so the deterministic
   * matcher resolves this vendor on every future statement without an AI call.
   * The expense-side twin of handleSaveApartmentMapping.
   */
  const handleSaveAlternativeName = useCallback(async (index: number, contractorId: number, alternativeName: string) => {
    const phrase = alternativeName.trim();
    if (!phrase) throw new Error(t.fillAllFields);

    // Re-read rather than trust the list loaded on mount: the contractor may
    // have been edited elsewhere since, and we are about to write its whole
    // alternativeNames array back.
    const all = await window.electronAPI.getKontrahenci();
    const contractor = all.find((k) => k.id === contractorId);
    if (!contractor) throw new Error(t.addAlternativeNameMissingContractor);

    const existing = contractor.alternativeNames || [];
    const normalized = phrase.toLowerCase();
    if (
      contractor.nazwa.trim().toLowerCase() === normalized ||
      existing.some((n) => n.trim().toLowerCase() === normalized)
    ) {
      throw new Error(t.addAlternativeNameDuplicate);
    }

    const nextAlternatives = [...existing, phrase];
    await window.electronAPI.updateKontrahent(
      contractor.id,
      contractor.nazwa,
      contractor.kontoKontrahenta,
      contractor.nip,
      nextAlternatives,
      contractor.typy,
    );

    // Reflect it locally so the pick-lists and any later save use fresh data.
    setKontrahenci(all.map((k) => (k.id === contractorId ? { ...k, alternativeNames: nextAlternatives } : k)));

    // Resolve this row too: teaching the matcher is almost always done right
    // after deciding which contractor it is, so assign it instead of making the
    // user pick the same contractor a second time in the dropdown.
    handleManualContractorSelect(index, contractorId);
  }, [t, handleManualContractorSelect]);

  /** Save an expense rule and book the row it was made from. */
  const handleSaveExpenseRule = useCallback(async (index: number, contractorId: number, rule: ExpenseRule, movedFrom?: number) => {
    const saved = await window.electronAPI.addExpenseRule(contractorId, rule);
    if (!saved) throw new Error(t.addAlternativeNameMissingContractor);
    let all = await window.electronAPI.getKontrahenci();
    const previous = movedFrom !== undefined && movedFrom !== contractorId
      ? all.find((entry) => entry.id === movedFrom)
      : undefined;
    if (previous) {
      // Added to the new contractor first: a failure in between leaves two rules, never none.
      await window.electronAPI.updateKontrahent(
        previous.id,
        previous.nazwa,
        previous.kontoKontrahenta,
        previous.nip,
        previous.alternativeNames,
        previous.typy,
        (previous.reguly ?? []).filter((entry) => entry.id !== rule.id),
      );
      all = await window.electronAPI.getKontrahenci();
    }
    setKontrahenci(all);
    // The matched contractor stays as converted: the main process holds that match, and
    // "Akceptuj" books it. The rule's answer is the explicit pick below.
    setTransactions(prev => prev.map(trn => (trn.index === index
      ? {
          ...trn,
          extracted: { ...trn.extracted, matchedExpenseRule: { kontrahentId: saved.id, ruleId: rule.id } },
          ruleHitOnly: false,
        }
      : trn)));
    setManualContractorIds(prev => withoutKey(prev, index));
    setManualRemainingCostIds(prev => withoutKey(prev, index));
    if (hasTyp(saved, 'Kontrahent')) handleManualContractorSelect(index, saved.id);
    else handleManualRemainingCostSelect(index, saved.id);
  }, [t, handleManualContractorSelect, handleManualRemainingCostSelect]);

  const handleMarkExpenseRuleCertain = useCallback(async ({ contractor, rule }: ExpenseRuleHit) => {
    const label = expenseRuleLabel(rule);
    const confirmed = await notify.confirm(
      fill(t.expRuleMarkCertainBody, {
        phrase: label,
        target: expenseRuleTargetText(contractor),
        history: expenseRuleHistoryText(rule, contractor, t, language),
        section: t.ruleAutoTitle,
      }),
      { title: t.ruleMarkCertainTitle, confirmLabel: t.ruleMarkCertainConfirm, cancelLabel: t.cancel },
    );
    if (!confirmed) return;
    try {
      const stored = await window.electronAPI.setExpenseRuleCertain(contractor.id, rule.id, true);
      if (!stored) {
        notify.error(t.expRuleMarkCertainRefused);
        return;
      }
      setKontrahenci(prev => prev.map(entry => (entry.id === contractor.id
        ? { ...entry, reguly: (entry.reguly ?? []).map(other => (other.id === stored.id ? stored : other)) }
        : entry)));
      notify.success(fill(t.expRuleMarkCertainDone, { phrase: label }));
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected));
    }
  }, [notify, t, language]);

  const handleSaveApartmentMapping = useCallback(async (
    index: number,
    phrases: string[],
    targets: ApartmentMappingTarget[],
    recognizedApartment: string | null,
    editId?: string,
  ): Promise<boolean> => {
    if (reviewData.adresId == null) throw new Error(t.apartmentMappingNeedsAddress);
    const adresy = await window.electronAPI.getAdresy();
    const adres = adresy.find(a => a.id === reviewData.adresId);
    if (!adres) throw new Error('Address not found');
    const current = adres.apartmentMappings || [];
    // Block a duplicate against *other* rules: one of the phrases (case and
    // diacritics aside) another rule already answers for the same reading.
    const conflict = conflictingRule(
      current,
      { matchText: phrases[0] ?? '', additionalMatchTexts: phrases.slice(1), recognizedApartment: recognizedApartment ?? undefined },
      editId,
    );
    if (conflict) {
      throw new Error(t.apartmentMappingDuplicate.replace('{phrase}', conflict.phrase).replace('{rule}', conflict.rule.matchText));
    }
    // Editing rebuilds the rule from the form, so clearing an account or removing an
    // apartment actually takes effect; only the note (which this form has no field
    // for) is carried over from the stored rule.
    const edited = editId ? current.find(m => m.id === editId) : undefined;
    const mapping = buildApartmentMapping(
      {
        id: editId
          || ((typeof crypto !== 'undefined' && 'randomUUID' in crypto)
            ? crypto.randomUUID()
            : `m-${Date.now()}-${Math.random().toString(36).slice(2)}`),
        phrases,
        note: edited?.note,
        recognizedApartment,
        // Trust follows the rule only while the rule is still what it was vouched for.
        certain: edited?.certain,
        stats: edited?.stats,
      },
      targets,
    );
    if (!mapping) throw new Error(t.fillAllFields);
    if (edited && losesRuleTrust(edited, mapping)) {
      const confirmed = await notify.confirm(ruleChangeQuestion(edited, mapping, t, language), {
        title: t.ruleChangeTitle,
        confirmLabel: t.ruleChangeConfirm,
        cancelLabel: t.cancel,
      });
      if (!confirmed) return false;
    }
    const nextMappings = editId
      ? current.map(m => (m.id === editId ? mapping : m))
      : [...current, mapping];
    await window.electronAPI.updateAdres(
      adres.id,
      adres.nazwa,
      adres.alternativeNames || [],
      adres.swrkIdentifiers || [],
      adres.bankId ?? null,
      adres.accountNumbers || [],
      nextMappings,
    );
    setAddressMappings(nextMappings);

    // Reflect the rule immediately in this view: the transaction now counts as a
    // match (flagged, apartment filled), just like it would on the next run.
    const ruleTargets = mappingTargets(mapping);
    const single = ruleTargets.length === 1 ? ruleTargets[0] : null;
    setTransactions(prev =>
      prev.map(trn =>
        trn.index === index
          ? {
              ...trn,
              extracted: {
                ...trn.extracted,
                matchedByManualMapping: true,
                // The rule saved just now is the one that decided this row.
                matchedRule: { adresId: reviewData.adresId as number, ruleId: mapping.id },
                confidence: 95,
                // Several apartments ⇒ the row has a shortlist, not an answer: exactly the
                // state the matcher produces for such a rule, so this screen behaves the same
                // whether the rule was written now or before the conversion ran.
                apartmentNumber: single ? single.apartmentNumber : null,
                accountOverride: single?.kontoLokalu ?? null,
                needsAccount: false,
                // The reading the rule corrects, so the card finds this very rule.
                recognizedApartment: mapping.recognizedApartment ?? null,
                // A rule's answer is not checked against the cut field — the same
                // as on the next run, where the guard leaves rule matches alone.
                truncatedField: null,
                holdReason: trn.extracted.holdReason === 'truncated-field' ? null : trn.extracted.holdReason,
              },
              // The server's verdict was about the rule as it stood before this edit.
              ruleHitOnly: false,
            }
          : trn,
      ),
    );
    // Clear any manual override for this transaction, then book it.
    setManualInputs(prev => { const m = new Map(prev); m.delete(index); return m; });
    setManualAccounts(prev => { const m = new Map(prev); m.delete(index); return m; });
    setManualRemainingIncomeIds(prev => { const m = new Map(prev); m.delete(index); return m; });
    clearMappingChoice(index);
    setDecisions(prev => {
      const m = new Map(prev);
      if (!single) {
        // Nothing to book yet — the user has just said this payer owns several
        // apartments, and the picker now asks which one this transfer is for.
        m.delete(index);
        return m;
      }
      // Carry the value explicitly instead of a bare 'accept'. The rule was created
      // after the conversion ran, so the main process still holds the pre-rule
      // extraction for this row; 'accept' would book that, not what was just
      // defined — and for a lettered apartment there would be nothing to book.
      m.set(index, single.kontoLokalu
        ? { index, action: 'manual', manualApartmentAccount: single.kontoLokalu }
        : { index, action: 'manual', manualApartmentNumber: single.apartmentNumber });
      return m;
    });
    return true;
  }, [reviewData.adresId, t, language, notify, clearMappingChoice]);

  /**
   * Vouch for the rule that decided this row: its payments stop coming to
   * acceptance. A confirmation first — it says what the rule does and what the
   * rule's record is — because this is the one click that removes a check.
   */
  const handleMarkRuleCertain = useCallback(async (rule: ApartmentMapping) => {
    const adresId = reviewData.adresId;
    if (adresId == null) return;
    const phrase = mappingPhrases(rule)[0] ?? rule.matchText;
    const confirmed = await notify.confirm(
      fill(t.ruleMarkCertainBody, {
        phrase,
        target: ruleTargetText(rule, t),
        history: ruleHistoryText(rule, t, language),
        section: t.ruleAutoTitle,
      }),
      { title: t.ruleMarkCertainTitle, confirmLabel: t.ruleMarkCertainConfirm, cancelLabel: t.cancel },
    );
    if (!confirmed) return;
    try {
      const stored = await window.electronAPI.setRuleCertain(adresId, rule.id, true);
      if (!stored) {
        notify.error(t.ruleMarkCertainRefused);
        return;
      }
      setAddressMappings(prev => prev.map(m => (m.id === stored.id ? stored : m)));
      notify.success(fill(t.ruleMarkCertainDone, { phrase }));
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.errorUnexpected));
    }
  }, [reviewData.adresId, notify, t, language]);

  /** Rows that are here only because a rule matched them, and nobody has answered yet — each side on its own. */
  const { incomeRuleHits, expenseRuleHits } = useMemo(
    () => {
      const open = transactions.filter(
          trn =>
            trn.ruleHitOnly === true &&
            !decisions.has(trn.index) &&
            // Something typed but not yet an answer (an apartment with a letter, an unfinished
            // account): that is the user's work in progress, not a row to accept in bulk.
            !(manualInputs.get(trn.index) ?? '').trim() &&
            !(manualAccounts.get(trn.index) ?? '').trim(),
        );
      const indexesOf = (type: 'income' | 'expense') =>
        open.filter(trn => trn.transactionType === type).map(trn => trn.index);
      return { incomeRuleHits: indexesOf('income'), expenseRuleHits: indexesOf('expense') };
    },
    [transactions, decisions, manualInputs, manualAccounts],
  );

  /** "Akceptuj wszystkie z reguł": one confirmation, then every such payment is accepted. */
  const handleAcceptAllFromRules = async (type: 'income' | 'expense') => {
    const indexes = type === 'income' ? incomeRuleHits : expenseRuleHits;
    if (indexes.length === 0) return;
    const body = type === 'income' ? t.ruleAcceptAllBody : t.expRuleAcceptAllBody;
    const confirmed = await notify.confirm(fill(body, { count: indexes.length }), {
      title: type === 'income' ? t.ruleAcceptAllTitle : t.expRuleAcceptAllTitle,
      confirmLabel: t.ruleAcceptAllConfirm,
      cancelLabel: t.cancel,
    });
    if (!confirmed) return;
    const chosen = new Set(indexes);
    // Only rows still without an answer: the user may have answered one while the question was open.
    setDecisions(prev => {
      const next = new Map(prev);
      for (const index of chosen) if (!next.has(index)) next.set(index, { index, action: 'accept' });
      return next;
    });
    const keepOthers = <V,>(prev: Map<number, V>): Map<number, V> => {
      const next = new Map(prev);
      for (const index of chosen) if (!decisions.has(index)) next.delete(index);
      return next;
    };
    setManualInputs(keepOthers);
    setManualAccounts(keepOthers);
    setMappingChoices(keepOthers);
    setManualContractorIds(keepOthers);
    setManualRemainingCostIds(keepOthers);
  };

  /** Send a payment a certain rule booked back to acceptance — it then needs an answer like any other. */
  const handleReturnAutoRow = (row: TransactionForReview) => {
    setAutoRuleRows(prev => prev.filter(r => r.index !== row.index));
    setTransactions(prev => [...prev.filter(r => r.index !== row.index), row].sort((a, b) => a.index - b.index));
  };

  /** How an answer that differs from the rule reads in the question ("lokal 15", "odrzucenie"). */
  const describeAnswer = (decision: ReviewDecision): string => {
    if (decision.action === 'reject') return t.ruleAnswerReject;
    if (decision.action === 'clarify') return t.ruleAnswerClarify;
    if (decision.manualApartmentAccount) {
      // The suffix after the prefix is what the user typed; the whole symbol is what is booked.
      return fill(t.ruleAnswerAccount, { account: decision.manualApartmentAccount });
    }
    if (decision.manualApartmentNumber?.trim()) {
      return fill(t.ruleAnswerApartment, { apartment: decision.manualApartmentNumber.trim() });
    }
    const contractorId = decision.manualContractorId ?? decision.manualRemainingCostId;
    const contractor = contractorId ? kontrahenci.find(entry => entry.id === contractorId) : undefined;
    if (contractor) return expenseRuleTargetText(contractor);
    return t.ruleAnswerOther;
  };

  /**
   * "Na pewno inaczej?" — once, for the whole screen, when the user leaves it: a
   * rule that has held up (confirmed in several months, or marked certain) was
   * overruled on some payments. Asking at each keystroke would nag while the
   * apartment is still being typed. Resolves true when it is fine to go on.
   */
  const confirmOverruledRules = async (): Promise<boolean> => {
    const byIndex = new Map(transactions.map(trn => [trn.index, trn] as const));
    const lines: string[] = [];
    let anyCertain = false;
    let anyIncome = false;
    let anyExpense = false;
    for (const decision of decisions.values()) {
      const trn = byIndex.get(decision.index);
      const expenseRef = trn?.ruleHitOnly === true ? trn.extracted.matchedExpenseRule : undefined;
      const hit = expenseRef ? expenseRuleIndex.get(expenseRuleKey(expenseRef)) : undefined;
      if (hit) {
        const { contractor, rule } = hit;
        if (!shouldAskBeforeDeviatingExpense(rule, contractor) || answerAgreesWithExpenseRule(decision, contractor, kontrahenci)) continue;
        const certain = isExpenseRuleCertain(rule, contractor);
        anyCertain ||= certain;
        anyExpense = true;
        lines.push(
          fill(t.expRuleDeviateLine, {
            phrase: expenseRuleLabel(rule),
            target: expenseRuleTargetText(contractor),
            history: certain
              ? t.ruleDeviateHistoryCertain
              : fill(t.ruleDeviateHistoryConfirmed, { months: monthsLabel(expenseRuleStats(rule, contractor).confirmed, language) }),
            answer: describeAnswer(decision),
          }),
        );
        continue;
      }
      const ref = trn?.extracted.matchedRule;
      if (!trn || trn.ruleHitOnly !== true || !ref || ref.adresId !== reviewData.adresId) continue;
      const rule = addressMappings.find(m => m.id === ref.ruleId);
      if (!rule || !shouldAskBeforeDeviating(rule) || answerAgreesWithRule(decision, rule)) continue;
      const certain = isRuleCertain(rule);
      anyCertain ||= certain;
      anyIncome = true;
      lines.push(
        fill(t.ruleDeviateLine, {
          phrase: rulePhraseFor(rule, trn),
          target: ruleTargetText(rule, t),
          history: certain
            ? t.ruleDeviateHistoryCertain
            : fill(t.ruleDeviateHistoryConfirmed, { months: monthsLabel(ruleTrustStats(rule).confirmed, language) }),
          answer: describeAnswer(decision),
        }),
      );
    }
    if (lines.length === 0) return true;
    const SHOWN = 8;
    const shown = lines.slice(0, SHOWN);
    if (lines.length > SHOWN) shown.push(fill(t.ruleDeviateMore, { count: lines.length - SHOWN }));
    const message = [
      t.ruleDeviateIntro,
      shown.join('\n'),
      [
        anyIncome && fill(t.ruleDeviateOutro, { edit: t.editApartmentLink }),
        anyExpense && fill(t.expRuleDeviateOutro, { edit: t.expRuleEdit }),
        anyCertain && t.ruleDeviateCertainOutro,
      ].filter(Boolean).join(' '),
    ].join('\n\n');
    return notify.confirm(message, {
      title: t.ruleDeviateTitle,
      confirmLabel: t.ruleDeviateConfirm,
      cancelLabel: t.ruleDeviateBack,
    });
  };

  // True from the click on "finish" until it is over, the "sure?" question included:
  // while that is open the buttons and the Enter key of the form still answer, and a
  // second press would open a second question and finalize twice.
  const finishing = useRef(false);

  const handleFinalizeAndNext = async () => {
    if (!droppedOk || finishing.current) return;
    finishing.current = true;
    try {
      if (!(await confirmOverruledRules())) return;
      setIsProcessing(true);
      try {
        const decisionsArray = Array.from(decisions.values());
        await onFinalizeAndNext(decisionsArray);
      } finally {
        setIsProcessing(false);
      }
    } finally {
      finishing.current = false;
    }
  };

  const handleFinalizeAndStop = async () => {
    if (!droppedOk || finishing.current) return;
    finishing.current = true;
    try {
      if (!(await confirmOverruledRules())) return;
      setIsProcessing(true);
      try {
        const decisionsArray = Array.from(decisions.values());
        await onFinalizeAndStop(decisionsArray);
      } finally {
        setIsProcessing(false);
      }
    } finally {
      finishing.current = false;
    }
  };

  const handleMarkAllExpensesAsUnrecognized = () => {
    const newDecisions = new Map(decisions);
    const expenseTransactionsAll = transactions.filter(trn => trn.transactionType === 'expense');
    
    expenseTransactionsAll.forEach(trn => {
      newDecisions.set(trn.index, {
        index: trn.index,
        action: 'reject',
      });
    });
    
    setDecisions(newDecisions);
    
    // Clear any manual inputs for expenses
    const newManualInputs = new Map(manualInputs);
    expenseTransactionsAll.forEach(trn => {
      newManualInputs.delete(trn.index);
    });
    setManualInputs(newManualInputs);
    // Only expenses have these; a pick left behind would show an answer the row no longer has.
    setManualContractorIds(new Map());
    setManualRemainingCostIds(new Map());
  };

  const allDecided = decisions.size === transactions.length;

  const filterOptions: { key: typeof filter; label: string; count: number; icon?: React.ComponentProps<typeof Icon>['name'] }[] = [
    { key: 'all', label: t.revFilterAll, count: transactions.length },
    { key: 'income', label: t.revFilterIncome, count: totalIncome, icon: 'coins' },
    { key: 'expense', label: t.revFilterExpense, count: totalExpense, icon: 'arrow-right' },
    { key: 'undecided', label: t.revFilterUndecided, count: totalUndecided, icon: 'alert-circle' },
  ];

  const renderCard = (trn: TransactionForReview) => {
    const isExpense = trn.transactionType === 'expense';
    return (
      <TransactionCard
        key={trn.index}
        trn={trn}
        idx={transactionPosition.get(trn.index) ?? -1}
        currentDecision={decisions.get(trn.index)}
        manualInput={manualInputs.get(trn.index)}
        manualAccount={manualAccounts.get(trn.index)}
        manualAccountConfirmed={confirmedAccounts.get(trn.index)}
        onConfirmManualAccount={handleConfirmManualAccount}
        apartmentPrefix={apartmentPrefix}
        manualContractorId={isExpense ? manualContractorIds.get(trn.index) ?? undefined : undefined}
        manualRemainingIncomeId={isExpense ? undefined : manualRemainingIncomeIds.get(trn.index) ?? undefined}
        manualRemainingCostId={isExpense ? manualRemainingCostIds.get(trn.index) ?? undefined : undefined}
        kontrahenci={contractorEntries}
        remainingIncomeEntries={remainingIncomeEntries}
        remainingCostEntries={remainingCostEntries}
        contractorOptions={contractorOptions}
        incomeOptions={incomeOptions}
        costOptions={costOptions}
        handleDecision={handleDecision}
        handleManualInput={handleManualInput}
        handleManualAccountInput={handleManualAccountInput}
        handleManualContractorSelect={handleManualContractorSelect}
        handleManualRemainingIncomeSelect={handleManualRemainingIncomeSelect}
        handleManualRemainingCostSelect={handleManualRemainingCostSelect}
        language={language}
        pdfLines={reviewData.pdfLines}
        adresId={reviewData.adresId}
        addressMappings={addressMappings}
        adresName={reviewData.adresName}
        getOtherReadPayments={getOtherReadPayments}
        onSaveApartmentMapping={handleSaveApartmentMapping}
        onMarkRuleCertain={handleMarkRuleCertain}
        mappingChoice={mappingChoices.get(trn.index)}
        onChooseMappingTarget={handleMappingChoice}
        onSaveAlternativeName={handleSaveAlternativeName}
        expenseContractors={expenseContractors}
        past={past}
        loadPast={loadPast}
        getOtherExpenses={getOtherExpenses}
        onSaveExpenseRule={handleSaveExpenseRule}
        onMarkExpenseRuleCertain={handleMarkExpenseRuleCertain}
        onAskAssistant={asystent ? askAssistant : undefined}
        report={reports.get(trn.index)}
        onReportChange={changeReport}
        onReportProblem={reportProblem}
      />
    );
  };

  return (
    <div className="review-screen" role="dialog" aria-label={t.revTitle}>
      {/* Header — which community and which file is being reviewed. */}
      <header className="review-screen__head">
        <ModalHeader
          icon="check-circle"
          title={reviewData.adresName ? `${t.revTitle}: ${reviewData.adresName}` : t.revTitle}
          subtitle={
            <span className="modal-header__meta">
              <span>{t.revFile}: <strong>{reviewData.fileName}</strong></span>
              <span>{t.revBank}: <strong>{reviewData.bankName}</strong></span>
              <span className="form-section__badge">
                {t.revToReview}: {transactions.length}
              </span>
              {/* The attached statement PDF, opened in the system's PDF viewer —
                  beside the in-screen lookup, for reading it whole. */}
              {reviewData.pdfPath && (
                <button
                  type="button"
                  className="button button-small button-secondary review-screen__pdf"
                  data-tip={reviewData.pdfPath}
                  onClick={async () => {
                    const ok = await window.electronAPI.openFile(reviewData.pdfPath!);
                    if (!ok) notify.error(t.fileNotFound);
                  }}
                >
                  <Icon name="file-text" size={13} /> {t.revOpenPdf}
                </button>
              )}
            </span>
          }
        />
        <button type="button" className="modal-close" onClick={onCancel} data-tip={t.close} aria-label={t.close}>
          <Icon name="x" size={18} />
        </button>
      </header>

      {/* Search + filters, together — both narrow the same list. */}
      <div className="review-screen__toolbar">
        <div className="input-icon review-screen__search">
          <Icon name="search" size={16} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm((e.target as HTMLInputElement).value)}
            placeholder={t.searchReviewPlaceholder}
            aria-label={t.searchReviewPlaceholder}
          />
          {searchTerm && (
            <span className="review-screen__search-meta">
              {filteredTransactions.length} / {transactions.length}
              <button
                type="button"
                className="button button-ghost button-icon"
                onClick={() => setSearchTerm('')}
                data-tip={t.revSearchClear}
                aria-label={t.revSearchClear}
              >
                <Icon name="x" size={14} />
              </button>
            </span>
          )}
        </div>
        <div className="zad-seg" role="group" aria-label={t.revFilterLabel}>
          {filterOptions.map((o) => (
            <button
              key={o.key}
              type="button"
              className={`zad-seg__btn${filter === o.key ? ' is-active' : ''}${o.count === 0 ? ' is-empty' : ''}`}
              aria-pressed={filter === o.key}
              onClick={() => setFilter(o.key)}
            >
              {o.icon && <Icon name={o.icon} size={12} />}
              {o.label}
              <span className="zad-seg__count">{o.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Transactions list */}
      <div className="review-screen__body">
        <div className="page-form review-screen__list">
          {droppedLines.length > 0 && (
            <div className="callout callout--danger" role="alert">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">
                <span className="callout__title">
                  {t.revDroppedTitle.replace('{n}', String(droppedLines.length))}
                </span>{' '}
                {t.revDroppedBody}
                <ul className="callout__list">
                  {droppedLines.map((d, i) => (
                    <li key={i}>
                      {d.line ? `${t.revDroppedLine} ${d.line}: ` : ''}
                      <span className="cell-mono">{d.excerpt}</span> — {t[DROPPED_REASON_KEYS[d.reason]]}
                    </li>
                  ))}
                </ul>
                <label className="cell-check">
                  <span className={`ks-check ks-check--sm${droppedAcknowledged ? ' is-on' : ''}`}>
                    <input
                      type="checkbox"
                      className="ks-check__input"
                      checked={droppedAcknowledged}
                      onChange={(e) => setDroppedAcknowledged(e.target.checked)}
                    />
                    <span className="ks-check__box" aria-hidden="true">
                      <Icon name="check" size={10} strokeWidth={3} />
                    </span>
                  </span>
                  <span>{t.revDroppedAck}</span>
                </label>
              </div>
            </div>
          )}

          {autoRuleRows.length > 0 && (
            <FormSection
              collapsible
              defaultCollapsed
              icon="shield"
              title={`${t.ruleAutoTitle} (${autoRuleRows.length})`}
              description={t.ruleAutoDesc}
              collapsedSummary={fill(t.ruleAutoSummary, { count: autoRuleRows.length })}
            >
              <div className="review-auto-rows">
                {autoRuleRows.map((row) => {
                  const ref = row.extracted.matchedRule;
                  const rule = ref ? addressMappings.find((m) => m.id === ref.ruleId) : undefined;
                  const expenseRef = row.extracted.matchedExpenseRule;
                  const hit = expenseRef ? expenseRuleIndex.get(expenseRuleKey(expenseRef)) : undefined;
                  let booked: React.ReactNode = row.extracted.apartmentNumber ?? row.matchedContractor?.contractorName;
                  if (rule) booked = `„${rulePhraseFor(rule, row)}” → ${ruleTargetText(rule, t)}`;
                  else if (hit) booked = `${expenseRuleLabel(hit.rule)} → ${expenseRuleTargetText(hit.contractor)}`;
                  return (
                    <div key={row.index} className="review-auto-row">
                      <div className="review-auto-row__main">
                        <div className="review-auto-row__payer">
                          {row.original.counterparty || row.original.description.slice(0, 80)}
                        </div>
                        <div className="review-auto-row__rule">
                          {booked}
                        </div>
                      </div>
                      <span className="review-auto-row__amount">{row.original.amount} PLN</span>
                      <button
                        type="button"
                        className="button button-small button-secondary"
                        onClick={() => handleReturnAutoRow(row)}
                        data-tip={t.ruleAutoBackTip}
                      >
                        <Icon name="undo" size={13} /> {t.ruleAutoBack}
                      </button>
                    </div>
                  );
                })}
              </div>
            </FormSection>
          )}

          {(filter === 'all' || filter === 'income' || filter === 'undecided') && incomeTransactions.length > 0 && (
            <FormSection
              icon="coins"
              title={t.revIncomeTitle}
              description={t.revIncomeDesc}
              aside={
                incomeRuleHits.length > 0 ? (
                  <div className="form-section__actions">
                    <button
                      type="button"
                      onClick={() => void handleAcceptAllFromRules('income')}
                      className="button button-small button-secondary"
                      data-tip={t.ruleAcceptAllTip}
                    >
                      <Icon name="check" size={13} /> {t.ruleAcceptAll} ({incomeRuleHits.length})
                    </button>
                  </div>
                ) : undefined
              }
            >
              {incomeTransactions.slice(0, cardLimit).map(renderCard)}
            </FormSection>
          )}

          {(filter === 'all' || filter === 'expense' || filter === 'undecided') && expenseTransactions.length > 0 && (
            <FormSection
              icon="arrow-right"
              title={t.revExpenseTitle}
              description={t.revExpenseDesc}
              aside={
                <div className="form-section__actions">
                  {expenseRuleHits.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleAcceptAllFromRules('expense')}
                      className="button button-small button-secondary"
                      data-tip={t.expRuleAcceptAllTip}
                    >
                      <Icon name="check" size={13} /> {t.ruleAcceptAll} ({expenseRuleHits.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleMarkAllExpensesAsUnrecognized}
                    className="button button-small button-ghost icon-danger"
                    disabled={isRerunningExpenseAI}
                  >
                    <Icon name="x" size={13} /> {t.markAllExpensesAsUnrecognized}
                  </button>
                  <button
                    type="button"
                    onClick={handleRerunExpenseAI}
                    className="button button-small button-secondary"
                    disabled={isRerunningExpenseAI || expenseRerunIndices.length === 0}
                    data-tip={expenseRerunIndices.length === 0 ? t.rerunExpenseAINothingToDo : t.rerunExpenseAITooltip}
                  >
                    <Icon name="bot" size={13} />{' '}
                    {isRerunningExpenseAI ? t.rerunExpenseAIRunning : `${t.rerunExpenseAI} (${expenseRerunIndices.length})`}
                  </button>
                </div>
              }
            >
              {/* Same loader as the file list on the converter view, so a long
                  re-match reads as "the app is working", not as a frozen screen. */}
              {isRerunningExpenseAI && (
                <div className="processing-row review-screen__rerun">
                  <div className="processing-loader">
                    <Spinner />
                    <div className="loader-content processing-loader__body">
                      <span className="loader-text">
                        {t.rerunExpenseAILoaderTitle}: <strong>{expenseRerunCount}</strong>
                      </span>
                      <span className="loader-subtext">{rerunProgress?.label ?? t.rerunExpenseAIStarting}</span>
                      <div className="conversion-progress-bar">
                        <div
                          className="conversion-progress-bar-fill"
                          style={{ width: `${rerunProgress?.percent ?? 0}%` }}
                        />
                        <span className="conversion-progress-bar-text">{rerunProgress?.percent ?? 0}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {expenseTransactions.slice(0, Math.max(0, cardLimit - incomeTransactions.length)).map(renderCard)}
            </FormSection>
          )}
        </div>
      </div>

      {/* Footer — where the decisions stand, then what to do with the file. */}
      <ModalFooter
        className="review-screen__foot"
        note={
          <span className="review-screen__progress">
            <span className={`action-note${allDecided ? ' action-note--success' : ' action-note--warning'}`}>
              <Icon name={allDecided ? 'check-circle' : 'loader'} size={14} />
              {allDecided ? t.revAllDecided : t.revDecisions}: {decisions.size}/{transactions.length}
            </span>
            {hasMoreFiles && (
              <span className="action-note">
                <Icon name="folder" size={14} /> {t.filesRemaining}: {remainingCount}
              </span>
            )}
          </span>
        }
        onCancel={hasMoreFiles ? onSkip : undefined}
        cancelLabel={t.skipFile}
        secondaryAction={
          hasMoreFiles ? (
            <button
              type="button"
              className="button button-secondary"
              onClick={handleFinalizeAndStop}
              disabled={!allDecided || !droppedOk || isProcessing}
            >
              {isProcessing ? t.revProcessing : t.finalizeAndStop}
            </button>
          ) : undefined
        }
        onSubmit={handleFinalizeAndNext}
        submitLabel={isProcessing ? t.revProcessing : hasMoreFiles ? t.finalizeAndNext : t.finalizeFile}
        submitIcon={hasMoreFiles ? 'arrow-right' : 'check'}
        submitDisabled={!allDecided || !droppedOk}
        submitTitle={droppedOk ? `${t.revDecisions}: ${decisions.size}/${transactions.length}` : t.revDroppedAckRequired}
        busy={isProcessing}
      />
    </div>
  );
};
