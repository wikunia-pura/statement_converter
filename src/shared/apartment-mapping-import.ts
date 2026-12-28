/**
 * Checks on the apartment rules (`MAP:` lines) of an address-book TXT file.
 *
 * The rule form refuses a lettered apartment without its account and asks twice
 * about an account of an unusual width, and refuses a payer whose transfers belong to
 * many people (rule-payers.ts); the import used to take the same rules
 * without a word, and dropped a line it could not read just as silently.
 *
 * Importing an address's rules REPLACES the stored ones, so a bad line cannot simply
 * be skipped: the rule it stands for would disappear from the database. One bad line
 * therefore holds back all rules of that address — the stored ones stay as they
 * are — and the user gets the line numbers to correct in the file.
 *
 * An unusual account width may be right (some charts really are wider), so it does
 * not hold anything back; it is only reported.
 */

import { ApartmentMapping } from './types';
import { formatApartmentMappingLine, mappingPhrases, mappingTargets, parseApartmentMappingLine, readMappingLine } from './apartment-mapping';
import { isAccountSymbol, isLetteredApartment } from './apartment-account';
import { refusedPayer } from './rule-phrase';
import { accountWidthDoubt, knownAccountWidths } from './rule-quality';

export interface MappingImportLine {
  /** 1-based, as an editor shows it. */
  lineNumber: number;
  text: string;
}

/** Why the rules of an address cannot be imported. */
export type MappingImportProblem =
  | { kind: 'unreadable'; lineNumber: number; text: string }
  | { kind: 'invalid-account'; lineNumber: number; apartment: string; account: string }
  | { kind: 'lettered-without-account'; lineNumber: number; apartment: string }
  | { kind: 'refused-payer'; lineNumber: number; name: string };

/** An account that was imported, but looks one character too wide or too narrow. */
export interface MappingImportDoubt {
  lineNumber: number;
  apartment: string;
  account: string;
  width: number;
  expected: number[];
}

export interface MappingImportCheck {
  /** The rules to store, or null when a problem holds them back. */
  mappings: ApartmentMapping[] | null;
  problems: MappingImportProblem[];
  doubts: MappingImportDoubt[];
}

/** True for a line that is meant to be a rule, also when it is written too badly to be read as one. */
export function isMappingLine(line: string): boolean {
  return /^\s*MAP\s*:/i.test(line);
}

/**
 * Check the `MAP:` lines the file has for one address against the rules stored for
 * it. A line identical to a stored rule is never questioned: exporting the book and
 * importing it back must not complain about what is already there.
 */
export function checkImportedMappings(
  lines: ReadonlyArray<MappingImportLine>,
  stored: ReadonlyArray<ApartmentMapping>,
): MappingImportCheck {
  const storedLines = new Set(stored.map((rule) => formatApartmentMappingLine(rule).trim()));
  const widths = knownAccountWidths(stored);
  const mappings: ApartmentMapping[] = [];
  const problems: MappingImportProblem[] = [];
  const doubts: MappingImportDoubt[] = [];

  for (const { lineNumber, text } of lines) {
    const content = readMappingLine(text);
    const mapping = parseApartmentMappingLine(text);
    if (!content || !mapping) {
      problems.push({ kind: 'unreadable', lineNumber, text: text.trim() });
      continue;
    }
    mappings.push(mapping);
    if (storedLines.has(text.trim())) continue;

    const refused = mappingPhrases(mapping).map(refusedPayer).find(Boolean);
    if (refused) problems.push({ kind: 'refused-payer', lineNumber, name: refused.name });

    for (const target of content.targets) {
      const account = (target.kontoLokalu ?? '').trim();
      if (account && !isAccountSymbol(account)) {
        problems.push({ kind: 'invalid-account', lineNumber, apartment: target.apartmentNumber, account });
      }
    }
    for (const { apartmentNumber, kontoLokalu } of mappingTargets(mapping)) {
      if (!kontoLokalu) {
        // An account that was given but is not a symbol has been reported above.
        const given = content.targets.some((t) => t.apartmentNumber === apartmentNumber && t.kontoLokalu);
        if (isLetteredApartment(apartmentNumber) && !given) {
          problems.push({ kind: 'lettered-without-account', lineNumber, apartment: apartmentNumber });
        }
        continue;
      }
      const doubt = accountWidthDoubt(kontoLokalu, widths);
      if (doubt) doubts.push({ lineNumber, apartment: apartmentNumber, account: kontoLokalu, ...doubt });
    }
  }

  return { mappings: problems.length > 0 ? null : mappings, problems, doubts: problems.length > 0 ? [] : doubts };
}

/** The user-facing description of a problem, for the import's error list. */
export function describeMappingImportProblem(problem: MappingImportProblem): string {
  switch (problem.kind) {
    case 'unreadable':
      return `wiersz ${problem.lineNumber}: nie da się odczytać reguły „${problem.text}”`;
    case 'invalid-account':
      return `wiersz ${problem.lineNumber}: „${problem.account}” przy lokalu ${problem.apartment} nie jest kontem (np. 204-000017)`;
    case 'lettered-without-account':
      return `wiersz ${problem.lineNumber}: lokal ${problem.apartment} ma literę, więc reguła musi podać konto lokalu`;
    case 'refused-payer':
      return `wiersz ${problem.lineNumber}: ${problem.name} płaci lub przekazuje wpłaty za wiele osób, więc nie może mieć reguły (usuń ten wiersz albo tę frazę)`;
  }
}

/** The user-facing description of a doubtful account. */
export function describeMappingImportDoubt(doubt: MappingImportDoubt): string {
  return `wiersz ${doubt.lineNumber}: konto ${doubt.account} (lokal ${doubt.apartment}) ma ${doubt.width} znaków po prefiksie, a konta lokali tej wspólnoty mają ${doubt.expected.join(' albo ')}`;
}
