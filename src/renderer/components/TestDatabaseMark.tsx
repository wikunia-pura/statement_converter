import React from 'react';
import { translations, Language } from '../translations';

/**
 * The marks of a run on the test database (main's supabaseTarget.ts) — never
 * rendered on production. The frame goes round the whole window on every screen,
 * the login one included, so a test run cannot pass for the real app; the chip
 * names it and explains it on hover.
 */

/** A frame round the window. Purely visual: clicks go through it. */
export const TestDatabaseFrame: React.FC = () => <div className="test-db-frame" aria-hidden="true" />;

/** The text the chip explains itself with: what a test run is, and which project. */
export function testDatabaseTip(language: Language, projectRef: string): string {
  const t = translations[language];
  return `${t.testDatabaseTip} ${t.testDatabaseProject}: ${projectRef}.`;
}

interface TestDatabaseChipProps {
  language: Language;
  projectRef: string;
}

export const TestDatabaseChip: React.FC<TestDatabaseChipProps> = ({ language, projectRef }) => (
  <span className="test-db-chip" data-tip={testDatabaseTip(language, projectRef)}>
    {translations[language].testDatabaseBadge}
  </span>
);
