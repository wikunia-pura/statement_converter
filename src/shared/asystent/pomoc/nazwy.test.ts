import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { translations } from '../../../renderer/translations';
import { APP_ERRORS } from '../../app-errors';
import { POMOC } from './index';

/**
 * Every „name” quoted in the knowledge base must exist in the app. A renamed or
 * removed button leaves the help text pointing at something the person cannot find —
 * the most annoying wrong answer there is, and one no other test sees. When this
 * fails after a UI change, correct the section; only when the quoted words are not a
 * label at all (sample data, a phrase from a mail) add them to PRZYKLADY.
 */

/** Quoted words that are examples, inflected mentions or sample data — not labels. */
const PRZYKLADY = new Set<string>([
  'Nieobecność',
  'Urlop — Anna',
  'Założenie lokaty Overnight',
  'Winda',
  'Założenie lokaty nr 5',
  'Alerty',
  'co ten komunikat znaczy i co mam zrobić',
  'Księgowania · miesiąc',
  'Pulpit — dashboard',
  'Najpierw błędy…',
  'Eksploatacja_2',
  'Raporty_MT940_RRRRMMDD_RRRRMMDD.zip',
  'Niepełnego miesiąca',
  'Skonwertowany 3× · daty',
  'W DOM na Eksploatacja (131-1)',
  'Lipowa_1_Eksploatacja_2026-08.xml',
  'Folderze wyjściowym',
  'Konwersja krok po kroku',
  'Eksploatacja (131-1)',
  'Lipowa_1_Eksploatacja_20260924_143025.txt',
  'Prowizje bankowe',
  'nie wiadomo, za który lokal',
  'nazwa (symbol)',
  'Cena m³ podgrzania:',
  '+ wiersz / − kolumna…',
  'Zebranie wspólnoty — ul. Lipowa 1',
  'Zmieniony termin spotkania — Poprzednio: …',
  'nota obciążeniowa z listopada',
  "Wysłane z iPhone'a",
  'Dziękuję',
  'Automatyczna odpowiedź',
  'Out of office',
  'Undeliverable',
  'dla zespołu',
  'Materiały na zebranie - {wspólnota} - {data}.pdf',
  'Ustawień planu',
  'Uchwała nr {{Numer uchwały}} w sprawie …',
  'Folderu deklaracji podatkowych',
  'Poprzedni / Następny miesiąc',
  'za styczeń i luty',
  'Auto: sierpień 2026, wrzesień 2026 (z tytułu)',
  'czynsz za maj',
  '… (podpisany).pdf/.xml',
  'niepełnym miesiącem',
  'tę listę',
  'ten pozew',
  'Twoich rozmowach',
  'Z pomocy — bez AI',
  'nie wiadomo, który kontrahent',
  'nic do księgowania',
]);

const normalizuj = (s: string): string => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').toLowerCase();

const teksty = (v: unknown): string[] => {
  if (typeof v === 'string') return [v];
  if (typeof v === 'function') return [String(v)];
  if (v && typeof v === 'object') return Object.values(v).flatMap(teksty);
  return [];
};

/** String literals of the modules that name things outside translations.ts (tray, built-in fields, bank names…). */
const literaly = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'pomoc' ? [] : literaly(p);
    if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name) || e.name === 'release-notes.ts') return [];
    const kod = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    return [...kod.matchAll(/'((?:[^'\\\n]|\\.)*)'|"([^"\n]*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  });

const SRC = path.resolve(__dirname, '../../..');
const ZNANE = normalizuj(
  [
    ...teksty(translations.pl),
    ...Object.values(APP_ERRORS).map((e) => e.pl),
    ...literaly(path.join(SRC, 'shared')),
    ...literaly(path.join(SRC, 'main')),
  ].join('\n')
);

/** The fixed parts of a label: placeholders, numbers and the N/X/Y stand-ins drop out. */
const czesci = (nazwa: string): string[] =>
  nazwa
    .split(/…|<[^>]*>|\{[^}]*\}|\bN\b|\bX\b|\bY\b|\d+/)
    .map((c) => normalizuj(c).trim().replace(/^[+−]\s*|[.,:?!]$/g, ''))
    .filter((c) => c.length > 1);

describe('names quoted in the knowledge base', () => {
  const cytaty = POMOC.filter((m) => !m.katalog).flatMap((m) =>
    m.sekcje.flatMap((s) => [...s.tresc.matchAll(/„([^”]+)”/g)].map((q) => ({ gdzie: `${m.id}#${s.id}`, nazwa: q[1] })))
  );

  it('exist in the app', () => {
    const brak = cytaty
      .filter(({ nazwa }) => !PRZYKLADY.has(nazwa) && !czesci(nazwa).every((c) => ZNANE.includes(c)))
      .map(({ gdzie, nazwa }) => `${gdzie}: „${nazwa}”`);
    expect([...new Set(brak)]).toEqual([]);
  });

  it('keeps no example that is no longer quoted', () => {
    const uzyte = new Set(cytaty.map((c) => c.nazwa));
    expect([...PRZYKLADY].filter((p) => !uzyte.has(p))).toEqual([]);
  });
});
