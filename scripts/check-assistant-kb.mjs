#!/usr/bin/env node
/**
 * Commit gate: a new user-visible feature must reach Pan Funky's knowledge base
 * in the same commit (src/shared/asystent/pomoc/**) — the standing rule, made
 * mechanical because a note in memory did not stop 05bdffa (2026-12-19), whose
 * title said "Pan Funky knows it" while the knowledge base had no word about it.
 *
 * Runs from the commit-msg hook (scripts/install-hooks.sh): `node
 * scripts/check-assistant-kb.mjs <commit-message-file>`. It fails when
 *  1. the staged change adds user-visible text (a NEW key in translations.ts) or
 *     a new screen file (any .tsx under src/renderer/), and nothing under
 *     src/shared/asystent/pomoc/ is staged — unless the message carries
 *     `Assistant-KB: n/a — <reason>`;
 *  2. the knowledge base gains a section and scripts/assistant-eval.ts is not
 *     staged — a section nobody asks about is a section nobody checked. Excused by
 *     `Assistant-Eval: n/a — <reason>`;
 *  3. the message claims the assistant knows/covers the change but no
 *     knowledge-base file is staged (an `n/a` line does not excuse a false claim).
 * How to write a section: the header of src/shared/asystent/pomoc/index.ts.
 * Merge commits are skipped. Text-only edits of existing keys, CSS and pure
 * logic are not detected — the gate is a net, not a substitute for the rule.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const KB_DIR = 'src/shared/asystent/pomoc/';
const TRANSLATIONS = 'src/renderer/translations.ts';
const EVAL = 'scripts/assistant-eval.ts';
const SCREEN_DIR = 'src/renderer/';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

const messageFile = process.argv[2];
if (!messageFile) {
  console.error('usage: check-assistant-kb.mjs <commit-message-file>');
  process.exit(2);
}

const message = readFileSync(messageFile, 'utf8')
  .split('\n')
  .filter((line) => !line.startsWith('#'))
  .join('\n');

if (/^Merge\b/.test(message.trim())) process.exit(0);

const nameStatus = git('diff', '--cached', '--name-status', '--no-renames')
  .split('\n')
  .filter(Boolean)
  .map((line) => {
    const [status, ...rest] = line.split('\t');
    return { status, file: rest.join('\t') };
  });

const kbStaged = nameStatus.some((f) => f.file.startsWith(KB_DIR));

/** Keys a diff adds that it does not also remove — a renamed value keeps its key. */
function newTranslationKeys() {
  if (!nameStatus.some((f) => f.file === TRANSLATIONS)) return [];
  const diff = git('diff', '--cached', '-U0', '--', TRANSLATIONS).split('\n');
  const key = (line) => /^[+-]\s+([A-Za-z_]\w*)\s*:/.exec(line)?.[1];
  const removed = new Set(diff.filter((l) => l.startsWith('-') && !l.startsWith('---')).map(key).filter(Boolean));
  const added = diff.filter((l) => l.startsWith('+') && !l.startsWith('+++')).map(key).filter(Boolean);
  return [...new Set(added.filter((k) => !removed.has(k)))];
}

/** Ids of the sections in one knowledge-base file: the `id:` whose object goes on to a `pytania:` line. */
function sectionIds(spec) {
  let text;
  try {
    text = execFileSync('git', ['show', spec], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return []; // Not there on that side: a file added or deleted.
  }
  return [...text.matchAll(/\bid:\s*'([^']+)',\s*\n\s*tytul:[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*pytania:/g)].map((m) => m[1]);
}

/** Sections the knowledge base gains. By id, so removing one never hides a new one; a renamed or moved one counts as new. */
function newSections() {
  return nameStatus
    .filter((f) => f.file.startsWith(`${KB_DIR}moduly/`))
    .flatMap(({ file }) => {
      const before = sectionIds(`HEAD:${file}`);
      return sectionIds(`:${file}`).filter((id) => !before.includes(id));
    });
}

const newKeys = newTranslationKeys();
const newScreens = nameStatus
  .filter((f) => f.status === 'A' && /(?<!\.test)\.tsx$/.test(f.file) && f.file.startsWith(SCREEN_DIR))
  .map((f) => f.file);

const optOut = /^Assistant-KB:\s*n\/a\b.{3,}/im.test(message);
const evalOptOut = /^Assistant-Eval:\s*n\/a\b.{3,}/im.test(message);
const claims = /(pan funky|assistant)[^\n]*\b(knows?|covers?|covered)\b/i.test(message);

const problems = [];

if (claims && !kbStaged) {
  problems.push(
    'The message says the assistant knows/covers this, but no file under ' +
      `${KB_DIR} is staged. Write the section (or drop the claim).`,
  );
}

if ((newKeys.length > 0 || newScreens.length > 0) && !kbStaged && !optOut) {
  const what = [
    newKeys.length ? `${newKeys.length} new translation key(s), e.g. ${newKeys.slice(0, 3).join(', ')}` : '',
    newScreens.length ? `new screen file(s): ${newScreens.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('; ');
  problems.push(
    `User-visible change (${what}) but nothing under ${KB_DIR} is staged.\n` +
      '  Add/adjust the section in the matching module — with `pytania` the way a person would ask, without the\n' +
      `  app's own words — and a question in ${EVAL}, or, when\n` +
      '  the assistant genuinely needs nothing, add a line to the message: "Assistant-KB: n/a — <reason>".',
  );
}

const sections = newSections();
if (sections.length > 0 && !evalOptOut && !nameStatus.some((f) => f.file === EVAL)) {
  problems.push(
    `The knowledge base gains ${sections.length} section(s) (${sections.slice(0, 5).join(', ')}) but ${EVAL} is not staged.\n` +
      '  Add a question for each in plain office words (made-up data), or, when an existing question already\n' +
      '  covers it, add a line to the message: "Assistant-Eval: n/a — <reason>".',
  );
}

if (problems.length > 0) {
  console.error('\n✖ Pan Funky knowledge-base gate (scripts/check-assistant-kb.mjs)\n');
  for (const p of problems) console.error(`  • ${p}\n`);
  process.exit(1);
}
