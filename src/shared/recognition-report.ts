/**
 * A problem with how a transaction was recognised, reported from the review
 * screen. The person types a comment; everything else the task needs to
 * reproduce the case is collected by the app and written here. The task itself
 * is Polish — it is read by whoever maintains the matching.
 */
import { mappingPhrases, mappingTargets, phraseOccursIn } from './apartment-mapping';
import type {
  ApartmentMapping,
  ApartmentMappingTarget,
  Kontrahent,
  ReviewDecision,
  ReviewHoldReason,
  TransactionForReview,
} from './types';

/**
 * Who the report is assigned to: the person on the team list with this name.
 * A name rather than a mailbox, so no address sits in the repository.
 */
export const RECOGNITION_REPORT_ASSIGNEE = 'wikunia';

/** Longest comment taken with a report. */
export const RECOGNITION_REPORT_COMMENT_MAX = 4000;

/** What the review screen sends. */
export interface RecognitionReportRequest {
  tempConversionId: string;
  /** The row's number on its card (1-based). */
  position: number;
  comment: string;
  /** The row as the card shows it — a re-match or a new rule may have changed it. */
  transaction: TransactionForReview;
  /** The row as the conversion returned it, before anything done on the screen. */
  recognised: TransactionForReview;
  decision: ReviewDecision | null;
  /** Typed or picked on the card, possibly without a decision yet. */
  manualInput: string | null;
  manualAccount: string | null;
  mappingChoice: ApartmentMappingTarget | null;
  /** File name of the attached statement PDF and this row's fragment of it. */
  pdfName: string | null;
  pdfFragment: string | null;
}

export interface RecognitionReportResult {
  zadanieId: number;
  /** False when nobody on the team list carries the assignee's name. */
  assigned: boolean;
}

/** What only the main process knows about the conversion. */
export interface RecognitionReportContext {
  appVersion: string;
  platform: string;
  fileName: string;
  bankName: string;
  converterId: string;
  inputPath: string;
  adresId: number | null;
  communityName: string | null;
  apartmentPrefix: string | null;
  /** Contractor the conversion matched, and the one the person picked instead. */
  matchedContractor: Kontrahent | null;
  chosenContractor: Kontrahent | null;
  /** The community's apartment rules whose phrase occurs in the row. */
  matchingRules: ApartmentMapping[];
  /** One line per file: attached, or why not. */
  attachmentNotes: string[];
}

const HOLD_REASONS: Record<ReviewHoldReason, string> = {
  'reversal': 'storno',
  'batch-booking': 'księgowanie zbiorcze',
  'invalid-account': 'niepoprawne konto wpisu „Pozostałe przychody”',
  'ai-answer-missing': 'AI nie zwróciło odpowiedzi',
  'glued-name': 'sklejona nazwa',
  'short-name': 'za krótka nazwa',
  'foreign-address': 'numer z domowego adresu płatnika',
  'other-apartment': 'inny lokal w tytule przelewu',
  'split-number': 'rozcięty numer lokalu',
  'virtual-account-debit': 'obciążenie rachunku wirtualnego',
  'truncated-field': 'pole ucięte przez bank',
  'ai-guess': 'kontrahent wskazany przez AI',
  'title-account': 'konto innego kontrahenta w tytule',
};

const DECISIONS: Record<ReviewDecision['action'], string> = {
  accept: 'zaakceptował(a) rozpoznanie',
  reject: 'oznaczył(a) jako nierozpoznane',
  clarify: 'do wyjaśnienia (235-1)',
  manual: 'ustawił(a) ręcznie',
};

/** The community's rules whose phrase occurs in the row. */
export function rulesMatchingRow(
  transaction: TransactionForReview,
  mappings: readonly ApartmentMapping[],
): ApartmentMapping[] {
  return mappings.filter((mapping) => phraseOccursIn(transaction, mappingPhrases(mapping)));
}

export function recognitionReportTitle(
  request: RecognitionReportRequest,
  context: Pick<RecognitionReportContext, 'communityName' | 'bankName'>,
): string {
  const { date, amount } = request.transaction.original;
  return `Rozpoznanie: ${context.communityName || context.bankName} — ${amount} PLN, ${date}`;
}

const contractorLine = (k: Kontrahent) =>
  [
    k.nazwa,
    `konto ${k.kontoKontrahenta}`,
    k.nip ? `NIP ${k.nip}` : null,
    `typ: ${k.typy.join(', ')}`,
    k.alternativeNames?.length ? `nazwy alternatywne: ${k.alternativeNames.join('; ')}` : null,
  ]
    .filter(Boolean)
    .join(', ');

/** What a new rule or an AI re-match on the screen turned the row into. */
function changedLines(request: RecognitionReportRequest): string[] {
  const { recognised: before, transaction: now } = request;
  return facts([
    ['Lokal', now.extracted.apartmentNumber === before.extracted.apartmentNumber
      ? null
      : now.extracted.apartmentNumber ?? 'nierozpoznany'],
    ['Z reguły lokalu', now.extracted.matchedByManualMapping && !before.extracted.matchedByManualMapping
      ? 'tak (reguła zapisana w tym przeglądzie)'
      : null],
    ['Kontrahent', now.matchedContractor?.contractorName === before.matchedContractor?.contractorName
      ? null
      : now.matchedContractor?.contractorName ?? 'niedopasowany'],
  ]);
}

/** `label: value` lines, the empty ones left out. */
const facts = (rows: Array<[string, string | number | null | undefined]>) =>
  rows
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => `${label}: ${value}`);

function recognisedLines(request: RecognitionReportRequest, context: RecognitionReportContext): string[] {
  const trn = request.recognised;
  const e = trn.extracted;
  const held = e.holdReason ? HOLD_REASONS[e.holdReason] : null;
  const common: Array<[string, string | null | undefined]> = [
    ['Wstrzymana', held],
    ['Ucięte pole', e.truncatedField],
    ['Uzasadnienie', e.reasoning],
  ];
  if (trn.transactionType === 'expense') {
    const match = trn.matchedContractor;
    return facts([
      ['Kontrahent', context.matchedContractor
        ? contractorLine(context.matchedContractor)
        : match?.contractorName ?? 'niedopasowany'],
      ['Pewność', match ? `${match.confidence}%` : null],
      ...common,
    ]);
  }
  return facts([
    ['Lokal', e.apartmentNumber ?? 'nierozpoznany'],
    ['Adres', e.fullAddress],
    ['Ulica', e.streetName],
    ['Budynek', e.buildingNumber],
    ['Najemca', e.tenantName],
    ['Pewność', `${e.confidence}%`],
    ['Z reguły lokalu', e.matchedByManualMapping ? 'tak' : null],
    ['Odczytane przed regułą', e.recognizedApartment],
    ['Konto z reguły', e.accountOverride],
    ['Lokal z literą bez konta', e.needsAccount ? 'tak' : null],
    ...common,
  ]);
}

function userLines(request: RecognitionReportRequest, context: RecognitionReportContext): string[] {
  const { decision, mappingChoice, manualInput } = request;
  // A click sets the decision's number too, so only what stands in the input
  // is called typed.
  const picked = mappingChoice
    ? `${mappingChoice.apartmentNumber}${mappingChoice.kontoLokalu ? ` (konto ${mappingChoice.kontoLokalu})` : ''}`
    : manualInput ? null : decision?.manualApartmentNumber;
  return facts([
    ['Decyzja', decision ? DECISIONS[decision.action] : 'jeszcze brak'],
    ['Lokal wpisany ręcznie', manualInput],
    ['Lokal wybrany na karcie', picked],
    ['Konto lokalu', request.manualAccount || decision?.manualApartmentAccount],
    [
      decision?.manualRemainingIncomeId ? 'Pozostałe przychody'
        : decision?.manualRemainingCostId ? 'Pozostałe koszty'
          : 'Kontrahent wybrany z listy',
      context.chosenContractor ? contractorLine(context.chosenContractor) : null,
    ],
  ]);
}

const ruleLine = (rule: ApartmentMapping) => {
  const targets = mappingTargets(rule)
    .map((t) => `lokal ${t.apartmentNumber}${t.kontoLokalu ? ` (konto ${t.kontoLokalu})` : ''}`)
    .join(', ');
  const reading = rule.recognizedApartment ? ` (gdy odczytano ${rule.recognizedApartment})` : '';
  return `- „${mappingPhrases(rule).join('”, „')}” → ${targets}${reading}`;
};

/** The task's description: the comment first, as the board shows its start. */
export function recognitionReportBody(
  request: RecognitionReportRequest,
  context: RecognitionReportContext,
): string {
  const trn = request.transaction;
  const sections: Array<[string, string[]]> = [
    [
      `TRANSAKCJA (#${request.position} w przeglądzie)`,
      facts([
        ['Typ', trn.transactionType === 'income' ? 'wpłata' : 'wydatek'],
        ['Data', trn.original.date],
        ['Kwota', `${trn.original.amount} PLN`],
        ['Kontrahent z banku', trn.original.counterparty || '—'],
        ['Opis', trn.original.description || '—'],
      ]),
    ],
    ['CO ROZPOZNAŁA APLIKACJA', recognisedLines(request, context)],
    ['ZMIENIONE NA EKRANIE PRZEGLĄDU', changedLines(request)],
    ['CO WYBRAŁ(A) UŻYTKOWNIK', userLines(request, context)],
    ['REGUŁY LOKALI PASUJĄCE DO TEKSTU', context.matchingRules.map(ruleLine)],
    [
      'PDF WYCIĄGU',
      request.pdfName
        ? [request.pdfName, request.pdfFragment ?? '(nie znaleziono tej pozycji w PDF)']
        : [],
    ],
    [
      'KONWERSJA',
      facts([
        ['Wspólnota', context.communityName
          ? `${context.communityName} (id ${context.adresId})`
          : 'nierozpoznana'],
        ['Bank', `${context.bankName} (${context.converterId})`],
        ['Plik', context.fileName],
        ['Ścieżka', context.inputPath],
        ['Prefiks konta lokalu', context.apartmentPrefix],
        ['Aplikacja', `${context.appVersion}, ${context.platform}`],
      ]),
    ],
    ['ZAŁĄCZNIKI', context.attachmentNotes],
  ];
  return [
    request.comment.trim(),
    ...sections
      .filter(([, lines]) => lines.length > 0)
      .map(([title, lines]) => `${title}\n${lines.join('\n')}`),
  ].join('\n\n');
}
