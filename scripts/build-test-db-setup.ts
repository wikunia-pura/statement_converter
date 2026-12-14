/**
 * Writes supabase/test-project-setup.sql — the whole schema for a new, empty
 * Supabase project (the test database). See scripts/test-db-setup.ts.
 *
 *   npm run db:test-setup
 */
import * as fs from 'fs';
import * as path from 'path';
import { buildTestProjectSetup, OUTPUT_FILE, SETUP_FILES, SUPABASE_DIR } from './test-db-setup';

const target = path.join(SUPABASE_DIR, OUTPUT_FILE);
const sql = buildTestProjectSetup();
const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
fs.writeFileSync(target, sql, 'utf8');
console.log(
  `${before === sql ? 'Unchanged' : 'Written'}: supabase/${OUTPUT_FILE} — ${SETUP_FILES.length} migrations, ${sql.split('\n').length} lines`,
);
