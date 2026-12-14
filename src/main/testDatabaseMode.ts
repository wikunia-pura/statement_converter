/**
 * A test run (SUPABASE_URL names a project other than production, see
 * supabaseTarget.ts) keeps everything it stores on this machine apart from the
 * real app: the Supabase session, the settings, the notification inbox, the
 * caches, the local backups and the log go to a `-test` data folder and log file.
 *
 * Imported FIRST in main.ts, for its side effect alone: several modules open
 * their electron-store file the moment they are loaded, and the single-instance
 * lock is taken in main.ts's own body — both must already see the test folder.
 * Since the lock lives in the data folder, a test run can be open next to the
 * real app.
 */
import { app } from 'electron';
import log from 'electron-log';
import fs from 'fs';
import { SUPABASE_TARGET } from './supabaseTarget';

if (SUPABASE_TARGET.test) {
  const dataFolder = `${app.getPath('userData')}-test`;
  // setPath throws for a folder that does not exist — as on the first test run.
  fs.mkdirSync(dataFolder, { recursive: true });
  app.setPath('userData', dataFolder);
  log.transports.file.fileName = 'main-test.log';
}
