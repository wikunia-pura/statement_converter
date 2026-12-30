// First, before anything opens a store or takes the single-instance lock: a run
// on the test database moves to its own data folder (testDatabaseMode.ts).
import './testDatabaseMode';
import { app, BrowserWindow, dialog, shell, nativeImage, net } from 'electron';
// Electron's ipcMain, which also keeps each handler for Claude's tools to call.
import { kanaly as ipcMain } from './mcp/kanaly';
import { uruchomMcp } from './mcp';
import { showOpenDialog } from './dialogs';
import { closePreview, showPreview as showPreviewOver } from './previewWindow';
import { autoUpdater } from 'electron-updater';
import log from 'electron-log';
import path from 'path';
import fs from 'fs';
import { pathToFileURL } from 'url';
import { spawn } from 'child_process';
import { ConversionCancelledError, isConversionCancelled } from '../shared/conversion-cancel';
import DatabaseService from './database';
import { registerPocztaIpc, uruchomSkaner, utworzSkaner } from './pocztaIpc';
import ConverterRegistry, { setDatabaseInstance, setEarlierExpensesReader } from './converterRegistry';
import {
  IPC_CHANNELS,
  KontrahentTyp,
  KONTRAHENT_TYPY,
  DEFAULT_ACCOUNT_CONFIG,
  AccountConfig,
  countBackup,
  MailingPoleTyp,
  MailingSzablon,
  MailingSmtpConfig,
  SpotkanieInput,
  SpotkanieTerminStatus,
  SpotkanieMaterialyStatus,
  SpotkanieMaterialyKrok,
  MailingAdresaci,
  MailingExportRequest,
  ZebranieInput,
  ZebranieDokumentKlucz,
  ZebranieWersjaInput,
  PlanGospodarczy,
  PlanExpected,
  SprawozdanieWstepTekst,
  SprawozdanieLaczenie,
  SprawozdanieGrupowanie,
  SprawozdanieCel,
  ZebranieSprawozdanie,
  AdresUdzialy,
  ZebraniaUstawienia,
  ZebranieDokumentRequest,
  ZebranieDokumentFormat,
  Sprawozdanie,
  SprawozdanieExportRequest,
  PlanWlasnyExportRequest,
  PodatekNieruchomosci,
  PodatekNieruchomosciDane,
  PodatkiImportResult,
  PodatkiPdfWszystkieResult,
  PodatkiStawkiDane,
  PodatkiPodpisWieleResult,
  PodpisWybor,
  PodpisSlad,
  PodatekCit,
  PodatekCitDane,
  PodatkiCitPlikiResult,
  PodatkiCitUpoResult,
  PodatkiWysylkaWynik,
  PodatkiCitUstawienia,
  CitAiPozycja,
  CitAiPrzyklad,
  PodpisPdfAnaliza,
  PodpisPdfWynik,
  PodpisHistoriaPlik,
  ZebraniePakietRequest,
  KalendarzPdfRequest,
  ZadanieInput,
  ZadaniePatch,
  ZadanieStatus,
  ZadanieZalacznik,
  ZadanieKomentarzInput,
  CzatGrupaInput,
  CzatZakres,
  CzatPlik,
  SupabaseTargetInfo,
} from '../shared/types';
import { runAutoBackup, getBackupStatus, getBackupsDir, validateBackup } from './backupService';
import { conversionCache } from './conversionCache';
import * as authService from './authService';
import { Notifier } from './notifier';
import { uruchomObecnosc } from './czatObecnosc';
import { Lampka } from './lampka';
import { pilnujNakladki, pokazLampke } from './lampkaIkona';
import { deleteFromInbox, listInbox, markInboxRead } from './notificationInbox';
import { NOTIFICATION_DEFS } from '../shared/notifications';
import { createTray, announceBackgroundOnce } from './tray';
import {
  checkAttachmentFile,
  uploadAttachment,
  downloadAttachment,
  readThumbnail,
  storeThumbnail,
  AttachmentRefusal,
} from './zadaniaStorage';
import {
  checkDokumentFile,
  localDokumentCopy,
  downloadDokument,
  removeDokumenty,
  uploadDokument,
} from './adresDokumenty';
import type { AdresDokument, AdresDokumentOdmowa } from '../shared/adres-dokumenty';
import { KONTROLE_BUCKET } from '../shared/ksiegowania-kontrole';
import { sciagawkaCopy } from './sciagawka';
import { randomUUID } from 'crypto';
import {
  consumeSessionExpiryNotice,
  onSessionLost,
  SESSION_EXPIRED_MESSAGE,
} from './supabaseClient';
import { SUPABASE_TARGET } from './supabaseTarget';
import { formatApartmentMappingLine, inheritRuleTrust } from '../shared/apartment-mapping';
import {
  checkImportedMappings,
  describeMappingImportDoubt,
  describeMappingImportProblem,
  isMappingLine,
  type MappingImportLine,
} from '../shared/apartment-mapping-import';
import { extractPdfText } from '../shared/pdf-utils';
import { sanitizeForFilename } from '../shared/outputPaths';
import { extractAccountNumbersFromFile } from '../shared/account-extractor-node';
import {
  resolveScanConflicts,
  scanStatementsFolder,
  sha1,
  statementFactsOf,
  statementFactsToStore,
  statementPeriodOf,
} from './statementScanner';
import { noStatementFacts, type StatementFacts } from '../shared/statement-facts';
import { kluczSciezki, kluczSkanu } from '../shared/archiwum';
import { isSafeScanRelPath } from '../shared/statement-scan';
import type { KsiegowaniePlik } from '../shared/types';
import type { ScanStore } from './statementScanner';
import type { ConversionHistory, ScanDecision } from '../shared/types';
import { extractZaliczkiFromPdf } from './zaliczki/extractor';
import { AI_MODELS } from '../shared/ai-models';
import { cacheStats, clearCache } from './zaliczki/extractionCache';
import { buildWorkbookFromEdited, EditedFile } from './zaliczki/excelWriter';
import { extractNotaFromPdf } from './notySwiadczenia/extractor';
import { buildNotaWorkbook } from './notySwiadczenia/excelWriter';
import {
  analyzeFile as scalanieAnalyzeFile,
  mergeFiles as scalanieMergeFiles,
  MergeFileInput as ScalanieMergeFileInput,
} from './scalanieWplat/merger';
import {
  analyzeFile as homebankingAnalyzeFile,
  mergeGroups as homebankingMergeGroups,
  MergeFileInput as HomebankingMergeFileInput,
} from './homebanking/merger';
import { parseOdczytyFile, OdczytReading, OdczytySkipped } from './odczyty/parser';
import { writeOdczytyFiles, OdczytyOutputFile } from './odczyty/writer';
import {
  sendMailing,
  MailingSendRequest,
  getMailingFilesInfo,
  cleanupMailingFiles,
  exportMailing,
  previewOdbiorcy,
} from './mailing/service';
import { verifySmtp } from './mailing/sender';
import { uniquePath } from './mailing/service';
import { checkLocalPathString, checkOpenablePath, isInsideDir, safeFileName } from './pathGuards';
import { parseSprawozdaniaPdf } from './zebrania/sprawozdanieParser';
import { nazwaPliku, planPdf, planXlsx, sprawozdaniePdf, sprawozdanieXlsx } from './zebrania/dokumenty';
import { kalendarzPdf, kalendarzPdfName } from './kalendarz/pdf';
import { KALENDARZ_PDF_MAX_MIESIECY, kalendarzOkresProblem, toDayKey } from '../shared/calendar';
import { nazwaNieruchomosci, normalizePlan } from '../shared/plan-gospodarczy';
import { formatData, normalizeWstepTekst, sprawozdanieWersji, zastosujLaczenia } from '../shared/sprawozdanie';
import { planWZebraniach, planyZZebran } from '../shared/plany';
import { eksportujPakiet } from './zebrania/pakiet';
import { wersjaLabel } from '../shared/zebrania';
import { imageMimeType } from '../shared/zadania';
import { AppError, hasAppErrorCode, localizeErrorMessage, parseAppError } from '../shared/app-errors';
import { OWN_TRANSFER_TYP, ownTransferImportConflict } from '../shared/own-transfer';
import { ADMIN_PASSWORD_KEY, checkAdminPassword, isAdminUnlockedFor, isServerUnreachable, markAdminUnlocked } from './adminPassword';
import { isTransientUpdateError, type UpdateErrorEvent } from '../shared/update-errors';
import { errorTextIn } from './errorText';
import { dn1Pdf } from './podatki/dn1Pdf';
import { cit8Pdf } from './podatki/cit8Pdf';
import { cit8Xml } from './podatki/citXml';
import { klasyfikujCitAi } from './podatki/citAi';
import { proponujLaczeniaAi } from './zebrania/laczeniaAi';
import { napiszWstepAi } from './zebrania/wstepAi';
import { proponujZaliczkeAi } from './zebrania/zaliczkaAi';
import { BladKarty, stanKarty, zamknijKarte, zKartaDoPodpisu } from './podpis/karta';
import { downloadLatestInstaller } from './installerDownload';
import { podpiszPdf } from './podpis/pades';
import { podpiszXml } from './podpis/xades';
import {
  EDeklaracjeSrodowisko,
  EDeklaracjeWysylka,
  czekaNaUpo,
  swiezaWysylka,
  normalizeSrodowisko,
} from '../shared/e-deklaracje';
import { blokadaDoPotwierdzenia, blokadyWysylkiProd, odstepUpoMs, opisBlokady } from '../shared/e-deklaracje';
import { BramkaNiePrzyjela, FetchLike, pobierzUpo, wyslijDokument } from './podatki/eDeklaracjeBramka';
import { analizujPlik, podpiszPliki } from './podpis/podpiszPliki';
import { parsePodatkiXlsx } from './podatki/importXlsx';
import { registerPitHandlers } from './podatki/pitHandlers';
import { registerZusHandlers } from './podatki/zusHandlers';
import { registerPozwyHandlers } from './pozwy/handlers';
import { payerHistory } from './payerHistory';
import { earlierExpenses } from './earlierExpenses';
import { proposeRulePhrase } from './rulePhraseAi';
import type { RulePhraseAnswer } from '../shared/rule-phrase';
import { proposeRuleOwner } from './ruleOwnerAi';
import type { RuleOwnerAnswer } from '../shared/rule-owner';
import { registerPrzegladyHandlers } from './przeglady/handlers';
import { registerRecognitionReportHandlers } from './recognitionReport';
import { removeZalaczniki as removePrzegladyZalaczniki } from './przeglady/storage';
import { registerAsystentHandlers, zrodlaZBazy } from './asystent/handlers';
import { archiwum } from './archiwum';
import { opisProblemu, problemyDN1, zDataPodpisu } from '../shared/podatki';
import { opisProblemuCit, przegladPozycjiCit, problemyCIT8Xml } from '../shared/podatki-cit';

// Log environment variable for testing
log.debug('[MAIN] TEST_AI_BILLING_ERROR =', process.env.TEST_AI_BILLING_ERROR);
log.debug('[MAIN] TEST_AI_GENERIC_ERROR =', process.env.TEST_AI_GENERIC_ERROR);

// A second development copy beside the running one (a worktree) points FF_DEV_PORT at its
// own renderer server; with its own --user-data-dir it also gets its own single-instance lock.
const DEV_SERVER_PORT = Number(process.env.FF_DEV_PORT) || 3000;
const DEV_SERVER_URL = `http://localhost:${DEV_SERVER_PORT}`;

let mainWindow: BrowserWindow | null = null;
let notifier: Notifier | null = null;
/** The red light on the app's icon. */
let lampka: Lampka | null = null;

// How often the app re-checks for a new version while the user works. A single
// check at startup was not enough: this app runs for days at a time, and a
// user who never restarts never learned that a fix had shipped.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Set once a download is under way (or finished). Suspends the hourly check so
 * it can't interrupt an install that is already happening; cleared on an
 * updater error so a failed download doesn't silence the reminder for good.
 */
let updateDownloadStarted = false;

/**
 * The newer version the last check found, which the window must install before
 * anyone works on (UpdateNotification blocks the whole app while it is set).
 * Null when the check said this is the newest version, and also after any
 * updater error: an update that cannot be checked or downloaded right now is
 * the one case where work goes on — the next check that finds it blocks again.
 * Kept here, not only sent, because the window mounts its gate late (after the
 * splash, again after a login) and would miss an event sent before that.
 */
let pendingUpdate: { version: string; releaseDate?: string } | null = null;
let zatrzymajMcp: () => void = () => undefined;
let database: DatabaseService;
let converterRegistry: ConverterRegistry;

/**
 * Check if error is a billing/quota error that should stop processing
 */
function isBillingError(error: any): boolean {
  if (!error) return false;
  
  const errorMessage = error.message || '';
  
  // Check for our custom billing error message
  if (errorMessage.includes('💸') || errorMessage.includes('Brak kasiory')) {
    return true;
  }
  
  // Check for quota/billing keywords
  if (errorMessage.toLowerCase().includes('quota') || 
      errorMessage.toLowerCase().includes('billing') ||
      errorMessage.toLowerCase().includes('payment required')) {
    return true;
  }
  
  // 429 alone is a rate limit, not an empty account: that one says "quota" (above).
  if (error.status === 402) return true;
  
  return false;
}

/**
 * Authentication failures (bad/revoked/malformed API key) are a configuration
 * problem, not a hiccup — they deserve their own message so nobody has to read
 * the log to learn that AI is off because the key is wrong.
 */
function isAuthError(error: any): boolean {
  if (!error) return false;
  if (error.status === 401 || error.status === 403) return true;
  const message = (error.message || '').toLowerCase();
  return (
    message.includes('authentication_error') ||
    message.includes('invalid x-api-key') ||
    message.includes('api key is invalid') ||
    message.includes('(401)') ||
    message.includes('(403)')
  );
}

const AI_FALLBACK_MESSAGE = 'Nie udało się użyć AI. Przeprowadzono standardową konwersję.';
const AI_AUTH_FALLBACK_MESSAGE =
  'Klucz API do AI jest nieprawidłowy lub wygasł — AI niedostępne. ' +
  'Przeprowadzono standardową konwersję.';

/** What to tell the user when the AI failed on expenses only: the conversion went on without it. */
function expenseAiWarning(error: unknown): string {
  const reason = isBillingError(error)
    ? 'Skończyły się środki na AI'
    : isAuthError(error)
      ? 'Klucz API do AI jest nieprawidłowy lub wygasł'
      : 'AI nie odpowiedziało';
  return `${reason} — przy części wydatków brakuje propozycji kontrahenta. Wybierz go ręcznie albo później kliknij „Dopasuj ponownie”.`;
}

/**
 * Extract error message from any error type (Error instance, object with message, etc.)
 */
function getErrorMessage(error: any): string {
  if (!error) return 'Unknown error';
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error.message) return error.message;
  return 'Unknown error';
}

/**
 * Generate timestamp string in format YYYYMMDD_HHMMSS
 */
function generateTimestamp(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  return `${year}${month}${day}_${hours}${minutes}${seconds}`;
}

/**
 * Generate output filename with address, account type and timestamp.
 * Format: {address}_{accountType}_{timestamp}.txt
 * Example: Aleja_Lotnikow_20_Eksploatacja_20260227_143025.txt
 */
async function generateOutputFileName(
  adresId: number | null | undefined,
  db: DatabaseService,
  accountTypeName?: string | null,
): Promise<string> {
  const timestamp = generateTimestamp();

  let addressPart = 'wyciag';
  if (adresId !== null && adresId !== undefined) {
    const adres = await db.getAdresById(adresId);
    if (adres) {
      addressPart = sanitizeForFilename(adres.nazwa);
    }
  } else {
    const allAddresses = await db.getAllAdresy();
    if (allAddresses.length > 0) {
      addressPart = sanitizeForFilename(allAddresses[0].nazwa);
    }
  }

  const accountTypePart = accountTypeName ? `_${sanitizeForFilename(accountTypeName)}` : '';

  return `${addressPart}${accountTypePart}_${timestamp}.txt`;
}

/**
 * Resolve the accounting symbols and display name for a conversion from the
 * chosen KontoTyp id. Falls back to the configured default type, then to the
 * historical 131-1 / 204 behavior when no types exist.
 */
async function resolveAccountConfig(
  accountTypeId: number | null | undefined,
  db: DatabaseService,
): Promise<{ config: AccountConfig; name: string | null }> {
  try {
    const types = await db.getKontoTypy();
    const chosen =
      (accountTypeId != null ? types.find(t => t.id === accountTypeId) : undefined) ||
      types.find(t => t.isDefault) ||
      types[0];
    if (chosen) {
      return {
        config: {
          bankAccountSymbol: chosen.bankAccountSymbol || DEFAULT_ACCOUNT_CONFIG.bankAccountSymbol,
          apartmentPrefix: chosen.apartmentPrefix || DEFAULT_ACCOUNT_CONFIG.apartmentPrefix,
        },
        name: chosen.name || null,
      };
    }
  } catch (e) {
    log.warn(`[CONVERT] resolveAccountConfig failed, using default: ${e}`);
  }
  return { config: DEFAULT_ACCOUNT_CONFIG, name: null };
}

// Exit-time backup. Closing the window (or quitting) is intercepted exactly
// once: today's auto backup is refreshed with everything changed during the
// session, an in-app toast is shown while the window is still visible, and
// only then does the close/quit proceed. `backupOnExitDone` guards re-entry
// and lets the auto-updater's quit skip the whole dance.
let backupOnExitDone = false;

/**
 * True once the app is really being quit (tray menu, Cmd+Q, the updater, a
 * system shutdown) — as opposed to the window's X, which only hides the window.
 * The window's `close` handler lets the close through only when this is set.
 */
let isQuitting = false;

/**
 * Closing the window hides it and leaves the app running — in the installed
 * build only. In development the old behaviour stays: a dev server that could
 * not be closed with its window would be a nuisance, not a feature.
 */
const RUN_IN_BACKGROUND = app.isPackaged;

/** How often the app asks whether a scheduled backup is due (the interval itself lives in backupService). */
const BACKUP_CHECK_INTERVAL_MS = 10 * 60 * 1000;

/** Launched by the system at login: start without taking over the screen. */
let startHidden = false;

/** Bring the window forward — and make one if it is gone. */
function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function runExitBackup(resume: () => void) {
  if (backupOnExitDone || !database) {
    backupOnExitDone = true;
    resume();
    return;
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    backupOnExitDone = true;
    resume();
  };
  // Never block closing for long — if Supabase is slow/offline, give up.
  const failsafe = setTimeout(finish, 15000);

  runAutoBackup(database, { force: true })
    .then(info => {
      if (info && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('backup:auto-created', { ...info, trigger: 'quit' });
        // Keep the window up long enough for the toast to be seen.
        return new Promise<void>(resolve => setTimeout(resolve, 2500));
      }
    })
    .finally(() => {
      clearTimeout(failsafe);
      finish();
    });
}

/** The bundled renderer page; __dirname is dist/main/main, so two levels up. */
const RENDERER_INDEX = path.join(__dirname, '..', '..', 'renderer', 'index.html');

/**
 * Whether a URL is the app itself: the Vite dev server in development, the
 * bundled index.html when packaged. The app never navigates on its own — it is
 * one page — so anything else (a link in a mail body, a file dropped outside a
 * drop zone) would be a foreign page running with the preload's `electronAPI`.
 */
function isAppUrl(url: string): boolean {
  try {
    if (!app.isPackaged) return new URL(url).origin === new URL(DEV_SERVER_URL).origin;
    return url.split('#')[0].split('?')[0] === pathToFileURL(RENDERER_INDEX).href;
  } catch {
    return false;
  }
}

/** Keep a window on its own content: no navigating elsewhere, no new windows. */
function lockNavigation(contents: Electron.WebContents, allow: (url: string) => boolean) {
  contents.on('will-navigate', (event, url) => {
    if (allow(url)) return;
    event.preventDefault();
    log.warn('[SECURITY] navigation blocked:', url.slice(0, 200));
  });
  contents.setWindowOpenHandler(({ url }) => {
    log.warn('[SECURITY] new window blocked:', url.slice(0, 200));
    return { action: 'deny' };
  });
}

function createWindow() {
  // A fresh window starts a fresh session — its close deserves its own backup.
  backupOnExitDone = false;

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    // Opened by the system at login: load everything, show nothing.
    show: !startHidden,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  pilnujNakladki(mainWindow, () => (database.getSettings().language === 'en' ? 'en' : 'pl'));

  // A start at login hides only the first window; any later one is wanted.
  startHidden = false;

  // A test run says so in the title too: in the Dock, the window switcher and
  // next to the real app's window.
  if (SUPABASE_TARGET.test) {
    mainWindow.on('page-title-updated', (event, title) => {
      event.preventDefault();
      mainWindow?.setTitle(`[TEST] ${title}`);
    });
  }

  lockNavigation(mainWindow.webContents, isAppUrl);
  // Session-wide (the default session), so setting it again for a re-created
  // window just replaces it. The renderer asks for one thing: writing the
  // clipboard ("copy error" buttons). Camera, microphone, notifications,
  // geolocation, fullscreen, opening external protocols — all refused.
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission === 'clipboard-sanitized-write');
  });

  mainWindow.on('close', (event) => {
    // The X hides the window and leaves the app running — the task notifications
    // live in this process. Only a real quit (see `isQuitting`) closes it.
    if (RUN_IN_BACKGROUND && !isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
      announceBackgroundOnce(database.getSettings().language === 'en' ? 'en' : 'pl');
      return;
    }
    // Intercept the X button too — on the app-quit path before-quit fires only
    // after the window is gone, too late for an in-app notification.
    if (backupOnExitDone) return;
    event.preventDefault();
    runExitBackup(() => mainWindow?.close());
  });

  // Load from dev server in development, from local files in production
  if (app.isPackaged) {
    // Production: load from local files
    // __dirname is dist/main/main, so we need to go up two levels
    mainWindow.loadFile(RENDERER_INDEX);
  } else {
    // Development: load from Vite dev server
    mainWindow.loadURL(DEV_SERVER_URL);
    mainWindow.webContents.openDevTools();
  }

  // Windows asks every window to close when the machine shuts down or the user
  // logs off. A window that refuses (as the X does) would hold the shutdown up,
  // so this is a quit, not a hide.
  mainWindow.on('session-end', () => {
    isQuitting = true;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // The renderer died under the window (a crash, out of memory, killed by the
  // system): without this the window stays blank until the app is restarted.
  // Logged, then reloaded — once per minute at most, so a page that crashes
  // as it loads does not spin in a reload loop.
  let crashReloadAt = 0;
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log.error(`[RENDERER] process gone: ${details.reason} (exit code ${details.exitCode})`);
    if (details.reason === 'clean-exit' || isQuitting) return;
    const win = mainWindow;
    if (!win || win.isDestroyed()) return;
    if (Date.now() - crashReloadAt < 60_000) {
      log.error('[RENDERER] crashed again within a minute of the last reload — not reloading');
      return;
    }
    crashReloadAt = Date.now();
    win.webContents.reload();
  });
}

/* --------------------- Paths the renderer hands back --------------------- */
// The renderer can be steered by stored HTML (see renderer/sanitize.ts), so a
// path it sends back is checked against where it could legitimately come from.

/** Folders set in Settings on this machine — each chosen in a dialog here. */
const FOLDER_SETTINGS = ['outputFolder', 'statementsFolder', 'swrkFolder', 'impexFolder', 'podatkiFolder'];

function configuredFolders(): string[] {
  return FOLDER_SETTINGS.map((key) => (database.getSetting(key) || '').trim()).filter(Boolean);
}

/** Folders the user picked in a main-process dialog this session. */
const pickedFolders = new Set<string>();

/** Note a folder a dialog returned, and hand it back. */
function rememberPickedFolder(dir: string): string {
  pickedFolders.add(path.resolve(dir));
  return dir;
}

/**
 * A folder the main process may write into on the renderer's word: one picked
 * in a dialog this session, or the current value of one of `settingKeys`.
 */
function isAllowedOutputDir(dir: unknown, ...settingKeys: string[]): dir is string {
  if (typeof dir !== 'string' || !dir.trim()) return false;
  const resolved = path.resolve(dir.trim());
  if (pickedFolders.has(resolved)) return true;
  return settingKeys.some((key) => {
    const configured = (database.getSetting(key) || '').trim();
    return configured !== '' && path.resolve(configured) === resolved;
  });
}

/** A folder setting from the renderer: cleared, unchanged, or picked in a dialog this session. */
function setFolderSetting(key: string, folderPath: unknown): boolean {
  if (folderPath !== '' && !isAllowedOutputDir(folderPath, key)) {
    log.warn(`[SETTINGS] ${key}: refused a folder that was not picked in the dialog`);
    return false;
  }
  database.setSetting(key, folderPath as string);
  return true;
}

/** Files picked in the mailing attachment dialog this session. */
const pickedAttachments = new Set<string>();

/**
 * A file a mailing may attach: picked in the attachment dialog this session, or
 * written by the app itself — under the output folder (the mailing archive and
 * the conversions) or the tax folder. Anything else the renderer names would be
 * read and mailed out of the office.
 */
function isAllowedAttachment(filePath: unknown): boolean {
  if (typeof filePath !== 'string' || !filePath) return false;
  if (pickedAttachments.has(path.resolve(filePath))) return true;
  if (!checkLocalPathString(filePath, { networkRoots: configuredFolders() })) return false;
  try {
    const real = fs.realpathSync(filePath);
    return ['outputFolder', 'podatkiFolder'].some((key) => {
      const dir = (database.getSetting(key) || '').trim();
      return dir !== '' && fs.existsSync(dir) && isInsideDir(real, fs.realpathSync(dir));
    });
  } catch {
    return false;
  }
}

function setupIpcHandlers() {
  // Database - Banks
  ipcMain.handle(IPC_CHANNELS.GET_BANKS, async () => {
    return await database.getAllBanks();
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_BANK,
    async (_, name: string, converterId: string, accountPrefixes?: string[]) => {
      return await database.addBank(name, converterId, accountPrefixes);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_BANK,
    async (_, id: number, name: string, converterId: string, accountPrefixes?: string[]) => {
      await database.updateBank(id, name, converterId, accountPrefixes);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_BANK, async (_, id: number) => {
    await database.deleteBank(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_ALL_BANKS, async () => {
    await database.deleteAllBanks();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_BANKS_TO_FILE, async () => {
    try {
      const result = await dialog.showSaveDialog(mainWindow!, {
        title: 'Export Banki',
        defaultPath: 'banki.json',
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });

      if (result.canceled || !result.filePath) {
        return { success: false };
      }

      const banks = await database.getAllBanks();
      fs.writeFileSync(result.filePath, JSON.stringify(banks, null, 2), 'utf-8');
      return { success: true, count: banks.length, filePath: result.filePath };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_BANKS_FROM_FILE, async () => {
    try {
      const result = await showOpenDialog(mainWindow!, {
        title: 'Import Banki',
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile'],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false };
      }

      const content = fs.readFileSync(result.filePaths[0], 'utf-8');
      const parsed = JSON.parse(content);
      if (!Array.isArray(parsed)) {
        return { success: false, error: new AppError('fileFormatInvalid').message };
      }

      const banks = parsed.map((b: any, idx: number) => ({
        id: typeof b.id === 'number' ? b.id : idx + 1,
        name: String(b.name || ''),
        converterId: String(b.converterId || ''),
        accountPrefixes: Array.isArray(b.accountPrefixes) ? b.accountPrefixes : [],
        createdAt: b.createdAt || new Date().toISOString(),
      }));

      const { added, updated } = await database.importBanks(banks);
      return { success: true, count: banks.length, added, updated };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { success: false, error: errorMessage };
    }
  });

  // Database - Kontrahenci
  ipcMain.handle(IPC_CHANNELS.GET_KONTRAHENCI, async () => {
    return await database.getAllKontrahenci();
  });

  ipcMain.handle(IPC_CHANNELS.ADD_KONTRAHENT, async (_, nazwa: string, kontoKontrahenta: string, nip?: string, alternativeNames?: string[], typy?: string[]) => {
    return await database.addKontrahent(nazwa, kontoKontrahenta, nip, alternativeNames, typy as any);
  });

  ipcMain.handle(IPC_CHANNELS.UPDATE_KONTRAHENT, async (_, id: number, nazwa: string, kontoKontrahenta: string, nip?: string, alternativeNames?: string[], typy?: string[], nieaktywny?: boolean) => {
    await database.updateKontrahent(id, nazwa, kontoKontrahenta, nip, alternativeNames, typy as any, nieaktywny);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_KONTRAHENT_NIEAKTYWNY, async (_, id: number, nieaktywny: boolean) => {
    await database.setKontrahentNieaktywny(id, nieaktywny === true);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_KONTRAHENT, async (_, id: number) => {
    await database.deleteKontrahent(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_ALL_KONTRAHENCI, async () => {
    await database.deleteAllKontrahenci();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_KONTRAHENCI_FROM_FILE, async () => {
    try {
      const result = await showOpenDialog(mainWindow!, {
        properties: ['openFile'],
        filters: [
          { name: 'Plan kont', extensions: ['txt', 'pdf'] },
          { name: 'Text Files', extensions: ['txt'] },
          { name: 'PDF Files', extensions: ['pdf'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false };
      }

      const filePath = result.filePaths[0];
      const content = filePath.toLowerCase().endsWith('.pdf')
        ? (await extractPdfText(filePath)).text
        : fs.readFileSync(filePath, 'utf-8');

      // Snapshot existing kontrahenci once — avoid an O(n²) round-trip per line on large Plan kont files.
      const bySymbol = new Map<string, any>();
      for (const k of await database.getAllKontrahenci()) {
        bySymbol.set(k.kontoKontrahenta, k);
      }

      let added = 0;
      let updated = 0;

      interface PlanEntry { symbol: string; nazwa: string; nip?: string; altNames: string[]; typy: KontrahentTyp[]; inactive: boolean }

      const save = async (entry: PlanEntry): Promise<void> => {
        let kontrahent = bySymbol.get(entry.symbol);
        const wasNewlyAdded = !kontrahent;
        if (!kontrahent) {
          kontrahent = await database.addKontrahent(entry.nazwa, entry.symbol, undefined, []);
          bySymbol.set(entry.symbol, kontrahent);
          added++;
        }
        // The file only ever switches an entry off — never back on.
        const deactivate = entry.inactive && !kontrahent.nieaktywny;
        // A changed nazwa alone (same symbol, no NIP/ALT/TYP lines) must also be saved.
        const changed = !!entry.nip || entry.altNames.length > 0 || entry.typy.length > 0 || entry.nazwa !== kontrahent.nazwa;
        if (!changed && !deactivate) return;
        await database.updateKontrahent(
          kontrahent.id,
          entry.nazwa,
          kontrahent.kontoKontrahenta,
          entry.nip,
          // Without NIP/ALT/TYP/name lines the entry is only switched off; its names stay.
          changed ? entry.altNames : undefined,
          entry.typy.length > 0 ? entry.typy : undefined,
          deactivate ? true : undefined
        );
        kontrahent.nazwa = entry.nazwa;
        if (entry.nip) kontrahent.nip = entry.nip;
        if (entry.altNames.length > 0) kontrahent.alternativeNames = entry.altNames;
        if (entry.typy.length > 0) kontrahent.typy = entry.typy;
        if (deactivate) kontrahent.nieaktywny = true;
        // Count as updated only if it wasn't just added (to avoid double counting)
        if (!wasNewlyAdded) updated++;
      };

      // Read the whole file before writing anything, so a file that cannot be
      // imported is refused as a whole.
      const lines = content.split('\n');
      const entries: PlanEntry[] = [];
      let current: PlanEntry | null = null;

      for (const line of lines) {
        // Skip header lines and empty lines
        if (line.trim().length === 0 || line.includes('Plan kont') || line.includes('---') || line.includes('Symbol')) {
          continue;
        }
        
        // Skip page separator lines
        if (line.includes('JOLANTA GONTAREK') || line.includes('Strona') || line.includes('©vDom')) {
          continue;
        }
        
        // Check if it's a NIP line (including empty ones)
        const nipMatch = line.match(/^\s*NIP:\s*(.*)$/);
        if (nipMatch && current) {
          const nip = nipMatch[1].trim();
          // Set to value if non-empty, or undefined to clear if empty
          current.nip = nip.length > 0 ? nip : undefined;
          continue;
        }
        
        // Check if it's an alternative names line
        const altMatch = line.match(/^\s*ALT:\s*(.+)$/);
        if (altMatch && current) {
          // Parse alternative names - they can be comma-separated in one line
          const altNamesRaw = altMatch[1].trim();
          if (altNamesRaw.length > 0) {
            // Split by comma and trim each name
            const names = altNamesRaw.split(',').map(n => n.trim()).filter(n => n.length > 0);
            current.altNames.push(...names);
          }
          continue;
        }
        
        if (/^\s*AKTYWNY:\s*NIE\s*$/i.test(line) && current) {
          current.inactive = true;
          continue;
        }

        // Check if it's a TYP line (may list several comma-separated roles)
        const typMatch = line.match(/^\s*TYP:\s*(.+)$/);
        if (typMatch && current) {
          const validTypy = typMatch[1]
            .split(',')
            .map(s => s.trim())
            .filter((v): v is KontrahentTyp =>
              (KONTRAHENT_TYPY as readonly string[]).includes(v));
          if (validTypy.length > 0) {
            current.typy = validTypy;
          }
          continue;
        }
        
        // Parse data line - Symbol and Nazwa are separated by spaces
        // Symbol is in format like "201-00001" and Nazwa follows, then multiple spaces before Z/N column
        // Example: "       201-00001    Miasto Stołeczne Warszawa                 Z   1   S"
        const match = line.match(/^\s*(\d{3}-\d+)\s+(.+?)\s{2,}[ZN]\s+/);
        if (match) {
          current = { symbol: match[1].trim(), nazwa: match[2].trim(), altNames: [], typy: [], inactive: false };
          entries.push(current);
        }
      }

      const holder = ownTransferImportConflict([...bySymbol.values()], entries);
      if (holder) {
        throw new AppError('ownTransferRoleTaken', { nazwa: holder.nazwa, konto: holder.kontoKontrahenta });
      }
      // The entry taking the own-transfer role goes last, once the one giving it up is saved.
      const takesRole = (e: PlanEntry) => e.typy.includes(OWN_TRANSFER_TYP) && !e.inactive;
      for (const entry of entries) if (!takesRole(entry)) await save(entry);
      for (const entry of entries) if (takesRole(entry)) await save(entry);

      log.info(`[IMPORT] FileFunky import completed: added=${added}, updated=${updated}`);
      return { success: true, added, updated };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      log.error('[IMPORT] FileFunky import error:', errorMessage);
      return { success: false, error: errorMessage };
    }
  });

  // Import from DOM - updates existing entries by name, doesn't modify alternative names
  ipcMain.handle(IPC_CHANNELS.IMPORT_KONTRAHENCI_FROM_DOM, async () => {
    try {
      const result = await showOpenDialog(mainWindow!, {
        properties: ['openFile'],
        filters: [
          { name: 'Plan kont', extensions: ['txt', 'pdf'] },
          { name: 'Text Files', extensions: ['txt'] },
          { name: 'PDF Files', extensions: ['pdf'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false };
      }

      const filePath = result.filePaths[0];
      const content = filePath.toLowerCase().endsWith('.pdf')
        ? (await extractPdfText(filePath)).text
        : fs.readFileSync(filePath, 'utf-8');

      // Snapshot existing kontrahenci once — avoid an O(n²) round-trip per line on large Plan kont files.
      // Two indices, either of which identifies "this is the same contractor as before":
      //   - byNameExact: an unchanged name tracks vDOM renumbering the same contractor's symbol
      //     across exports.
      //   - bySymbol: an unchanged symbol recognizes a contractor that was previously disambiguated
      //     with a " (n)" suffix (see below), so re-importing the same file is idempotent instead of
      //     minting a fresh "(n)" every time — the file always carries the plain, un-suffixed name.
      // Only when NEITHER matches is the name a genuine collision: a different contractor that
      // happens to share a label case-insensitively (e.g. "Kredyt Bankowy" vs "Kredyt bankowy").
      // That one must not silently overwrite the other, so it gets a Windows-style " (n)" suffix.
      const byNameExact = new Map<string, any>();
      const bySymbol = new Map<string, any>();
      const usedNamesLower = new Set<string>();
      for (const k of await database.getAllKontrahenci()) {
        byNameExact.set(k.nazwa, k);
        bySymbol.set(k.kontoKontrahenta, k);
        usedNamesLower.add(k.nazwa.toLowerCase());
      }

      // Parse the file
      const lines = content.split('\n');
      let added = 0;
      let updated = 0;
      let lastKontrahent: any = null;
      let lastNazwa: string | null = null;
      let lastSymbol: string | null = null;
      let accumulatedNip: string | undefined = undefined;

      const finalizeLastKontrahent = async () => {
        if (lastNazwa && lastSymbol) {
          const existing = byNameExact.get(lastNazwa) ?? bySymbol.get(lastSymbol);

          if (existing) {
            // Same contractor (matched by name or by symbol) — keep whatever nazwa it already
            // has (may carry a disambiguating suffix); kontoKontrahenta and nip can change.
            await database.updateKontrahent(
              existing.id,
              existing.nazwa,
              lastSymbol,
              accumulatedNip,
              existing.alternativeNames || []
            );
            existing.kontoKontrahenta = lastSymbol;
            updated++;
          } else {
            let nazwaToUse = lastNazwa;
            const lowerKey = lastNazwa.toLowerCase();
            if (usedNamesLower.has(lowerKey)) {
              let n = 1;
              while (usedNamesLower.has(`${lowerKey} (${n})`)) n++;
              nazwaToUse = `${lastNazwa} (${n})`;
            }
            const created = await database.addKontrahent(nazwaToUse, lastSymbol, accumulatedNip, []);
            byNameExact.set(nazwaToUse, created);
            bySymbol.set(lastSymbol, created);
            usedNamesLower.add(nazwaToUse.toLowerCase());
            added++;
          }
        }
        lastNazwa = null;
        lastSymbol = null;
        accumulatedNip = undefined;
      };
      
      for (const line of lines) {
        // Skip header lines and empty lines
        if (line.trim().length === 0 || line.includes('Plan kont') || line.includes('---') || line.includes('Symbol')) {
          continue;
        }
        
        // Skip page separator lines
        if (line.includes('JOLANTA GONTAREK') || line.includes('Strona') || line.includes('©vDom')) {
          continue;
        }
        
        // Check if it's a NIP line (including empty ones)
        const nipMatch = line.match(/^\s*NIP:\s*(.*)$/);
        if (nipMatch && lastNazwa) {
          const nip = nipMatch[1].trim();
          // Set to value if non-empty, or undefined to clear if empty
          accumulatedNip = nip.length > 0 ? nip : undefined;
          continue;
        }
        
        // Skip alternative names lines - we don't import them in DOM mode
        const altMatch = line.match(/^\s*ALT:\s*(.+)$/);
        if (altMatch) {
          continue;
        }
        
        // Skip TYP lines - DOM import doesn't have this data
        const typMatch = line.match(/^\s*TYP:\s*(.+)$/);
        if (typMatch) {
          continue;
        }
        
        // Parse data line - Symbol and Nazwa are separated by spaces
        const match = line.match(/^\s*(\d{3}-\d+)\s+(.+?)\s{2,}[ZN]\s+/);
        if (match) {
          // Finalize previous kontrahent
          await finalizeLastKontrahent();

          lastSymbol = match[1].trim();
          lastNazwa = match[2].trim();
          accumulatedNip = undefined;
        }
      }

      // Finalize last kontrahent in file
      await finalizeLastKontrahent();
      
      return { success: true, added, updated };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_KONTRAHENCI_TO_FILE, async () => {
    try {
      const result = await dialog.showSaveDialog(mainWindow!, {
        title: 'Export Kontrahenci',
        defaultPath: 'kontrahenci.txt',
        filters: [
          { name: 'Text Files', extensions: ['txt'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || !result.filePath) {
        return { success: false };
      }

      const kontrahenci = await database.getAllKontrahenci();
      
      // Create text content in the same format as import expects
      const lines: string[] = [];
      lines.push('Plan kont - Kontrahenci');
      lines.push('-'.repeat(100));
      lines.push('  Symbol       Nazwa                                            RO  TS');
      lines.push('-'.repeat(100));
      
      for (const k of kontrahenci) {
        // Format: "  Symbol       Nazwa (padded to ~45 chars)  Z   1"
        const symbol = k.kontoKontrahenta.padEnd(12);
        const nazwa = k.nazwa.padEnd(45);
        lines.push(`  ${symbol} ${nazwa}  Z   1`);
        
        // Add NIP if present
        if (k.nip) {
          lines.push(`    NIP: ${k.nip}`);
        }
        
        // Add alternative names if present — one per line, so a name containing
        // a comma can't be split into two entries on re-import.
        if (k.alternativeNames && k.alternativeNames.length > 0) {
          for (const altName of k.alternativeNames) {
            lines.push(`    ALT: ${altName}`);
          }
        }

        // Always write typ(s) explicitly, so an import knows the roles even
        // when they were reset to the default single 'Kontrahent'.
        const typy = k.typy && k.typy.length > 0 ? k.typy : ['Kontrahent'];
        lines.push(`    TYP: ${typy.join(', ')}`);
        if (k.nieaktywny) lines.push('    AKTYWNY: NIE');
      }
      
      const txtContent = lines.join('\n');
      
      fs.writeFileSync(result.filePath, txtContent, 'utf-8');
      
      return { success: true, count: kontrahenci.length, filePath: result.filePath };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { success: false, error: errorMessage };
    }
  });

  // Database - Adresy
  ipcMain.handle(IPC_CHANNELS.GET_ADRESY, async (_, fresh?: boolean) => {
    return await database.getAllAdresy(fresh === true);
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_ADRES,
    async (
      _,
      nazwa: string,
      alternativeNames?: string[],
      swrkIdentifiers?: string[],
      bankId?: number | null,
      accountNumbers?: string[],
      apartmentMappings?: import('../shared/types').ApartmentMapping[],
      accountTypes?: Record<string, number>,
      zgnJednostkaId?: number | null,
      bezZgn?: boolean,
    ) => {
      return await database.addAdres(nazwa, alternativeNames, swrkIdentifiers, bankId, accountNumbers, apartmentMappings, accountTypes, zgnJednostkaId, bezZgn);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_ADRES,
    async (
      _,
      id: number,
      nazwa: string,
      alternativeNames?: string[],
      swrkIdentifiers?: string[],
      bankId?: number | null,
      accountNumbers?: string[],
      apartmentMappings?: import('../shared/types').ApartmentMapping[],
      accountTypes?: Record<string, number>,
      zgnJednostkaId?: number | null,
      bezZgn?: boolean,
    ) => {
      await database.updateAdres(id, nazwa, alternativeNames, swrkIdentifiers, bankId, accountNumbers, apartmentMappings, accountTypes, zgnJednostkaId, bezZgn);
      return true;
    },
  );

  // A rule marked certain books its payments without the acceptance screen. Only that
  // one rule changes; the mark records who gave it.
  ipcMain.handle(IPC_CHANNELS.SET_RULE_CERTAIN, async (_, adresId: number, ruleId: string, certain: boolean) => {
    const who = (await authService.getSession().catch(() => null))?.email ?? '';
    return await database.setRuleCertain(adresId, ruleId, certain, who);
  });

  // The two below help fill in a rule and never stand in the way of saving one: what
  // cannot be read or asked comes back as "not available", not as an error.
  ipcMain.handle(IPC_CHANNELS.RULE_PAST_BOOKINGS, async (_, adresNazwa: unknown) => {
    if (typeof adresNazwa !== 'string' || !adresNazwa.trim()) return null;
    try {
      return await payerHistory(adresNazwa, {
        database,
        sprawdzSciezke: (sciezka) => checkLocalPathString(sciezka, { networkRoots: configuredFolders() }),
      });
    } catch (error: unknown) {
      log.warn(`[RULES] Past bookings of ${adresNazwa} not read: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  });

  /** Asks AI about a rule, unless it is switched off or has no key; what fails is "unavailable". */
  const askRuleAi = async <T>(
    ask: (apiKey: string, model: string) => Promise<T>,
  ): Promise<T | { status: 'off' | 'unavailable' }> => {
    const alwaysUseAI = database.getSetting('alwaysUseAI') as unknown;
    if (alwaysUseAI === false || alwaysUseAI === 'false') return { status: 'off' };
    const apiKey = converterRegistry.getAnthropicApiKey();
    if (!apiKey) return { status: 'unavailable' };
    try {
      return await ask(apiKey, database.getAiModel());
    } catch (error: unknown) {
      log.warn(`[RULE-AI] ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'unavailable' };
    }
  };
  /** A text of a question from the window, cut to a length a transfer never reaches. */
  const ruleQuestionField = (question: unknown, name: string): string => {
    const value = (question as Record<string, unknown> | null)?.[name];
    return typeof value === 'string' ? value.slice(0, 1000) : '';
  };
  const ruleQuestionTexts = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((text): text is string => typeof text === 'string').map((text) => text.slice(0, 300)) : [];

  ipcMain.handle(IPC_CHANNELS.RULE_PHRASE_AI, async (_, question: unknown): Promise<RulePhraseAnswer> =>
    askRuleAi((apiKey, model) => proposeRulePhrase(
      {
        community: ruleQuestionField(question, 'community'),
        apartment: ruleQuestionField(question, 'apartment'),
        payer: ruleQuestionField(question, 'payer'),
        title: ruleQuestionField(question, 'title'),
      },
      apiKey,
      model,
    )));

  ipcMain.handle(IPC_CHANNELS.RULE_OWNER_AI, async (_, question: unknown): Promise<RuleOwnerAnswer> => {
    const asked = (question as { rules?: unknown } | null)?.rules;
    const rules = (Array.isArray(asked) ? asked : []).map((rule: unknown) => ({
      id: ruleQuestionField(rule, 'id'),
      phrases: ruleQuestionTexts((rule as { phrases?: unknown } | null)?.phrases),
      apartments: ruleQuestionTexts((rule as { apartments?: unknown } | null)?.apartments),
    }));
    if (!rules.length) return { status: 'none' };
    return askRuleAi((apiKey, model) => proposeRuleOwner(
      {
        community: ruleQuestionField(question, 'community'),
        apartment: ruleQuestionField(question, 'apartment'),
        payer: ruleQuestionField(question, 'payer'),
        title: ruleQuestionField(question, 'title'),
        phrase: ruleQuestionField(question, 'phrase'),
        rules,
      },
      apiKey,
      model,
    ));
  });

  // ---------------------------- Konto typy ----------------------------

  ipcMain.handle(IPC_CHANNELS.GET_KONTO_TYPY, async () => {
    return await database.getKontoTypy();
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_KONTO_TYP,
    async (_, name: string, bankAccountSymbol: string, apartmentPrefix: string, isDefault: boolean) => {
      return await database.addKontoTyp(name, bankAccountSymbol, apartmentPrefix, isDefault);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_KONTO_TYP,
    async (_, id: number, name: string, bankAccountSymbol: string, apartmentPrefix: string, isDefault: boolean) => {
      await database.updateKontoTyp(id, name, bankAccountSymbol, apartmentPrefix, isDefault);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_KONTO_TYP, async (_, id: number) => {
    await database.deleteKontoTyp(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_KONTO_TYPY_TO_FILE, async () => {
    try {
      const result = await dialog.showSaveDialog(mainWindow!, {
        title: 'Export Typy kont',
        defaultPath: 'typy-kont.json',
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });

      if (result.canceled || !result.filePath) {
        return { success: false };
      }

      const kontoTypy = await database.getKontoTypy();
      fs.writeFileSync(result.filePath, JSON.stringify(kontoTypy, null, 2), 'utf-8');
      return { success: true, count: kontoTypy.length, filePath: result.filePath };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_KONTO_TYPY_FROM_FILE, async () => {
    try {
      const result = await showOpenDialog(mainWindow!, {
        title: 'Import Typy kont',
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile'],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false };
      }

      const parsed = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf-8'));
      if (!Array.isArray(parsed)) {
        return { success: false, error: new AppError('fileFormatInvalid').message };
      }

      const rows = parsed
        .filter((r: any) => r && typeof r.name === 'string' && r.name.trim().length > 0)
        .map((r: any) => ({
          id: typeof r.id === 'number' ? r.id : 0,
          name: String(r.name),
          bankAccountSymbol: String(r.bankAccountSymbol || DEFAULT_ACCOUNT_CONFIG.bankAccountSymbol),
          apartmentPrefix: String(r.apartmentPrefix || DEFAULT_ACCOUNT_CONFIG.apartmentPrefix),
          isDefault: Boolean(r.isDefault),
          createdAt: r.createdAt || new Date().toISOString(),
        }));

      const { added, updated } = await database.importKontoTypy(rows);
      return { success: true, added, updated };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  });

  // A community's documents go with it: the rows by the foreign key, the files
  // here, read before the delete (afterwards nothing says which they were).
  ipcMain.handle(IPC_CHANNELS.DELETE_ADRES, async (_, id: number) => {
    const obiekty = await database.adresDokumentyObiekty(id);
    const przeglady = await database.przegladyZalacznikiObiekty({ adresId: id });
    await database.deleteAdres(id);
    void removeDokumenty(obiekty);
    void removePrzegladyZalaczniki(przeglady);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_ALL_ADRESY, async () => {
    const obiekty = await database.adresDokumentyObiekty();
    const przeglady = await database.przegladyZalacznikiObiekty();
    await database.deleteAllAdresy();
    void removeDokumenty(obiekty);
    void removePrzegladyZalaczniki(przeglady);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_ADRESY_FROM_FILE, async () => {
    try {
      const result = await showOpenDialog(mainWindow!, {
        properties: ['openFile'],
        filters: [
          { name: 'Text Files', extensions: ['txt'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false };
      }

      const filePath = result.filePaths[0];
      const content = fs.readFileSync(filePath, 'utf-8');

      // Cache banks once so we can resolve BANK: <name> → bankId without hammering the DB.
      const allBanks = await database.getAllBanks();
      const findBankIdByName = (name: string): number | null => {
        const trimmed = name.trim().toLowerCase();
        // Trim the DB side too — bank names can carry stray whitespace (e.g. "ING "),
        // and the exported file always holds the trimmed form.
        const match = allBanks.find(b => b.name.trim().toLowerCase() === trimmed);
        return match ? match.id : null;
      };
      // Konto typy resolved by name (ids differ between databases).
      const typIdByName = new Map(
        (await database.getKontoTypy()).map(kt => [kt.name.trim().toLowerCase(), kt.id]),
      );
      // City units resolved by name; a unit named in the file but missing here is
      // created on the spot, so importing addresses doesn't silently drop their
      // mailing recipients (the file carries the mailbox alongside the name).
      const zgnIdByName = new Map(
        (await database.getZgnJednostki()).map(j => [j.nazwa.trim().toLowerCase(), j.id]),
      );
      const resolveZgnId = async (nazwa: string, email: string): Promise<number | null> => {
        const key = nazwa.trim().toLowerCase();
        if (!key) return null;
        const known = zgnIdByName.get(key);
        if (known !== undefined) return known;
        if (!email.trim()) return null;
        const created = await database.addZgnJednostka(nazwa, email);
        zgnIdByName.set(key, created.id);
        return created.id;
      };

      // Snapshot existing addresses once (by exact nazwa) — avoid an O(n²) full-table
      // refetch per data line. Each addAdres invalidates the DB cache, so without this
      // snapshot every new address would trigger a fresh fetch on the next line.
      const adresByName = new Map<string, any>();
      for (const a of await database.getAllAdresy()) {
        adresByName.set(a.nazwa, a);
      }

      // Parse the file
      const lines = content.split('\n');
      let count = 0;
      // One adres failing (e.g. account-number conflict) must not abort the rest
      // of the file — errors are collected and reported per adres.
      const errors: string[] = [];
      // Imported, but worth a look (an account of an unusual width).
      const warnings: string[] = [];
      let lastAdres: any = null;
      let accumulatedAltNames: string[] = [];
      let accumulatedSwrk: string[] = [];
      let accumulatedAccounts: string[] = [];
      let accumulatedBankId: number | null = null;
      let accumulatedBankSet = false;
      let accumulatedMappingLines: MappingImportLine[] = [];
      let accumulatedAccountTypes: Record<string, number> = {};
      let accumulatedZgnId: number | null = null;
      let accumulatedBezZgn = false;
      // Only overwrite mappings/types/units when the file actually carries them,
      // so pre-MAP/TYP/ZGN exports don't wipe existing data on import.
      let sawAccountTypes = false;
      let sawZgn = false;

      const finalizeLastAdres = async () => {
        if (
          lastAdres &&
          (accumulatedAltNames.length > 0 ||
            accumulatedSwrk.length > 0 ||
            accumulatedAccounts.length > 0 ||
            accumulatedBankSet ||
            accumulatedMappingLines.length > 0 ||
            sawAccountTypes ||
            sawZgn)
        ) {
          // The file's rules replace the stored ones, so a single bad line holds all
          // of them back — skipping it would delete the rule it stands for.
          const storedMappings = lastAdres.apartmentMappings ?? [];
          const mappingCheck =
            accumulatedMappingLines.length > 0 ? checkImportedMappings(accumulatedMappingLines, storedMappings) : null;
          // The file holds no mark of certainty, but a rule in it identical to one
          // already stored keeps that rule's mark and counts (see inheritRuleTrust).
          const importedMappings = mappingCheck?.mappings ? inheritRuleTrust(mappingCheck.mappings, storedMappings) : undefined;
          if (mappingCheck && mappingCheck.problems.length > 0) {
            errors.push(
              `${lastAdres.nazwa}: reguły lokali nie zostały wczytane (w aplikacji zostają dotychczasowe: ${storedMappings.length}). Popraw w pliku i zaimportuj ponownie — ${mappingCheck.problems.map(describeMappingImportProblem).join('; ')}`,
            );
          }
          try {
            await database.updateAdres(
              lastAdres.id,
              lastAdres.nazwa,
              accumulatedAltNames,
              accumulatedSwrk,
              accumulatedBankSet ? accumulatedBankId : undefined,
              accumulatedAccounts.length > 0 ? accumulatedAccounts : undefined,
              importedMappings,
              sawAccountTypes ? accumulatedAccountTypes : undefined,
              sawZgn ? accumulatedZgnId : undefined,
              sawZgn ? accumulatedBezZgn : undefined,
            );
            lastAdres.alternativeNames = accumulatedAltNames;
            lastAdres.swrkIdentifiers = accumulatedSwrk;
            if (accumulatedAccounts.length > 0) lastAdres.accountNumbers = accumulatedAccounts;
            if (accumulatedBankSet) lastAdres.bankId = accumulatedBankId;
            if (importedMappings) lastAdres.apartmentMappings = importedMappings;
            for (const doubt of mappingCheck?.doubts ?? []) {
              warnings.push(`${lastAdres.nazwa}: ${describeMappingImportDoubt(doubt)}`);
            }
            if (sawAccountTypes) lastAdres.accountTypes = accumulatedAccountTypes;
            if (sawZgn) {
              lastAdres.zgnJednostkaId = accumulatedZgnId;
              lastAdres.bezZgn = accumulatedBezZgn;
            }
          } catch (e) {
            errors.push(`${lastAdres.nazwa}: ${getErrorMessage(e)}`);
          }
        }
      };

      for (const [index, line] of lines.entries()) {
        // Check if it's a MAP: line (user-defined apartment-number rule). The
        // format — one apartment or several, each with an optional account — lives
        // next to its writer in shared/apartment-mapping.ts. Collected before the
        // header check below, which would drop a rule whose phrase holds "---".
        if (lastAdres && isMappingLine(line)) {
          accumulatedMappingLines.push({ lineNumber: index + 1, text: line });
          continue;
        }

        // Skip header lines and empty lines
        if (line.trim().length === 0 || line.includes('Adresy') || line.includes('---')) {
          continue;
        }

        // Check if it's an alternative names line
        const altMatch = line.match(/^\s*ALT:\s*(.+)$/);
        if (altMatch && lastAdres) {
          const altName = altMatch[1].trim();
          if (altName.length > 0) {
            accumulatedAltNames.push(altName);
          }
          continue;
        }

        // Check if it's a SWRK identifier line
        const swrkMatch = line.match(/^\s*SWRK:\s*(.+)$/);
        if (swrkMatch && lastAdres) {
          const id = swrkMatch[1].trim();
          if (id.length > 0) {
            accumulatedSwrk.push(id);
          }
          continue;
        }

        // Check if it's an ACCT: <account-number> [| TYP: <type name>] line
        // (community bank account, optionally with its explicit account type).
        // Normalization happens at the DB layer when finalizeLastAdres calls updateAdres.
        const acctMatch = line.match(/^\s*ACCT:\s*([^|]+?)(?:\s*\|\s*TYP:\s*(.+))?$/);
        if (acctMatch && lastAdres) {
          const acc = acctMatch[1].trim();
          if (acc.length > 0) {
            accumulatedAccounts.push(acc);
            const typName = acctMatch[2]?.trim();
            if (typName) {
              sawAccountTypes = true;
              const typId = typIdByName.get(typName.toLowerCase());
              if (typId !== undefined) {
                accumulatedAccountTypes[acc] = typId;
              } else {
                errors.push(`${lastAdres.nazwa}: nieznany typ konta "${typName}" (konto ${acc})`);
              }
            }
          }
          continue;
        }

        // Check if it's a ZGN: <unit name> | <email> line (Mailing recipient);
        // `ZGN: -` marks a community that has no unit.
        const zgnMatch = line.match(/^\s*ZGN:\s*([^|]+?)(?:\s*\|\s*(.+))?$/);
        if (zgnMatch && lastAdres) {
          sawZgn = true;
          accumulatedBezZgn = zgnMatch[1].trim() === '-' && !zgnMatch[2];
          if (accumulatedBezZgn) {
            accumulatedZgnId = null;
            continue;
          }
          accumulatedZgnId = await resolveZgnId(zgnMatch[1], zgnMatch[2] ?? '');
          if (accumulatedZgnId === null) {
            errors.push(
              `${lastAdres.nazwa}: nie udało się przypisać jednostki ZGN "${zgnMatch[1].trim()}" (brak e-maila w pliku)`,
            );
          }
          continue;
        }

        // Check if it's a BANK: <name> line (resolves to bank_id; unknown names ⇒ null/no link).
        const bankMatch = line.match(/^\s*BANK:\s*(.+)$/);
        if (bankMatch && lastAdres) {
          const bankName = bankMatch[1].trim();
          accumulatedBankSet = true;
          accumulatedBankId = bankName.length > 0 ? findBankIdByName(bankName) : null;
          continue;
        }

        // Parse data line - just nazwa (no symbol)
        const nazwa = line.trim();
        if (
          nazwa.length > 0 &&
          !nazwa.startsWith('ALT:') &&
          !nazwa.startsWith('SWRK:') &&
          !nazwa.startsWith('ACCT:') &&
          !nazwa.startsWith('BANK:') &&
          !isMappingLine(nazwa) &&
          !nazwa.startsWith('ZGN:')
        ) {
          // Finalize previous adres with accumulated alt names + SWRK + accounts + bank + mappings
          await finalizeLastAdres();
          accumulatedAltNames = [];
          accumulatedSwrk = [];
          accumulatedAccounts = [];
          accumulatedBankId = null;
          accumulatedBankSet = false;
          accumulatedMappingLines = [];
          accumulatedAccountTypes = {};
          accumulatedZgnId = null;
          accumulatedBezZgn = false;
          sawAccountTypes = false;
          sawZgn = false;

          // Check if not already exists (local snapshot lookup — populated once).
          const existing = adresByName.get(nazwa);

          if (!existing) {
            lastAdres = await database.addAdres(nazwa, [], []);
            adresByName.set(nazwa, lastAdres);
            count++;
          } else {
            lastAdres = existing;
          }
        }
      }

      // Finalize last adres in file
      await finalizeLastAdres();

      if (errors.length > 0) {
        log.warn(`[IMPORT] Adresy import finished with ${errors.length} error(s): ${errors.join('; ')}`);
      }
      return { success: true, count, errors, warnings };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_ADRESY_TO_FILE, async () => {
    try {
      const result = await dialog.showSaveDialog(mainWindow!, {
        title: 'Export Adresy',
        defaultPath: 'adresy.txt',
        filters: [
          { name: 'Text Files', extensions: ['txt'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });

      if (result.canceled || !result.filePath) {
        return { success: false };
      }

      const adresy = await database.getAllAdresy();
      // Banks/typy looked up by id so we can render BANK:/TYP: by name — names
      // survive a move to another database where the ids differ.
      const allBanks = await database.getAllBanks();
      const bankNameById = new Map(allBanks.map(b => [b.id, b.name]));
      const typNameById = new Map((await database.getKontoTypy()).map(kt => [kt.id, kt.name]));
      const zgnById = new Map((await database.getZgnJednostki()).map(j => [j.id, j]));

      // Create text content: simple list of nazwy with ALT: lines for alternative names
      const lines: string[] = [];
      lines.push('Adresy');
      lines.push('-'.repeat(50));

      for (const a of adresy) {
        // Main nazwa
        lines.push(a.nazwa);

        // Optional bank link
        if (a.bankId) {
          const bankName = bankNameById.get(a.bankId);
          if (bankName) {
            lines.push(`  BANK: ${bankName}`);
          }
        }

        // Add alternative names if present
        if (a.alternativeNames && a.alternativeNames.length > 0) {
          for (const altName of a.alternativeNames) {
            lines.push(`  ALT: ${altName}`);
          }
        }

        // Optional city-unit link (Mailing). Exported by name + mailbox so the
        // assignment survives a roundtrip between databases, where ids differ;
        // `ZGN: -` for a community marked as having no unit.
        if (a.zgnJednostkaId) {
          const jednostka = zgnById.get(a.zgnJednostkaId);
          if (jednostka) {
            lines.push(`  ZGN: ${jednostka.nazwa} | ${jednostka.email}`);
          }
        } else if (a.bezZgn) {
          lines.push('  ZGN: -');
        }

        // Add SWRK identifiers if present
        if (a.swrkIdentifiers && a.swrkIdentifiers.length > 0) {
          for (const id of a.swrkIdentifiers) {
            lines.push(`  SWRK: ${id}`);
          }
        }

        // Add community bank account numbers if present, each with its explicit
        // account-type (by name) when one is assigned.
        if (a.accountNumbers && a.accountNumbers.length > 0) {
          for (const acc of a.accountNumbers) {
            const typName = a.accountTypes?.[acc] !== undefined ? typNameById.get(a.accountTypes[acc]) : undefined;
            lines.push(typName ? `  ACCT: ${acc} | TYP: ${typName}` : `  ACCT: ${acc}`);
          }
        }

        // Add apartment-number mapping rules if present
        if (a.apartmentMappings && a.apartmentMappings.length > 0) {
          for (const m of a.apartmentMappings) {
            lines.push(`  ${formatApartmentMappingLine(m)}`);
          }
        }
      }
      
      const txtContent = lines.join('\n');
      
      fs.writeFileSync(result.filePath, txtContent, 'utf-8');
      
      return { success: true, count: adresy.length, filePath: result.filePath };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { success: false, error: errorMessage };
    }
  });

  // Converters
  ipcMain.handle(IPC_CHANNELS.GET_CONVERTERS, async () => {
    return converterRegistry.getAllConverters();
  });

  // File operations
  ipcMain.handle(IPC_CHANNELS.SELECT_FILES, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
    });

    if (!result.canceled) {
      return result.filePaths.map((filePath) => ({
        fileName: path.basename(filePath),
        filePath: filePath,
      }));
    }
    return [];
  });

  ipcMain.handle(IPC_CHANNELS.SELECT_OUTPUT_FOLDER, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openDirectory'],
    });

    if (!result.canceled && result.filePaths.length > 0) {
      return rememberPickedFolder(result.filePaths[0]);
    }
    return null;
  });

  // PDF operations
  ipcMain.handle(IPC_CHANNELS.SELECT_PDF, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      filters: [
        { name: 'PDF Files', extensions: ['pdf'] },
      ],
    });

    if (!result.canceled && result.filePaths.length > 0) {
      const filePath = result.filePaths[0];
      return {
        fileName: path.basename(filePath),
        filePath,
      };
    }
    return null;
  });

  ipcMain.handle(IPC_CHANNELS.EXTRACT_PDF_TEXT, async (_event, filePath: string) => {
    try {
      const result = await extractPdfText(filePath);
      return result;
    } catch (error) {
      console.error('Error extracting PDF text:', error);
      return null;
    }
  });

  // ---- Zaliczki (podsumowanie zaliczek miesięcznych) ----
  ipcMain.handle(IPC_CHANNELS.ZALICZKI_SELECT_PDFS, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (result.canceled) return [];
    return result.filePaths.map((p) => ({ fileName: path.basename(p), filePath: p }));
  });

  ipcMain.handle(
    IPC_CHANNELS.ZALICZKI_EXTRACT_PDF,
    async (_event, filePath: string, force?: boolean) => {
      const apiKey = converterRegistry.getAnthropicApiKey();
      if (!apiKey) {
        return { error: new AppError('aiKeyMissing').message };
      }
      try {
        const extraction = await extractZaliczkiFromPdf(filePath, apiKey, database.getAiModel(), {
          force: force === true,
          onProgress: (progress) =>
            mainWindow?.webContents.send('zaliczki:progress', progress),
        });
        return { data: extraction };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        log.error('[ZALICZKI] extract failed:', message);
        return { error: message };
      }
    },
  );

  ipcMain.handle(IPC_CHANNELS.ZALICZKI_CACHE_STATS, async () => cacheStats());

  ipcMain.handle(IPC_CHANNELS.ZALICZKI_CLEAR_CACHE, async () => {
    const removed = clearCache();
    log.info(`[ZALICZKI] Cache wyczyszczony: ${removed} wpisów`);
    return { removed };
  });

  ipcMain.handle(
    IPC_CHANNELS.ZALICZKI_GENERATE_XLSX,
    async (_event, files: EditedFile[], year: number) => {
      try {
        const buffer = await buildWorkbookFromEdited(files, year);
        const saveResult = await dialog.showSaveDialog(mainWindow!, {
          title: 'Zapisz podsumowanie',
          defaultPath: `Podsumowanie_zaliczek_${year}.xlsx`,
          filters: [{ name: 'Excel', extensions: ['xlsx'] }],
        });
        if (saveResult.canceled || !saveResult.filePath) {
          return { canceled: true };
        }
        fs.writeFileSync(saveResult.filePath, buffer);
        return { success: true, filePath: saveResult.filePath };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        log.error('[ZALICZKI] generate xlsx failed:', message);
        return { error: message };
      }
    },
  );

  // ---- Noty Świadczenia (correction notices) ----
  ipcMain.handle(IPC_CHANNELS.NOTY_SELECT_PDFS, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (result.canceled) return [];
    return result.filePaths.map((p) => ({ fileName: path.basename(p), filePath: p }));
  });

  ipcMain.handle(IPC_CHANNELS.NOTY_SELECT_OUTPUT_DIR, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return rememberPickedFolder(result.filePaths[0]);
  });

  ipcMain.handle(
    IPC_CHANNELS.NOTY_CONVERT,
    async (_event, filePath: string, outputDir: string | null) => {
      try {
        if (!fs.existsSync(filePath)) {
          return { error: new AppError('pdfFileGone').message };
        }
        const data = await extractNotaFromPdf(filePath);
        const buffer = await buildNotaWorkbook(data);

        const baseName = path.basename(filePath, path.extname(filePath));
        const defaultName = `${baseName}.xlsx`;

        let targetPath: string;
        if (outputDir) {
          if (!isAllowedOutputDir(outputDir)) {
            return { error: new AppError('outputDirNotPicked').message };
          }
          // Never over an existing file: a second note with the same name gets "-1".
          targetPath = uniquePath(outputDir, defaultName);
        } else {
          const saveResult = await dialog.showSaveDialog(mainWindow!, {
            title: 'Zapisz notę jako Excel',
            defaultPath: defaultName,
            filters: [{ name: 'Excel', extensions: ['xlsx'] }],
          });
          if (saveResult.canceled || !saveResult.filePath) {
            return { canceled: true };
          }
          targetPath = saveResult.filePath;
        }

        fs.writeFileSync(targetPath, buffer);
        return { success: true, filePath: targetPath };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        log.error('[NOTY] convert failed:', message);
        return { error: message };
      }
    },
  );

  // ---- Scalanie wpłat (merge daily deposit files per community) ----
  ipcMain.handle(IPC_CHANNELS.SCALANIE_SELECT_FILES, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled) return [];
    return result.filePaths.map((p) => ({ fileName: path.basename(p), filePath: p }));
  });

  ipcMain.handle(IPC_CHANNELS.SCALANIE_SELECT_OUTPUT_DIR, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return rememberPickedFolder(result.filePaths[0]);
  });

  ipcMain.handle(IPC_CHANNELS.SCALANIE_ANALYZE_FILE, async (_event, filePath: string) => {
    try {
      if (!fs.existsSync(filePath)) {
        return { error: new AppError('fileGone').message };
      }
      const analyzed = scalanieAnalyzeFile(filePath);
      return { data: analyzed };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[SCALANIE] analyze failed:', message);
      return { error: message };
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.SCALANIE_MERGE,
    async (_event, files: ScalanieMergeFileInput[], outputDir: string) => {
      try {
        if (!files || files.length === 0) {
          return { error: new AppError('noFilesToMerge').message };
        }
        if (!outputDir || !fs.existsSync(outputDir)) {
          return { error: new AppError('outputDirMissing').message };
        }
        // The configured SWRK folder, or one picked in the dialog — nothing else.
        if (!isAllowedOutputDir(outputDir, 'swrkFolder')) {
          return { error: new AppError('outputDirNotPicked').message };
        }
        const result = scalanieMergeFiles(files, outputDir);
        return { success: true, result };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        log.error('[SCALANIE] merge failed:', message);
        return { error: message };
      }
    },
  );

  // ---- Homebanking (merge multi-day, multi-bank deposit files) ----
  ipcMain.handle(IPC_CHANNELS.HOMEBANKING_SELECT_FILES, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled) return [];
    return result.filePaths.map((p) => ({ fileName: path.basename(p), filePath: p }));
  });

  ipcMain.handle(IPC_CHANNELS.HOMEBANKING_SELECT_OUTPUT_DIR, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return rememberPickedFolder(result.filePaths[0]);
  });

  ipcMain.handle(IPC_CHANNELS.HOMEBANKING_ANALYZE_FILE, async (_event, filePath: string) => {
    try {
      if (!fs.existsSync(filePath)) {
        return { error: new AppError('fileGone').message };
      }
      const banks = await database.getAllBanks();
      const adresy = await database.getAllAdresy();
      const analyzed = homebankingAnalyzeFile(filePath, banks, adresy);
      return { data: analyzed };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[HOMEBANKING] analyze failed:', message);
      return { error: message };
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.HOMEBANKING_MERGE,
    async (
      _event,
      files: HomebankingMergeFileInput[],
      outputDir: string,
    ) => {
      try {
        if (!files || files.length === 0) {
          return { error: new AppError('noFilesToMerge').message };
        }
        if (!outputDir || !fs.existsSync(outputDir)) {
          return { error: new AppError('outputDirMissing').message };
        }
        if (!isAllowedOutputDir(outputDir)) {
          return { error: new AppError('outputDirNotPicked').message };
        }
        const banks = await database.getAllBanks();
        const adresy = await database.getAllAdresy();
        const results = homebankingMergeGroups(files, outputDir, banks, adresy);
        return { success: true, results };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        log.error('[HOMEBANKING] merge failed:', message);
        return { error: message };
      }
    },
  );

  // ---- Odczyty liczników (supplier workbooks → tab-separated IMPEX files) ----
  ipcMain.handle(IPC_CHANNELS.ODCZYTY_SELECT_FILES, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Excel', extensions: ['xlsx', 'xls', 'xlsm'] }],
    });
    if (result.canceled) return [];
    return result.filePaths.map((p) => ({ fileName: path.basename(p), filePath: p }));
  });

  ipcMain.handle(IPC_CHANNELS.ODCZYTY_SELECT_OUTPUT_DIR, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return rememberPickedFolder(result.filePaths[0]);
  });

  ipcMain.handle(IPC_CHANNELS.ODCZYTY_GET_HISTORY, async () => {
    try {
      return await database.getOdczytyHistory();
    } catch (error: unknown) {
      log.error(
        '[ODCZYTY] history read failed:',
        error instanceof Error ? error.message : String(error),
      );
      return [];
    }
  });

  ipcMain.handle(IPC_CHANNELS.ODCZYTY_CLEAR_HISTORY, async () => {
    await database.clearOdczytyHistory();
    // Its cloud copies go too — in the background, the history is cleared already.
    void archiwum.usunZrodlo('odczyty');
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ODCZYTY_ANALYZE_FILE, async (_event, filePath: string) => {
    try {
      if (!fs.existsSync(filePath)) {
        return { error: new AppError('fileGone').message };
      }
      const parsed = parseOdczytyFile(filePath);
      return {
        data: {
          filePath,
          fileName: path.basename(filePath),
          supplier: parsed.supplier,
          supplierLabel: parsed.supplierLabel,
          communities: parsed.communities,
          latestDate: parsed.latestDate,
          readingCount: parsed.readings.length,
          skippedCount: parsed.skipped.length,
          skipped: parsed.skipped,
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[ODCZYTY] analyze failed:', message);
      return { error: message };
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.ODCZYTY_CONVERT,
    async (_event, filePaths: string[], outputDirOverride: string | null) => {
      try {
        if (!filePaths || filePaths.length === 0) {
          return { error: new AppError('noFilesToConvert').message };
        }
        // The IMPEX folder is the module's home; the override only kicks in when
        // the user hasn't configured one yet and picked a folder in the dialog.
        const outputDir =
          outputDirOverride?.trim() || (database.getSetting('impexFolder') || '').trim();
        if (!outputDir) {
          return { error: new AppError('impexFolderNotSet').message };
        }
        if (!isAllowedOutputDir(outputDir, 'impexFolder')) {
          return { error: new AppError('outputDirNotPicked').message };
        }

        const readings: OdczytReading[] = [];
        const sources: {
          fileName: string;
          filePath: string;
          supplierLabel: string | null;
          readingCount: number;
          skippedCount: number;
          skipped: OdczytySkipped[];
          error?: string;
        }[] = [];

        for (const filePath of filePaths) {
          const fileName = path.basename(filePath);
          try {
            if (!fs.existsSync(filePath)) {
              throw new AppError('fileGone');
            }
            const parsed = parseOdczytyFile(filePath);
            readings.push(...parsed.readings);
            sources.push({
              fileName,
              filePath,
              supplierLabel: parsed.supplierLabel,
              readingCount: parsed.readings.length,
              skippedCount: parsed.skipped.length,
              skipped: parsed.skipped,
            });
          } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            log.error(`[ODCZYTY] parse failed for ${fileName}:`, message);
            sources.push({
              fileName,
              filePath,
              supplierLabel: null,
              readingCount: 0,
              skippedCount: 0,
              skipped: [],
              error: message,
            });
          }
        }

        if (readings.length === 0) {
          const firstError = sources.find((s) => s.error)?.error;
          return { error: firstError ?? new AppError('odczytyNoneInFiles').message };
        }

        const files: OdczytyOutputFile[] = writeOdczytyFiles(readings, outputDir);
        log.info(
          `[ODCZYTY] wrote ${files.length} file(s) to ${outputDir} from ${filePaths.length} input file(s)`,
        );

        const skippedCount = sources.reduce((sum, s) => sum + s.skippedCount, 0);
        // One operation can mix suppliers; label it with all of them.
        const supplier =
          [...new Set(sources.map((s) => s.supplierLabel).filter(Boolean))].join(' + ') || '—';
        // History is a record, not the deliverable — a write failure here must
        // not turn a completed conversion into a reported error.
        try {
          await database.addOdczytyHistory({
            supplier,
            status: sources.some((s) => s.error) ? 'error' : 'success',
            errorMessage: sources.find((s) => s.error)?.error,
            outputDir,
            sources,
            outputs: files,
            readingCount: readings.length,
            skippedCount,
          });
          archiwum.zglos({
            zrodlo: 'odczyty',
            pliki: [
              ...sources.filter((s) => !s.error).map((s) => ({ rola: 'zrodlo' as const, sciezka: s.filePath })),
              ...files.map((f) => ({ rola: 'wynik' as const, sciezka: f.outputPath })),
            ],
          });
        } catch (historyError: unknown) {
          log.error(
            '[ODCZYTY] history write failed:',
            historyError instanceof Error ? historyError.message : String(historyError),
          );
        }

        return {
          success: true,
          result: {
            outputDir,
            files,
            sources,
            readingCount: readings.length,
            skippedCount,
          },
        };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        log.error('[ODCZYTY] convert failed:', message);
        return { error: message };
      }
    },
  );

  /** Statements converted from their cloud copy this session: pinned path → downloaded copy. */
  const cloudStatementCopies = new Map<string, string>();

  /**
   * Write a conversion to the history log and to the dashboard's record, with
   * the month the STATEMENT covers — read from its transactions, the way the
   * folder scan reads them. September's statement converted in October is
   * September's work; the conversion date said October. Unreadable ⇒ no month,
   * and the dashboard falls back to the conversion date.
   *
   * The input file's hash goes with it: it links the conversion to the pinned
   * statement even after someone renames or moves the file in the folder.
   *
   * Never throws: it runs after the output file was written. What could not be
   * recorded comes back as text, and a successful conversion hands it to the
   * renderer as `recordError` — the user must know the dashboard does not see
   * this conversion, or the statement may be posted twice.
   */
  const recordConversion = async (
    converterId: string | null | undefined,
    data: Parameters<typeof database.addConversionHistory>[0],
  ): Promise<string | null> => {
    // A statement converted from its cloud copy is read there: the history still
    // records the path the Pulpit pinned.
    const source =
      data.inputPath && !fs.existsSync(data.inputPath) ? cloudStatementCopies.get(data.inputPath) : data.inputPath;
    let monthKey: string | null = null;
    let periodFrom: string | null = null;
    let periodTo: string | null = null;
    let inputHash: string | null = null;
    let statementFacts: StatementFacts | null = null;
    if (source && fs.existsSync(source)) {
      // Labels for the dashboard — never fail a conversion over either.
      if (converterId) {
        try {
          const period = await statementPeriodOf(converterId, source);
          monthKey = period?.monthKey ?? null;
          periodFrom = period?.from ?? null;
          periodTo = period?.to ?? null;
        } catch {
          monthKey = null;
        }
        statementFacts = statementFactsOf(converterId, source);
      }
      try {
        inputHash = await sha1(source);
      } catch {
        inputHash = null;
      }
    }
    try {
      const recordError = (
        await database.addConversionHistory({ ...data, monthKey, periodFrom, periodTo, inputHash, statementFacts })
      ).error;
      // The statement, accounting file and preview to the cloud, in the background.
      if (data.status === 'success') {
        // Off the conversion's path: the community's name is one more read.
        void (async () => {
          const adres = data.adresId ? await database.getAdresById(data.adresId).catch(() => undefined) : undefined;
          archiwum.zglosKonwersje({ inputPath: data.inputPath, outputPath: data.outputPath, adresNazwa: adres?.nazwa ?? null });
        })();
      }
      return recordError;
    } catch (error: unknown) {
      log.error('[CONVERT] conversion record failed:', error);
      return getErrorMessage(error);
    }
  };

  // Conversions in flight, by input file — "Anuluj" aborts one by its path.
  const activeConversions = new Map<string, AbortController>();
  const startConversion = (inputPath: string): AbortController => {
    activeConversions.get(inputPath)?.abort();
    const controller = new AbortController();
    activeConversions.set(inputPath, controller);
    return controller;
  };
  const endConversion = (inputPath: string, controller: AbortController) => {
    if (activeConversions.get(inputPath) === controller) activeConversions.delete(inputPath);
  };

  /**
   * Where a conversion reads its statement: undefined when the file is on this
   * computer. One it does not have — the Pulpit's path to a file another
   * computer scanned, a file moved or deleted since — is read from its cloud
   * copy, downloaded the way "Otwórz" does (the window shows the progress).
   * No copy, or a failed download, is a worded refusal; a download the person
   * cancelled cancels the conversion.
   */
  const statementSource = async (inputPath: string, sender: Electron.WebContents): Promise<string | undefined> => {
    if (fs.existsSync(inputPath)) return undefined;
    const file = path.basename(inputPath);
    const copy = await archiwum.otworzZChmury(inputPath, (zdarzenie) => {
      if (!sender.isDestroyed()) sender.send('archiwum:pobieranie', zdarzenie);
    });
    if (!copy) throw new AppError('statementNotHere', { file });
    if ('zgloszone' in copy) {
      if (copy.zgloszone === 'anulowane') throw new ConversionCancelledError();
      throw new AppError('statementCloudCopyFailed', { file });
    }
    log.info(`[CONVERT] statement read from its cloud copy: ${file}`);
    cloudStatementCopies.set(inputPath, copy.sciezka);
    return copy.sciezka;
  };

  ipcMain.handle(IPC_CHANNELS.CANCEL_CONVERSION, async (_, inputPath: string) => {
    const controller = activeConversions.get(inputPath);
    if (!controller) return false;
    log.info(`[CONVERT] cancel requested: ${path.basename(inputPath)}`);
    controller.abort();
    return true;
  });

  ipcMain.handle(
    IPC_CHANNELS.CONVERT_FILE,
    async (event, inputPath: string, bankId: number, fileName: string, adresId?: number | null, accountTypeId?: number | null) => {
      const controller = startConversion(inputPath);
      try {
        // Nothing here works without a session: the bank, address and
        // contractor lookups all live in Supabase, and an unauthorized read
        // used to come back empty and surface as "Bank not found".
        await authService.requireSession();

        // Not on this computer: read from its cloud copy.
        const readFrom = await statementSource(inputPath, event.sender);

        const bank = await database.getBankById(bankId);
        if (!bank) {
          throw new AppError('conversionBankGone');
        }

        log.info(`[CONVERT] Processing file with bank: ${bank.name}, converterId: ${bank.converterId}`);

        const converter = converterRegistry.getConverter(bank.converterId);
        if (!converter) {
          const availableConverters = converterRegistry.getAllConverters().map(c => c.id).join(', ');
          log.error(`[CONVERT] Converter '${bank.converterId}' not found. Available: ${availableConverters}`);
          throw new AppError('converterNotFound', { converter: bank.converterId, bank: bank.name, available: availableConverters });
        }

        const outputFolder = database.getSetting('outputFolder');
        if (!outputFolder) {
          throw new AppError('outputFolderNotSet');
        }
        
        // Ensure output folder exists
        if (!fs.existsSync(outputFolder)) {
          fs.mkdirSync(outputFolder, { recursive: true });
        }

        const { config: accountConfig, name: accountTypeName } = await resolveAccountConfig(
          accountTypeId,
          database
        );

        // Generate output filename with address, account type and timestamp
        const outputFileName = await generateOutputFileName(adresId, database, accountTypeName);
        const finalOutputPath = path.join(outputFolder, outputFileName);

        // Perform conversion
        const result = await converterRegistry.convert(
          bank.converterId,
          inputPath,
          finalOutputPath,
          false,
          adresId,
          fileName,
          bank.name,
          undefined,
          accountConfig,
          controller.signal,
          readFrom
        );

        // Check if review is needed
        if (result.needsReview && result.reviewData) {
          return {
            needsReview: true,
            reviewData: result.reviewData,
          };
        }

        // Save to history (only if no review needed)
        const recordError = await recordConversion(bank.converterId, {
          fileName,
          bankName: bank.name,
          converterName: converter.name,
          status: 'success',
          inputPath,
          outputPath: finalOutputPath,
          adresId: adresId ?? null,
        });

        return {
          success: true,
          outputPath: finalOutputPath,
          ...(recordError ? { recordError } : {}),
          ...(result.autoRuleCount ? { autoRuleCount: result.autoRuleCount } : {}),
        };
      } catch (error: unknown) {
        // Cancelled by the user: not a failure, nothing to record.
        if (isConversionCancelled(error)) {
          log.info(`[CONVERT] cancelled: ${fileName}`);
          return { success: false, cancelled: true };
        }
        // Save error to history
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        const bank = await database.getBankById(bankId);
        if (bank) {
          const converter = converterRegistry.getConverter(bank.converterId);
          await recordConversion(bank.converterId, {
            fileName,
            bankName: bank.name,
            converterName: converter?.name || 'Unknown',
            status: 'error',
            errorMessage,
            inputPath,
            outputPath: '',
            adresId: adresId ?? null,
          });
        }

        return {
          success: false,
          error: errorMessage,
        };
      } finally {
        endConversion(inputPath, controller);
      }
    }
  );

  // Pull the community ("our") bank account number(s) out of a freshly-dropped
  // statement file. Used by the Converter to auto-pick the matching address.
  // Lightweight: reads only the file header / (for pko_biznes) the inner CSVs.
  // Best-effort — returns [] on any failure rather than throwing.
  ipcMain.handle(
    IPC_CHANNELS.DETECT_ACCOUNT_NUMBERS,
    async (_, inputPath: string, bankId?: number | null) => {
      try {
        let converterId: string | null = null;
        if (bankId) {
          const bank = await database.getBankById(bankId);
          converterId = bank?.converterId ?? null;
        }
        return extractAccountNumbersFromFile(inputPath, converterId);
      } catch (error) {
        log.warn('[detect-account-numbers] failed:', error);
        return [];
      }
    },
  );

  // The month a statement belongs to, read as its conversion will record it —
  // Księgowania refuses a statement dropped for another month than the one on
  // screen. Null when the file does not say; the drop is then not judged.
  ipcMain.handle(
    IPC_CHANNELS.STATEMENT_MONTH,
    async (_, inputPath: string, bankId: number): Promise<string | null> => {
      try {
        if (typeof inputPath !== 'string' || !inputPath || !bankId) return null;
        const converterId = (await database.getBankById(bankId))?.converterId;
        if (!converterId) return null;
        // Exactly the month `recordConversion` will record for it; a statement
        // without a transaction is refused on drop before it gets here.
        return (await statementPeriodOf(converterId, inputPath))?.monthKey ?? null;
      } catch (error) {
        log.warn('[statement-month] failed:', error);
        return null;
      }
    },
  );

  // Why a dropped file cannot be converted — not its bank's statement format (an
  // ELIXIR report for PKO BP, an MT942 for PKO SA, a .docx) or not one
  // transaction in it — so the Converter refuses it on drop; null when it can.
  // The conversion itself refuses it again (converterRegistry, BaseConverter).
  ipcMain.handle(
    IPC_CHANNELS.STATEMENT_DROP_PROBLEM,
    async (_, inputPath: string, bankId: number): Promise<string | null> => {
      try {
        if (typeof inputPath !== 'string' || !inputPath || !bankId) return null;
        const converterId = (await database.getBankById(bankId))?.converterId;
        if (!converterId) return null;
        return await converterRegistry.statementProblemOf(converterId, inputPath);
      } catch (error) {
        log.warn('[statement-format] failed:', error);
        return null;
      }
    },
  );

  // The SHA-1 a conversion of this file would record, so the Converter can tell
  // a statement already converted (or posted) by its content, not its name.
  ipcMain.handle(IPC_CHANNELS.FILE_HASH, async (_, inputPath: string): Promise<string | null> => {
    try {
      if (typeof inputPath !== 'string' || !inputPath) return null;
      const stat = await fs.promises.stat(inputPath);
      return stat.isFile() ? await sha1(inputPath) : null;
    } catch (error) {
      log.warn('[file-hash] failed:', error);
      return null;
    }
  });

  // Analyze file without AI to check confidence
  ipcMain.handle(
    'files:analyze',
    async (_, inputPath: string, bankId: number, adresId?: number | null) => {
      try {
        // Nothing here works without a session: the bank, address and
        // contractor lookups all live in Supabase, and an unauthorized read
        // used to come back empty and surface as "Bank not found".
        await authService.requireSession();

        const bank = await database.getBankById(bankId);
        if (!bank) {
          throw new AppError('conversionBankGone');
        }

        const settings = database.getSettings();
        const threshold = settings.aiConfidenceThreshold || 95;

        const summary = await converterRegistry.analyzeWithoutAI(
          bank.converterId,
          inputPath,
          threshold,
          adresId
        );

        return summary;
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        throw new Error(errorMessage);
      }
    }
  );

  // Convert with AI enabled
  ipcMain.handle(
    IPC_CHANNELS.CONVERT_FILE_WITH_AI,
    async (event, inputPath: string, bankId: number, fileName: string, adresId?: number | null, accountTypeId?: number | null) => {
      // Emit progress events back to the renderer that initiated this call.
      const onProgress = (e: any) => {
        try {
          event.sender.send('conversion:progress', { fileName, ...e });
        } catch {
          // ignore — renderer may have closed
        }
      };
      const controller = startConversion(inputPath);
      try {
        // Nothing here works without a session: the bank, address and
        // contractor lookups all live in Supabase, and an unauthorized read
        // used to come back empty and surface as "Bank not found".
        await authService.requireSession();

        // Not on this computer: read from its cloud copy.
        const readFrom = await statementSource(inputPath, event.sender);

        const bank = await database.getBankById(bankId);
        if (!bank) {
          throw new AppError('conversionBankGone');
        }

        log.info(`[CONVERT_AI] Processing file with bank: ${bank.name}, converterId: ${bank.converterId}`);

        const converter = converterRegistry.getConverter(bank.converterId);
        if (!converter) {
          const availableConverters = converterRegistry.getAllConverters().map(c => c.id).join(', ');
          log.error(`[CONVERT_AI] Converter '${bank.converterId}' not found. Available: ${availableConverters}`);
          throw new AppError('converterNotFound', { converter: bank.converterId, bank: bank.name, available: availableConverters });
        }

        const outputFolder = database.getSetting('outputFolder');
        if (!outputFolder) {
          throw new AppError('outputFolderNotSet');
        }
        
        if (!fs.existsSync(outputFolder)) {
          fs.mkdirSync(outputFolder, { recursive: true });
        }

        const { config: accountConfig, name: accountTypeName } = await resolveAccountConfig(
          accountTypeId,
          database
        );

        // Generate output filename with address, account type and timestamp
        const outputFileName = await generateOutputFileName(adresId, database, accountTypeName);
        const finalOutputPath = path.join(outputFolder, outputFileName);

        try {
          // Perform conversion WITH AI
          const result = await converterRegistry.convert(
            bank.converterId,
            inputPath,
            finalOutputPath,
            true,
            adresId,
            fileName,
            bank.name,
            onProgress,
            accountConfig,
            controller.signal,
            readFrom
          );

          // Check if review is needed
          if (result.needsReview && result.reviewData) {
            if (result.expenseAiError) {
              log.warn('[AI Error - expenses left unmatched]:', getErrorMessage(result.expenseAiError));
            }
            return {
              needsReview: true,
              reviewData: result.reviewData,
              ...(result.expenseAiError ? { warningMessage: expenseAiWarning(result.expenseAiError), expenseAiFailed: true } : {}),
            };
          }

          const recordError = await recordConversion(bank.converterId, {
            fileName,
            bankName: bank.name,
            converterName: converter.name,
            status: 'success',
            inputPath,
            outputPath: finalOutputPath,
            adresId: adresId ?? null,
          });

          return {
            success: true,
            outputPath: finalOutputPath,
            ...(recordError ? { recordError } : {}),
            ...(result.autoRuleCount ? { autoRuleCount: result.autoRuleCount } : {}),
          };
        } catch (aiError: unknown) {
          // Cancelled — never "fall back" into a second, non-AI conversion.
          if (isConversionCancelled(aiError)) throw aiError;
          // A file with no transactions, or not this bank's format, fails the
          // same way without AI.
          if (
            hasAppErrorCode(aiError, 'statementNoTransactions') ||
            hasAppErrorCode(aiError, 'statementIncomplete') ||
            hasAppErrorCode(aiError, 'statementWrongFormat') ||
            hasAppErrorCode(aiError, 'statementUnknownFormat') ||
            hasAppErrorCode(aiError, 'fileEmpty')
          ) {
            throw aiError;
          }
          const aiErrorMessage = getErrorMessage(aiError);
          
          // Check if this is a billing/quota error - if so, don't fallback, just fail
          if (isBillingError(aiError)) {
            log.error('[AI Error - No Money]:', aiErrorMessage);
            throw aiError; // Re-throw to outer catch
          }
          
          // For other AI errors, log and fallback to standard conversion
          const authFailure = isAuthError(aiError);
          const fallbackMessage = authFailure ? AI_AUTH_FALLBACK_MESSAGE : AI_FALLBACK_MESSAGE;
          if (authFailure) {
            log.error('[AI Error - Invalid API key]:', aiErrorMessage);
          }
          log.warn('[AI Error - Falling back to standard conversion]:', aiErrorMessage);
          log.info('[Fallback] Attempting standard conversion without AI...');

          try {
            // Perform conversion WITHOUT AI (fallback)
            const fallbackResult = await converterRegistry.convert(
              bank.converterId,
              inputPath,
              finalOutputPath,
              false,  // useAI = false
              adresId,
              fileName,
              bank.name,
              onProgress,
              accountConfig,
              controller.signal,
              readFrom
            );

            // Check if review is needed
            if (fallbackResult.needsReview && fallbackResult.reviewData) {
              return {
                needsReview: true,
                reviewData: fallbackResult.reviewData,
                warningMessage: fallbackMessage,
              };
            }

            const recordError = await recordConversion(bank.converterId, {
              fileName,
              bankName: bank.name,
              converterName: converter.name,
              status: 'success',
              inputPath,
              outputPath: finalOutputPath,
              adresId: adresId ?? null,
            });

            return {
              success: true,
              outputPath: finalOutputPath,
              warningMessage: fallbackMessage,
              ...(recordError ? { recordError } : {}),
              ...(fallbackResult.autoRuleCount ? { autoRuleCount: fallbackResult.autoRuleCount } : {}),
            };
          } catch (fallbackError: unknown) {
            if (isConversionCancelled(fallbackError)) throw fallbackError;
            log.error('[Fallback Failed]:', fallbackError);
            // What stopped the run without AI is what is left to fix (a folder that cannot be written, no
            // connection). A coded refusal already says it in the app's language: hand it on as it is.
            const fallbackErrorMessage = getErrorMessage(fallbackError);
            if (parseAppError(fallbackErrorMessage)) throw fallbackError;
            // The AI's own message only when it is another one, and readable (not a coded refusal).
            const reason =
              parseAppError(aiErrorMessage) || aiErrorMessage === fallbackErrorMessage
                ? fallbackErrorMessage
                : `${fallbackErrorMessage} · AI: ${aiErrorMessage}`;
            throw new AppError('conversionBothFailed', { reason });
          }
        }
      } catch (error: unknown) {
        if (isConversionCancelled(error)) {
          log.info(`[CONVERT_AI] cancelled: ${fileName}`);
          return { success: false, cancelled: true };
        }
        const errorMessage = getErrorMessage(error);
        const bank = await database.getBankById(bankId);
        if (bank) {
          const converter = converterRegistry.getConverter(bank.converterId);
          await recordConversion(bank.converterId, {
            fileName,
            bankName: bank.name,
            converterName: converter?.name || 'Unknown',
            status: 'error',
            errorMessage,
            inputPath,
            outputPath: '',
            adresId: adresId ?? null,
          });
        }

        return {
          success: false,
          error: errorMessage,
        };
      } finally {
        endConversion(inputPath, controller);
      }
    }
  );

  // Finalize conversion after user review
  ipcMain.handle(
    IPC_CHANNELS.FINALIZE_CONVERSION,
    async (_, tempConversionId: string, decisions: import('../shared/types').ReviewDecision[], unattended?: boolean) => {
      try {
        const result = await converterRegistry.finalizeConversion(tempConversionId, decisions, { unattended: unattended === true });
        
        // Add to history
        let recordError: string | null = null;
        if (result.fileName && result.bankName && result.inputPath && result.outputPath) {
          const converter = converterRegistry.getConverter(result.converterId || '');
          recordError = await recordConversion(result.converterId, {
            fileName: result.fileName,
            bankName: result.bankName,
            converterName: converter?.name || 'Unknown',
            status: 'success',
            inputPath: result.inputPath,
            outputPath: result.outputPath,
            adresId: result.adresId ?? null,
          });
        }
        
        return {
          success: true,
          outputPath: result.outputPath,
          ...(recordError ? { recordError } : {}),
          ...(result.autoRuleCount ? { autoRuleCount: result.autoRuleCount } : {}),
        };
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        return {
          success: false,
          error: errorMessage,
        };
      }
    }
  );

  // Re-run AI contractor matching for selected expenses of an open review.
  // Progress rides the same 'conversion:progress' channel the main conversion
  // uses, so the review screen can render the familiar bar.
  ipcMain.handle(
    IPC_CHANNELS.RERUN_EXPENSE_AI,
    async (event, tempConversionId: string, indices: number[], fileName: string) => {
      try {
        const result = await converterRegistry.rerunExpenseAI(
          tempConversionId,
          indices,
          ({ completed, total, inFlight }) => {
            try {
              event.sender.send('conversion:progress', {
                fileName,
                phase: 'expense-ai',
                label: inFlight > 0
                  ? `AI: wydatki — ${completed}/${total} batchy (w toku: ${inFlight})`
                  : `AI: wydatki — ${completed}/${total} batchy`,
                aiBatchesCompleted: completed,
                aiBatchesTotal: total,
                percent: total > 0 ? Math.round((completed / total) * 100) : 0,
              });
            } catch {
              // ignore — renderer may have closed
            }
          }
        );
        const { aiError, ...rest } = result;
        if (aiError) log.warn('[RERUN-EXPENSE-AI] some batches failed:', getErrorMessage(aiError));
        return { success: true, ...rest, ...(aiError ? { warningMessage: expenseAiWarning(aiError) } : {}) };
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        log.error('[RERUN-EXPENSE-AI] failed:', errorMessage);
        return { success: false, error: errorMessage };
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.REFRESH_REVIEW_CONTRACTORS,
    async (_, tempConversionId: string) => converterRegistry.refreshReviewContractors(tempConversionId)
  );

  // Keep a pending conversion alive while its review screen is open (sliding
  // expiration heartbeat). Returns whether the entry still exists.
  ipcMain.handle(
    IPC_CHANNELS.TOUCH_CONVERSION,
    async (_, tempConversionId: string) => {
      return conversionCache.touch(tempConversionId);
    }
  );

  ipcMain.handle(IPC_CHANNELS.OPEN_FILE, async (event, requestedPath: string) => {
    // Paths come from shared rows too (history, mailing attachments, the folder
    // scan), so before anything touches them: no network host other than a
    // configured folder's, no `..`, and nothing the system would run. Folders
    // pass — the output-folder buttons open them through here.
    let refusal = '';
    const filePath = checkOpenablePath(requestedPath, {
      networkRoots: configuredFolders(),
      onRefused: (reason) => (refusal = reason),
    });
    if (filePath) return openLocalFile(filePath);
    log.warn(`[OPEN] refused or missing (${refusal}):`, String(requestedPath).slice(0, 300));
    // Not on this computer (deleted, another machine's path): the cloud copy of
    // it, when there is one, downloaded to Downloads in the background process —
    // the window that asked shows its progress — and checked like any other path
    // before it opens.
    const copy = await archiwum.otworzZChmury(
      String(requestedPath ?? ''),
      (zdarzenie) => {
        if (!event.sender.isDestroyed()) event.sender.send('archiwum:pobieranie', zdarzenie);
      },
      { doPobranych: true },
    );
    if (!copy) return false;
    // Cancelled, or failed: the download window has told the person already —
    // true, so the caller does not add "file not found" on top.
    if ('zgloszone' in copy) return true;
    const copyPath = checkOpenablePath(copy.sciezka, { onRefused: (reason) => (refusal = reason) });
    if (!copyPath) {
      log.warn(`[OPEN] cloud copy refused (${refusal}):`, copy.sciezka);
      return false;
    }
    log.info('[OPEN] opened the cloud copy:', copyPath);
    return openLocalFile(copyPath);
  });

  /** The preview inside the app window, in its language and theme. */
  const showPreview = (filePath: string, title: string): Promise<boolean> => {
    // Stored as the string 'false' once switched off — see `boolSetting` in GET_SETTINGS.
    const dark = database.getSetting('darkMode') as unknown;
    return showPreviewOver(filePath, title, {
      parent: mainWindow,
      language: database.getSettings().language === 'en' ? 'en' : 'pl',
      dark: dark === true || dark === 'true',
      lockNavigation,
    });
  };

  /** Open a checked local path: a PDF in the app's preview, the rest in the system's program. */
  const openLocalFile = async (filePath: string): Promise<boolean> => {
    try {
      // Opening an archive unpacks it beside itself (macOS Archive Utility), and
      // the folder scan would then pin every unpacked file as a statement of its
      // own — so an archive is shown in its folder instead.
      if (path.extname(filePath).toLowerCase() === '.zip') {
        shell.showItemInFolder(filePath);
        return true;
      }
      if (path.extname(filePath).toLowerCase() === '.pdf' && fs.statSync(filePath).isFile()) {
        return showPreview(filePath, path.basename(filePath));
      }
      const result = await shell.openPath(filePath);
      // shell.openPath returns empty string on success, error message on failure
      if (result === '') return true;
      // The file is there, but no program is registered for its type — the
      // usual case for a bank file (.mt940, .exp, .sta…). Those are text, so
      // they open in the system's text editor instead of failing as "missing".
      if (!fs.statSync(filePath).isFile()) return false;
      log.info(`[OPEN] no program for ${path.extname(filePath) || 'this file'}, opening as text:`, result);
      if (process.platform === 'darwin') {
        spawn('open', ['-t', filePath], { detached: true, stdio: 'ignore' }).unref();
      } else if (process.platform === 'win32') {
        spawn('notepad.exe', [filePath], { detached: true, stdio: 'ignore' }).unref();
      } else {
        shell.showItemInFolder(filePath);
      }
      return true;
    } catch (error: unknown) {
      log.warn('[OPEN] could not open', filePath, getErrorMessage(error));
      return false;
    }
  };

  // Settings
  ipcMain.handle(IPC_CHANNELS.GET_SETTINGS, async () => {
    // Booleans may be stored as native booleans (store defaults) or as strings
    // (written by setSetting via .toString()); accept both so e.g. the default
    // darkMode=true isn't silently read as false on a fresh install.
    const boolSetting = (key: string): boolean => {
      const v = database.getSetting(key) as unknown;
      return v === true || v === 'true';
    };
    return {
      outputFolder: database.getSetting('outputFolder') || '',
      impexFolder: database.getSetting('impexFolder') || '',
      swrkFolder: database.getSetting('swrkFolder') || '',
      statementsFolder: database.getSetting('statementsFolder') || '',
      darkMode: boolSetting('darkMode'),
      language: database.getSetting('language') || 'pl',
      skipUserApproval: boolSetting('skipUserApproval'),
      // Defaults to on, including for installs that predate this setting: only
      // an explicit false turns AI off.
      alwaysUseAI: (() => {
        const v = database.getSetting('alwaysUseAI') as unknown;
        return !(v === false || v === 'false');
      })(),
      aiModel: database.getAiModel(),
      contractorSortOrder: database.getSetting('contractorSortOrder') || 'name-asc',
      // Defaults to collapsed: an absent/undefined value (existing installs that
      // predate this setting) reads as collapsed; only an explicit false expands.
      sidebarCollapsed: (() => {
        const v = database.getSetting('sidebarCollapsed') as unknown;
        return !(v === false || v === 'false');
      })(),
      // A JSON list of view ids the person arranged; null = the default order.
      sidebarOrder: (() => {
        const raw = database.getSetting('sidebarOrder') as unknown;
        if (typeof raw !== 'string' || !raw) return null;
        try {
          const parsed: unknown = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed.map(String) : null;
        } catch {
          return null;
        }
      })(),
      // Expanded unless explicitly folded, so installs that predate this setting
      // see the bookings exactly as before — `boolSetting` reads absent as false.
      // A JSON list of filter ids, as for the menu; null = the default order.
      bookingsTileOrder: (() => {
        const raw = database.getSetting('bookingsTileOrder') as unknown;
        if (typeof raw !== 'string' || !raw) return null;
        try {
          const parsed: unknown = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed.map(String) : null;
        } catch {
          return null;
        }
      })(),
      bookingsMonth: database.getSetting('bookingsMonth') || '',
      // Opt-in, so an absent value reads as off — `boolSetting` already does
      // exactly that.
      calendarHoverCard: boolSetting('calendarHoverCard'),
      // Empty on installs that predate release notes, which is exactly right:
      // they get the "what's new" screen on their first launch after updating.
      lastSeenVersion: database.getSetting('lastSeenVersion') || '',
    };
  });

  ipcMain.handle(IPC_CHANNELS.SET_OUTPUT_FOLDER, async (_, folderPath: string) => {
    return setFolderSetting('outputFolder', folderPath);
  });

  ipcMain.handle(IPC_CHANNELS.SET_IMPEX_FOLDER, async (_, folderPath: string) => {
    return setFolderSetting('impexFolder', folderPath);
  });

  ipcMain.handle(IPC_CHANNELS.SET_SWRK_FOLDER, async (_, folderPath: string) => {
    return setFolderSetting('swrkFolder', folderPath);
  });

  ipcMain.handle(IPC_CHANNELS.SET_PODATKI_FOLDER, async (_, folderPath: string) => {
    return setFolderSetting('podatkiFolder', folderPath);
  });

  ipcMain.handle(IPC_CHANNELS.SET_STATEMENTS_FOLDER, async (_, folderPath: string) => {
    return setFolderSetting('statementsFolder', folderPath);
  });

  ipcMain.handle(IPC_CHANNELS.SET_DARK_MODE, async (_, enabled: boolean) => {
    database.setSetting('darkMode', enabled.toString());
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_LANGUAGE, async (_, language: string) => {
    database.setSetting('language', language);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_SKIP_USER_APPROVAL, async (_, enabled: boolean) => {
    database.setSetting('skipUserApproval', enabled.toString());
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_ALWAYS_USE_AI, async (_, enabled: boolean) => {
    database.setSetting('alwaysUseAI', enabled.toString());
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_AI_MODEL, async (_, model: string) => {
    if (!AI_MODELS.some((m) => m.id === model)) return false;
    database.setSetting('aiModel', model);
    return true;
  });

  // Settings → Administracja opens only behind the password, whose hash lives in
  // Supabase app_config (adminPassword.ts). The password is never logged. It fails
  // closed: no row or a malformed one rejects, an unreachable server is 'offline'.
  ipcMain.handle(IPC_CHANNELS.VERIFY_ADMIN_PASSWORD, async (_, password: unknown) => {
    if (typeof password !== 'string' || !password) return 'wrong';
    let stored: string | null;
    try {
      stored = await database.getAppConfigValue(ADMIN_PASSWORD_KEY);
    } catch (error) {
      const message = getErrorMessage(error);
      if (isServerUnreachable(message)) {
        log.warn(`[Admin] Password check: server unreachable — ${message}`);
        return 'offline';
      }
      throw error;
    }
    const match = stored ? checkAdminPassword(password, stored) : null;
    if (match === null) {
      log.error(`[Admin] app_config.${ADMIN_PASSWORD_KEY} is ${stored ? 'malformed' : 'missing'} — Administracja stays locked`);
      throw new AppError('adminPasswordMissing');
    }
    if (!match) return 'wrong';
    markAdminUnlocked((await authService.getSession().catch(() => null))?.email ?? '');
    return 'ok';
  });

  ipcMain.handle(IPC_CHANNELS.SET_E_DEKLARACJE_SRODOWISKO, async (_, srodowisko: unknown) => {
    const wybrane = normalizeSrodowisko(srodowisko);
    database.setSetting('eDeklaracjeSrodowisko', wybrane);
    log.info(`[e-Deklaracje] gateway switched to ${wybrane}`);
    return wybrane;
  });

  ipcMain.handle(IPC_CHANNELS.SET_CONTRACTOR_SORT_ORDER, async (_, sortOrder: string) => {
    database.setSetting('contractorSortOrder', sortOrder);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_SIDEBAR_COLLAPSED, async (_, collapsed: boolean) => {
    database.setSetting('sidebarCollapsed', collapsed.toString());
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.GET_INBOX, async () => {
    const session = await authService.getSession();
    return session?.email ? listInbox(session.email) : [];
  });

  ipcMain.handle(IPC_CHANNELS.MARK_INBOX_READ, async (_, ids: string[] | null) => {
    const session = await authService.getSession();
    if (!session?.email) return false;
    markInboxRead(session.email, Array.isArray(ids) ? ids.map(String) : null);
    void lampka?.odswiez(false);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_INBOX, async (_, ids: string[] | null) => {
    const session = await authService.getSession();
    if (!session?.email) return false;
    deleteFromInbox(session.email, Array.isArray(ids) ? ids.map(String) : null);
    void lampka?.odswiez(false);
    return true;
  });

  ipcMain.handle(
    IPC_CHANNELS.SEND_TEST_MATERIALY_NOTIFICATION,
    async (_, krok: SpotkanieMaterialyKrok) => {
      if (!notifier) return { shown: false, withMeeting: false };
      return await notifier.sendTestMaterialy(krok);
    },
  );

  ipcMain.handle(IPC_CHANNELS.SEND_TEST_NOTIFICATION, async () => {
    if (!notifier) return { shown: false, withTask: false };
    return await notifier.sendTest();
  });

  ipcMain.handle(IPC_CHANNELS.SET_SIDEBAR_ORDER, async (_, order: string[] | null) => {
    // null = back to the default order: store nothing rather than a copy of it.
    const clean = Array.isArray(order) ? order.map(String) : null;
    database.setSetting('sidebarOrder', clean ? JSON.stringify(clean) : '');
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_BOOKINGS_TILE_ORDER, async (_, order: string[] | null) => {
    const clean = Array.isArray(order) ? order.map(String) : null;
    database.setSetting('bookingsTileOrder', clean ? JSON.stringify(clean) : '');
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_BOOKINGS_MONTH, async (_, monthKey: string) => {
    database.setSetting('bookingsMonth', /^\d{4}-\d{2}$/.test(monthKey ?? '') ? monthKey : '');
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.SET_CALENDAR_HOVER_CARD, async (_, enabled: boolean) => {
    database.setSetting('calendarHoverCard', enabled.toString());
    return true;
  });

  // Notification switches, per signed-in person. Only a notification that exists
  // and is not locked can be switched: the renderer's list already shows the
  // locked ones as fixed, and this keeps a stray call from storing a switch for
  // something the app never asked about.
  ipcMain.handle(IPC_CHANNELS.SET_NOTIFICATION_PREF, async (_, id: string, enabled: boolean) => {
    const def = NOTIFICATION_DEFS.find((d) => d.id === id);
    if (!def || def.locked) return false;
    // The switch belongs to whoever is signed in — the renderer never names the person.
    const email = (await authService.getSession())?.email;
    if (!email) return false;
    await database.setNotificationPref(email, def.id, enabled === true);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.GET_NOTIFICATION_PREFS, async () => {
    const email = (await authService.getSession())?.email;
    return email ? await database.getNotificationPrefs(email) : {};
  });

  ipcMain.handle(IPC_CHANNELS.SET_LAST_SEEN_VERSION, async (_, version: string) => {
    database.setSetting('lastSeenVersion', version);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_SETTINGS, async () => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Eksportuj ustawienia',
      defaultPath: `statement-converter-settings-${Date.now()}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });

    if (!result.canceled && result.filePath) {
      const data = database.exportSettings();
      fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2));
      return { success: true, filePath: result.filePath };
    }
    return { success: false };
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_SETTINGS, async () => {
    const result = await showOpenDialog(mainWindow!, {
      title: 'Importuj ustawienia',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });

    if (!result.canceled && result.filePaths.length > 0) {
      try {
        const data = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf-8'));
        const imported = database.importSettings(data);
        return { success: true, imported };
      } catch (error) {
        return { success: false, error: new AppError('fileFormatInvalid').message };
      }
    }
    return { success: false };
  });

  // History
  ipcMain.handle(IPC_CHANNELS.GET_HISTORY, async () => {
    return await database.getAllHistory();
  });

  ipcMain.handle(IPC_CHANNELS.CLEAR_HISTORY, async () => {
    // The cloud copies of conversions stay: they belong to the Pulpit's records too.
    await database.clearHistory();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_HISTORY_TO_FILE, async () => {
    try {
      const today = toDayKey(new Date());
      const result = await dialog.showSaveDialog(mainWindow!, {
        title: 'Export Historia',
        defaultPath: `historia-konwersji-${today}.json`,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });

      if (result.canceled || !result.filePath) {
        return { success: false };
      }

      const history = await database.getAllHistory();
      fs.writeFileSync(result.filePath, JSON.stringify(history, null, 2), 'utf-8');
      return { success: true, count: history.length, filePath: result.filePath };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle(IPC_CHANNELS.IMPORT_HISTORY_FROM_FILE, async () => {
    try {
      const result = await showOpenDialog(mainWindow!, {
        title: 'Import Historia',
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile'],
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false };
      }

      const parsed = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf-8'));
      if (!Array.isArray(parsed)) {
        return { success: false, error: new AppError('fileFormatInvalid').message };
      }

      const rows = parsed
        .filter((h: any) => h && typeof h.fileName === 'string' && typeof h.convertedAt === 'string')
        .map((h: any) => ({
          id: typeof h.id === 'number' ? h.id : 0,
          fileName: String(h.fileName),
          bankName: String(h.bankName || ''),
          converterName: String(h.converterName || ''),
          status: h.status === 'error' ? ('error' as const) : ('success' as const),
          errorMessage: h.errorMessage ? String(h.errorMessage) : undefined,
          inputPath: String(h.inputPath || ''),
          outputPath: String(h.outputPath || ''),
          convertedAt: String(h.convertedAt),
          adresNazwa: h.adresNazwa ? String(h.adresNazwa) : null,
          bookedInDom: h.bookedInDom === true,
          bookedInDomAt: h.bookedInDomAt ? String(h.bookedInDomAt) : null,
          bookedInDomBy: h.bookedInDomBy ? String(h.bookedInDomBy) : null,
        }));

      const { added, skipped } = await database.importHistory(rows);
      return { success: true, added, skipped };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  });

  // The dashboard's own conversion records — NOT the history log, which the
  // Historia module may clear. A missing table (the migration not run yet) falls
  // back to the history, so the dashboard still shows the month meanwhile.
  // Conversions made before the statement month and the input file's hash were
  // recorded: fill them in from the source file where this machine can still
  // read it (paths are the converting machine's — another computer's files are
  // simply skipped). The hash only from a file unchanged since the conversion —
  // a newer version saved under the same name is not what was converted, and
  // its hash would link the conversion to a statement it never read.
  // Once per record per session; the next dashboard load shows the result.
  const sourceBackfillTried = new Set<number>();
  /** Records whose header facts were looked for this session (`k:` conversion, `p:` pinned statement). */
  const cloudFactsTried = new Set<string>();
  /**
   * The header facts of a statement this computer does not have, read from its
   * cloud copy (see archiwum) — only when the copy is the very file recorded
   * (`sha1Expected`), read under the name the bank gave it. A copy read
   * without a header, or one that is not the file recorded (another version
   * kept under its name), gives the empty facts, so it is not downloaded again
   * — on any computer. Null when there is no copy or it cannot be read now.
   */
  const factsFromCloudCopy = async (
    klucze: string[],
    sha1Expected: string,
    converterId: string,
    bankName: string,
  ): Promise<StatementFacts | null> => {
    const copy = await archiwum.kopiaDoOdczytu(klucze);
    if (!copy) return null;
    try {
      if ((await sha1(copy.sciezka)) !== sha1Expected) {
        log.info(`[KSIEGOWANIA] cloud copy of ${bankName} is another version than the one recorded — period not read`);
        return noStatementFacts(converterId);
      }
      return statementFactsToStore(converterId, copy.sciezka, bankName);
    } finally {
      await archiwum.usunKopie(copy.sciezka);
    }
  };
  const HASH_CLOCK_SKEW_MS = 2 * 60 * 1000; // file server vs database clock, as in shared/bookings
  const backfillSourceFacts = async (rows: ConversionHistory[]): Promise<void> => {
    // The header only once its column is there (ksiegowania-salda.sql run).
    const factsStored = database.statementFactsStored('konwersje');
    const todo = rows.filter(
      (r) =>
        (!r.monthKey || !r.periodFrom || !r.inputHash || (factsStored && !r.statementFacts)) &&
        r.status === 'success' &&
        !r.manual &&
        !sourceBackfillTried.has(r.id) &&
        !!r.inputPath &&
        fs.existsSync(r.inputPath),
    );
    if (todo.length === 0) return;
    const banks = await database.getAllBanks();
    let months = 0;
    let hashes = 0;
    let headers = 0;
    for (const row of todo) sourceBackfillTried.add(row.id);
    for (const row of todo) {
      const facts: Parameters<typeof database.setKsiegowanieSourceFacts>[1] = {};
      const bank = banks.find((b) => b.name === row.bankName && !!b.converterId);
      // The header only from a file unchanged since the conversion — like the days below.
      if (factsStored && !row.statementFacts && bank) {
        try {
          const { mtimeMs } = await fs.promises.stat(row.inputPath);
          if (mtimeMs <= Date.parse(row.convertedAt) + HASH_CLOCK_SKEW_MS) {
            facts.statementFacts = statementFactsToStore(bank.converterId, row.inputPath) ?? undefined;
          }
        } catch {
          /* unreadable now — the month is judged from its transactions */
        }
      }
      if (!row.monthKey || !row.periodFrom) {
        try {
          const period = bank ? await statementPeriodOf(bank.converterId, row.inputPath) : null;
          if (period) {
            if (!row.monthKey) facts.monthKey = period.monthKey;
            // The days only from a file unchanged since the conversion: a newer
            // version under the same name may cover other days than what was posted.
            const { mtimeMs } = await fs.promises.stat(row.inputPath);
            if (mtimeMs <= Date.parse(row.convertedAt) + HASH_CLOCK_SKEW_MS) {
              facts.periodFrom = period.from;
              facts.periodTo = period.to;
            }
          }
        } catch {
          /* unreadable now — it stays in the month it was converted in */
        }
      }
      if (!row.inputHash) {
        try {
          const { mtimeMs } = await fs.promises.stat(row.inputPath);
          if (mtimeMs <= Date.parse(row.convertedAt) + HASH_CLOCK_SKEW_MS) facts.inputHash = await sha1(row.inputPath);
        } catch {
          /* unreadable now — it links by file name, as before */
        }
      }
      if (facts.monthKey || facts.periodFrom || facts.inputHash || facts.statementFacts) {
        try {
          await database.setKsiegowanieSourceFacts(row.id, facts);
          if (facts.monthKey) months++;
          if (facts.inputHash) hashes++;
          if (facts.statementFacts) headers++;
        } catch (error: unknown) {
          log.warn(`[KSIEGOWANIA] conversion ${row.id} not updated:`, getErrorMessage(error));
        }
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
    if (months > 0 || hashes > 0 || headers > 0) {
      log.info(
        `[KSIEGOWANIA] older conversions filled in: ${months} statement month(s), ${hashes} input hash(es), ${headers} statement header(s)`,
      );
    }
  };

  // Conversions whose statement this computer does not have (made on another
  // computer, from the office share, moved since): the header facts from the
  // statement's cloud copy — only the very file converted (same hash).
  const backfillFactsFromCloud = async (rows: ConversionHistory[]): Promise<void> => {
    if (!database.statementFactsStored('konwersje')) return;
    const todo = rows.filter(
      (r) =>
        !r.statementFacts &&
        r.status === 'success' &&
        !r.manual &&
        !!r.inputPath &&
        !!r.inputHash &&
        !cloudFactsTried.has(`k:${r.id}`),
    );
    if (todo.length === 0) return;
    // Claimed before the first wait: a dashboard reload meanwhile must not start a second pass.
    for (const row of todo) cloudFactsTried.add(`k:${row.id}`);
    const banks = await database.getAllBanks();
    let filled = 0;
    for (const row of todo) {
      const bank = banks.find((b) => b.name === row.bankName && !!b.converterId);
      if (!bank) continue;
      // Here and unchanged since the conversion: the pass above reads it. Changed since: only the cloud keeps what was converted.
      if (fs.existsSync(row.inputPath) && (await sha1(row.inputPath).catch(() => null)) === row.inputHash) continue;
      const facts = await factsFromCloudCopy([kluczSciezki(row.inputPath)], row.inputHash!, bank.converterId, path.basename(row.inputPath));
      if (!facts) continue;
      try {
        await database.setKsiegowanieSourceFacts(row.id, { statementFacts: facts });
        filled++;
      } catch (error: unknown) {
        log.warn(`[KSIEGOWANIA] conversion ${row.id} not updated:`, getErrorMessage(error));
      }
    }
    if (filled > 0) log.info(`[KSIEGOWANIA] conversions filled in from the cloud: ${filled} statement header(s)`);
  };

  ipcMain.handle(IPC_CHANNELS.GET_KS_KONWERSJE, async () => {
    try {
      const rows = await database.getKsiegowaniaKonwersje();
      void backfillSourceFacts(rows)
        .then(() => backfillFactsFromCloud(rows))
        .catch((error: unknown) => log.warn('[KSIEGOWANIA] source facts backfill failed:', getErrorMessage(error)));
      return rows;
    } catch (error: unknown) {
      const message = getErrorMessage(error);
      // Only when the table itself is not there yet (its migration not run) is
      // the history an acceptable stand-in. For any other failure it is not:
      // its ids are not the dashboard's, and a DOM tick set on a history row
      // would land on an unrelated dashboard record.
      if (/ksiegowania_konwersje/.test(message) && /relation|Could not find the table/.test(message)) {
        log.error('[KSIEGOWANIA] conversion records table missing, showing the history instead:', message);
        return await database.getAllHistory();
      }
      log.error('[KSIEGOWANIA] conversion records read failed:', message);
      throw error;
    }
  });

  // Mark / unmark conversion records as posted in the external "DOM" program.
  // The app has no window into DOM, so this is purely the user's own tick —
  // stored with who set it, because the records are shared by the whole team.
  ipcMain.handle(
    IPC_CHANNELS.SET_KS_BOOKED_IN_DOM,
    async (_, ids: number[], booked: boolean) => {
      try {
        const clean = (Array.isArray(ids) ? ids : []).filter(
          (id): id is number => typeof id === 'number' && Number.isFinite(id),
        );
        if (clean.length === 0) return { success: true, updated: 0 };
        let by: string | null = null;
        if (booked) {
          try {
            by = (await authService.getSession())?.email ?? null;
          } catch {
            by = null; // signature only — never block the tick over it
          }
        }
        await database.setKsiegowanieBookedInDom(clean, booked, by);
        return { success: true, updated: clean.length };
      } catch (error: unknown) {
        return { success: false, error: getErrorMessage(error) };
      }
    },
  );

  // A pinned statement posted without converting it — the fallback when it went
  // into DOM some other way. Signed like the DOM tick.
  ipcMain.handle(IPC_CHANNELS.MARK_KS_PLIK_BOOKED, async (_, plikId: number) => {
    try {
      if (typeof plikId !== 'number' || !Number.isFinite(plikId)) throw new Error('invalid file id');
      let by: string | null = null;
      try {
        by = (await authService.getSession())?.email ?? null;
      } catch {
        by = null;
      }
      await database.markKsiegowaniePlikBooked(plikId, by);
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  });

  // "Odrzuć" on a conversion row, and its "Przywróć". Signed like the DOM tick.
  ipcMain.handle(IPC_CHANNELS.SET_KS_DISCARDED, async (_, id: number, discarded: boolean) => {
    try {
      if (typeof id !== 'number' || !Number.isFinite(id)) throw new Error('invalid record id');
      let by: string | null = null;
      if (discarded) {
        try {
          by = (await authService.getSession())?.email ?? null;
        } catch {
          by = null;
        }
      }
      await database.setKsiegowanieDiscarded(id, discarded === true, by);
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle(IPC_CHANNELS.UNDO_KS_MANUAL, async (_, id: number) => {
    try {
      if (typeof id !== 'number' || !Number.isFinite(id)) throw new Error('invalid record id');
      await database.undoKsiegowanieManual(id);
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) };
    }
  });

  // Backup — full snapshot (Supabase tables + local settings) to a single JSON file
  ipcMain.handle(IPC_CHANNELS.BACKUP_EXPORT, async () => {
    try {
      const today = toDayKey(new Date());
      const result = await dialog.showSaveDialog(mainWindow!, {
        title: 'Utwórz kopię zapasową',
        defaultPath: `filefunky-backup-${today}.json`,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePath) {
        return { success: false };
      }
      const backup = await database.exportFullBackup(app.getVersion());
      fs.writeFileSync(result.filePath, JSON.stringify(backup, null, 2), 'utf-8');
      log.info(`[BACKUP] Manual backup written: ${result.filePath}`);
      return {
        success: true,
        filePath: result.filePath,
        counts: countBackup(backup),
        skippedSections: backup.meta?.skippedSections ?? [],
      };
    } catch (error) {
      log.error('[BACKUP] Export failed:', error);
      return { success: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_RESTORE, async () => {
    try {
      const result = await showOpenDialog(mainWindow!, {
        title: 'Przywróć z kopii zapasowej',
        defaultPath: getBackupsDir(),
        filters: [{ name: 'JSON', extensions: ['json'] }],
        properties: ['openFile'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false };
      }
      const backup = validateBackup(JSON.parse(fs.readFileSync(result.filePaths[0], 'utf-8')));
      // Snapshot the current state before it's replaced, so a restore of the
      // wrong file is itself recoverable from the backups folder. It has to be
      // COMPLETE: a read error already fails the export (and so this restore,
      // before anything is touched), and a section left out for a missing table
      // stops it here too when the file carries that section — the person runs
      // the migration, then restores.
      const preRestore = await database.exportFullBackup(app.getVersion());
      // Only a section this restore will write matters: one the file does not
      // carry is left alone anyway, so its missing table cannot lose anything.
      const missingSections = (preRestore.meta?.skippedSections ?? []).filter(
        (key) => backup.data[key] !== undefined,
      );
      if (missingSections.length > 0) {
        log.warn(`[BACKUP] Restore stopped, safety copy incomplete: ${missingSections.join(', ')}`);
        return {
          success: false,
          missingSections,
          error: new AppError('backupSafetyCopyIncomplete', { tables: missingSections.join(', ') }).message,
        };
      }
      const dir = getBackupsDir();
      fs.mkdirSync(dir, { recursive: true });
      const safetyPath = path.join(dir, `pre-restore-${Date.now()}.json`);
      fs.writeFileSync(safetyPath, JSON.stringify(preRestore, null, 2), 'utf-8');
      log.info(`[BACKUP] Pre-restore safety copy: ${safetyPath}`);

      // The restored rows keep the backup's ids, but their contents (and the
      // rows the backup lacks) change at once: the notifier would announce the
      // whole board as news. Its next poll takes a new picture instead.
      notifier?.beginRestore();
      try {
        await database.importFullBackup(backup);
      } finally {
        notifier?.endRestore();
      }
      log.info(`[BACKUP] Restored from: ${result.filePaths[0]}`);
      return {
        success: true,
        counts: countBackup(backup),
        createdAt: backup.createdAt,
        skippedSections: backup.meta?.skippedSections ?? [],
      };
    } catch (error) {
      log.error('[BACKUP] Restore failed:', error);
      return { success: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_GET_STATUS, () => {
    return getBackupStatus();
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_OPEN_FOLDER, () => {
    const dir = getBackupsDir();
    fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir);
    return { success: true };
  });

  // App info
  ipcMain.handle(IPC_CHANNELS.GET_APP_VERSION, () => {
    return app.getVersion();
  });

  // Production or the test database — the renderer marks a test run on screen.
  ipcMain.handle(IPC_CHANNELS.GET_SUPABASE_TARGET, (): SupabaseTargetInfo => ({
    test: SUPABASE_TARGET.test,
    projectRef: SUPABASE_TARGET.projectRef,
  }));

  // Zoom controls
  ipcMain.handle(IPC_CHANNELS.ZOOM_IN, () => {
    if (mainWindow) {
      const currentZoom = mainWindow.webContents.getZoomLevel();
      mainWindow.webContents.setZoomLevel(currentZoom + 0.5);
      return true;
    }
    return false;
  });

  ipcMain.handle(IPC_CHANNELS.ZOOM_OUT, () => {
    if (mainWindow) {
      const currentZoom = mainWindow.webContents.getZoomLevel();
      mainWindow.webContents.setZoomLevel(currentZoom - 0.5);
      return true;
    }
    return false;
  });

  ipcMain.handle(IPC_CHANNELS.ZOOM_RESET, () => {
    if (mainWindow) {
      mainWindow.webContents.setZoomLevel(0);
      return true;
    }
    return false;
  });

  // Auto-updater
  ipcMain.handle(IPC_CHANNELS.CHECK_FOR_UPDATES, async () => {
    if (!app.isPackaged) {
      return { available: false, message: 'Aktualizacje wyłączone w trybie deweloperskim' };
    }
    
    return new Promise((resolve) => {
      // Timeout po 30 sekundach
      const timeout = setTimeout(() => {
        resolve({ available: false, error: new AppError('updateCheckTimeout').message, transient: true });
      }, 30000);

      // Nasłuchuj na dostępność aktualizacji
      const onUpdateAvailable = (info: any) => {
        clearTimeout(timeout);
        autoUpdater.removeListener('update-not-available', onUpdateNotAvailable);
        autoUpdater.removeListener('error', onError);
        log.info('Update check: Update available');
        resolve({ available: true, info });
      };

      const onUpdateNotAvailable = (info: any) => {
        clearTimeout(timeout);
        autoUpdater.removeListener('update-available', onUpdateAvailable);
        autoUpdater.removeListener('error', onError);
        log.info('Update check: No update available');
        resolve({ 
          available: false, 
          message: `Masz najnowszą wersję (${info.version})` 
        });
      };

      const onError = (error: Error) => {
        clearTimeout(timeout);
        autoUpdater.removeListener('update-available', onUpdateAvailable);
        autoUpdater.removeListener('update-not-available', onUpdateNotAvailable);
        log.error('Update check error:', error);
        resolve({
          available: false,
          error: error.message,
          transient: isTransientUpdateError(error),
        });
      };

      // Dodaj listenery
      autoUpdater.once('update-available', onUpdateAvailable);
      autoUpdater.once('update-not-available', onUpdateNotAvailable);
      autoUpdater.once('error', onError);

      // Rozpocznij sprawdzanie
      log.info('Manual update check initiated');
      autoUpdater.checkForUpdates().catch((error) => {
        clearTimeout(timeout);
        // Remove only THIS promise's own `once` handlers — not every listener.
        // removeAllListeners here also nuked the persistent listeners from
        // setupAutoUpdater, silently killing automatic update notifications for
        // the rest of the session after a single failed manual check.
        autoUpdater.removeListener('update-available', onUpdateAvailable);
        autoUpdater.removeListener('update-not-available', onUpdateNotAvailable);
        autoUpdater.removeListener('error', onError);
        log.error('checkForUpdates failed:', error);
        resolve({ available: false, error: error.message, transient: isTransientUpdateError(error) });
      });
    });
  });

  ipcMain.handle(IPC_CHANNELS.GET_PENDING_UPDATE, () => pendingUpdate);

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_UPDATE, async () => {
    // Always the in-app update, never a download page: the update gate offers
    // nothing else. (No macOS build is released, so a Mac never gets here; were
    // it to, a failed install reaches the window as an updater error, which
    // lifts the gate.)
    try {
      updateDownloadStarted = true;
      const downloadPath = await autoUpdater.downloadUpdate();
      const downloadsFolder = app.getPath('downloads');
      return {
        success: true,
        downloadPath: downloadsFolder,
        message: 'Update downloaded to Downloads folder'
      };
    } catch (error) {
      updateDownloadStarted = false;
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        transient: isTransientUpdateError(error),
      };
    }
  });

  // "Uruchom ponownie" in the app's error dialogs. The usual quit path (exit
  // backup included), then a fresh start — whose startup check also tries a
  // failed update again. Without `--hidden`: an app started at login would otherwise come
  // back as a tray icon only, and the person who clicked would see it vanish.
  ipcMain.handle(IPC_CHANNELS.RESTART_APP, () => {
    log.info('[APP] Restart requested from an error dialog');
    app.relaunch({ args: process.argv.slice(1).filter(arg => arg !== '--hidden') });
    app.quit();
  });

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_INSTALLER, (event) =>
    downloadLatestInstaller((percent) => {
      if (!event.sender.isDestroyed()) event.sender.send('installer-download-progress', percent);
    }),
  );

  ipcMain.handle(IPC_CHANNELS.OPEN_DOWNLOADS_FOLDER, () => {
    const downloadsFolder = app.getPath('downloads');
    shell.openPath(downloadsFolder);
    return { success: true };
  });

  // Logs
  ipcMain.handle(IPC_CHANNELS.OPEN_LOGS_FOLDER, () => {
    const logPath = log.transports.file.getFile().path;
    const logFolder = path.dirname(logPath);
    shell.showItemInFolder(logPath);
    return { success: true, logPath };
  });

  // ------------------- Mailing (zmiany stawek → jednostki) -------------------

  ipcMain.handle(IPC_CHANNELS.MAILING_GET_ZGN, async () => {
    return await database.getZgnJednostki();
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_ADD_ZGN, async (_, nazwa: string, email: string) => {
    return await database.addZgnJednostka(nazwa, email);
  });

  ipcMain.handle(
    IPC_CHANNELS.MAILING_UPDATE_ZGN,
    async (_, id: number, nazwa: string, email: string) => {
      await database.updateZgnJednostka(id, nazwa, email);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.MAILING_DELETE_ZGN, async (_, id: number) => {
    await database.deleteZgnJednostka(id);
    return true;
  });

  ipcMain.handle(
    IPC_CHANNELS.SET_ZGN_ADRESY,
    async (_, jednostkaId: number, adresIds: number[]) => {
      await database.setZgnJednostkaAdresy(jednostkaId, adresIds);
      return true;
    },
  );

  // Zarząd — a community's board, edited as one list in its Adresy modal.
  ipcMain.handle(IPC_CHANNELS.SET_ADRES_ZARZAD, async (_, id: number, zarzad: unknown) => {
    await database.setAdresZarzad(id, zarzad);
    return true;
  });

  // Identyfikacja podatkowa — NIP, full name, seat of a community, edited in its Adresy modal.
  ipcMain.handle(IPC_CHANNELS.SET_ADRES_IDENTYFIKACJA, async (_, id: number, identyfikacja: unknown) => {
    await database.setAdresIdentyfikacja(id, identyfikacja);
    return true;
  });

  // Powierzchnie — total, the city's and the leased areas the budget plans print, edited in the Adresy modal.
  ipcMain.handle(IPC_CHANNELS.SET_ADRES_POWIERZCHNIE, async (_, id: number, powierzchnie: unknown) => {
    await database.setAdresPowierzchnie(id, powierzchnie);
    return true;
  });

  // One-time fill of that identification from the DN-1 declarations.
  ipcMain.handle(IPC_CHANNELS.ADRESY_ZASIL_Z_DN1, async () => {
    const wynik = await database.zasilAdresyZDn1();
    log.info(
      `[ADRESY] identification filled from DN-1: ${wynik.zasilone} addresses, ${wynik.bezZmian} unchanged, ` +
        `${wynik.bezDopasowania.length} unmatched, ${wynik.niejednoznaczne.length} ambiguous`,
    );
    return wynik;
  });

  // Pełnomocnicy — people acting for a unit, managed under it in Adresy.
  ipcMain.handle(IPC_CHANNELS.GET_ZGN_PELNOMOCNICY, async () => {
    return await database.getZgnPelnomocnicy();
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_ZGN_PELNOMOCNIK,
    async (_, jednostkaId: number, imieNazwisko: string, email: string) => {
      return await database.addZgnPelnomocnik(jednostkaId, imieNazwisko, email);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_ZGN_PELNOMOCNIK,
    async (_, id: number, imieNazwisko: string, email: string) => {
      await database.updateZgnPelnomocnik(id, imieNazwisko, email);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_ZGN_PELNOMOCNIK, async (_, id: number) => {
    await database.deleteZgnPelnomocnik(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_GET_POLA, async () => {
    return await database.getMailingPola();
  });

  ipcMain.handle(
    IPC_CHANNELS.MAILING_ADD_POLE,
    async (
      _,
      nazwa: string,
      tekst: string,
      jednostka: string,
      typWartosci: MailingPoleTyp,
      typ: string | null,
    ) => {
      return await database.addMailingPole(nazwa, tekst, jednostka ?? '', typWartosci ?? 'tekst', typ ?? null);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.MAILING_UPDATE_POLE,
    async (
      _,
      id: number,
      nazwa: string,
      tekst: string,
      jednostka: string,
      typWartosci: MailingPoleTyp,
      typ: string | null,
    ) => {
      await database.updateMailingPole(id, nazwa, tekst, jednostka ?? '', typWartosci ?? 'tekst', typ ?? null);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.MAILING_DELETE_POLE, async (_, id: number) => {
    await database.deleteMailingPole(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_GET_SZABLONY, async () => {
    return await database.getMailingSzablony();
  });

  ipcMain.handle(
    IPC_CHANNELS.MAILING_ADD_SZABLON,
    async (_, data: Omit<MailingSzablon, 'id' | 'createdAt'>) => {
      return await database.addMailingSzablon(data);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.MAILING_UPDATE_SZABLON,
    async (_, id: number, data: Omit<MailingSzablon, 'id' | 'createdAt'>) => {
      await database.updateMailingSzablon(id, data);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.MAILING_DELETE_SZABLON, async (_, id: number) => {
    await database.deleteMailingSzablon(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_SELECT_ATTACHMENTS, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled) return [];
    for (const p of result.filePaths) pickedAttachments.add(path.resolve(p));
    return result.filePaths.map((p) => ({ fileName: path.basename(p), filePath: p }));
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_SEND, async (_, request: MailingSendRequest) => {
    try {
      // Only files the user picked, or the app's own: refused outright rather
      // than sent without them, so nobody mails a letter missing its annex.
      const refused = (Array.isArray(request?.attachments) ? request.attachments : []).filter(
        (a) => !isAllowedAttachment(a?.filePath),
      );
      if (refused.length > 0) {
        log.warn('[MAILING] refused attachments:', refused.map((a) => String(a?.filePath)).join(', '));
        return {
          error: new AppError('mailingAttachmentNotPicked', {
            files: refused.map((a) => path.basename(String(a?.fileName || a?.filePath || ''))).join(', '),
          }).message,
        };
      }
      const result = await sendMailing(
        {
          database,
          smtp: database.getMailingSmtp(),
          outputFolder: database.getSetting('outputFolder') || '',
          onProgress: (event) => mainWindow?.webContents.send('mailing:progress', event),
        },
        request,
      );
      if ('error' in result) return { error: result.error };
      return { success: true, results: result.results };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[MAILING] send failed:', message);
      return { error: message };
    }
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_GET_HISTORY, async () => {
    try {
      return await database.getMailingHistory();
    } catch (error: unknown) {
      log.error(
        '[MAILING] history read failed:',
        error instanceof Error ? error.message : String(error),
      );
      return [];
    }
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_CLEAR_HISTORY, async () => {
    await database.clearMailingHistory();
    void archiwum.usunZrodlo('mailing');
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_GET_FILES_INFO, async () => {
    try {
      return getMailingFilesInfo(database.getSetting('outputFolder') || '');
    } catch (error: unknown) {
      log.error(
        '[MAILING] files info failed:',
        error instanceof Error ? error.message : String(error),
      );
      return { dir: '', fileCount: 0, totalBytes: 0 };
    }
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_CLEANUP_FILES, async () => {
    try {
      const result = cleanupMailingFiles(database.getSetting('outputFolder') || '');
      return { success: true, ...result };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[MAILING] cleanup failed:', message);
      return { error: message };
    }
  });

  ipcMain.handle(IPC_CHANNELS.MAILING_GET_SMTP, async () => {
    // The password never crosses the bridge — the UI only needs to know that one
    // is stored, so it can show "zapisane" instead of an empty field.
    const { pass, ...config } = database.getMailingSmtp();
    return { ...config, passwordSet: pass.length > 0 };
  });

  ipcMain.handle(
    IPC_CHANNELS.MAILING_SET_SMTP,
    async (_, config: MailingSmtpConfig & { pass?: string }) => {
      // A new host or login without a new password clears the stored one —
      // see setMailingSmtp. Only a string is a password; anything else is "unchanged".
      database.setMailingSmtp({
        ...config,
        pass: typeof config?.pass === 'string' ? config.pass : undefined,
      });
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.MAILING_TEST_SMTP, async () => {
    return await verifySmtp(database.getMailingSmtp());
  });

  // Typy mailingu — the kinds templates belong to, each with default recipients.
  ipcMain.handle(IPC_CHANNELS.MAILING_GET_TYPY, async () => {
    return await database.getMailingTypy();
  });

  ipcMain.handle(
    IPC_CHANNELS.MAILING_ADD_TYP,
    async (_, nazwa: string, opis: string, adresaci: MailingAdresaci) => {
      return await database.addMailingTyp(nazwa, opis ?? '', adresaci);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.MAILING_UPDATE_TYP,
    async (_, id: number, nazwa: string, opis: string, adresaci: MailingAdresaci) => {
      await database.updateMailingTyp(id, nazwa, opis ?? '', adresaci);
      return true;
    },
  );

  // Refusals (built-in kind, kind still used by templates) come back as an
  // error message the UI shows in its language — they are answers, not crashes.
  ipcMain.handle(IPC_CHANNELS.MAILING_DELETE_TYP, async (_, id: number) => {
    try {
      await database.deleteMailingTyp(id);
      return { success: true };
    } catch (error: unknown) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  });

  // "Pobierz jako e-mail / PDF" — the letter as files in Downloads, no send.
  ipcMain.handle(IPC_CHANNELS.MAILING_EXPORT, async (_, request: MailingExportRequest) => {
    try {
      const smtp = database.getMailingSmtp();
      const result = await exportMailing(
        {
          database,
          downloadsDir: app.getPath('downloads'),
          fromAddress: smtp.user ?? '',
          fromName: smtp.fromName ?? '',
        },
        request,
      );
      return { success: true, ...result };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[MAILING] export failed:', message);
      return { error: message };
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.MAILING_RESOLVE_ODBIORCY,
    async (
      _,
      request: {
        adresId: number | null;
        spotkanieId?: number | null;
        adresaci: MailingAdresaci;
        wykluczeni?: string[];
      },
    ) => {
      return await previewOdbiorcy(database, request);
    },
  );

  ipcMain.handle(IPC_CHANNELS.MAILING_SHOW_IN_FOLDER, async (_, requestedPath: string) => {
    // Revealing runs nothing, so programs may be shown — but the same rules as
    // OPEN_FILE apply before the path is touched (merely probing a `\\host`
    // path hands the Windows login hash to that host).
    const filePath = checkOpenablePath(requestedPath, {
      networkRoots: configuredFolders(),
      allowExecutable: true,
    });
    if (!filePath) return false;
    shell.showItemInFolder(filePath);
    return true;
  });

  /* ------------------------------ Zebrania ------------------------------ */
  // Who created / edited / marked comes from the session, never from the
  // renderer — it is a record of who did something, not a field to fill in.

  const zebraniaWho = async (): Promise<string> => {
    try {
      return (await authService.getSession())?.email ?? '';
    } catch {
      return '';
    }
  };

  ipcMain.handle(IPC_CHANNELS.GET_ZEBRANIA, async () => {
    return await database.getZebrania();
  });

  // The calendar's view of the entries: which meeting, and the newest version's state.
  ipcMain.handle(IPC_CHANNELS.GET_ZEBRANIA_STATUS, async () => {
    return await database.getZebraniaStatus();
  });

  // One entry as it is now — what a screen reads back after a write to it.
  ipcMain.handle(IPC_CHANNELS.GET_ZEBRANIE, async (_, id: number) => {
    return await database.getZebranie(Number(id));
  });

  ipcMain.handle(IPC_CHANNELS.ZEBRANIE_FROM_SPOTKANIE, async (_, spotkanieId: number) => {
    return await database.createZebranieFromSpotkanie(spotkanieId, await zebraniaWho());
  });

  ipcMain.handle(IPC_CHANNELS.ZEBRANIE_ENSURE_FOR_SPOTKANIE, async (_, spotkanieId: number) => {
    return await database.ensureZebranieForSpotkanie(spotkanieId, await zebraniaWho());
  });

  ipcMain.handle(IPC_CHANNELS.ADD_ZEBRANIE, async (_, input: ZebranieInput) => {
    return await database.addZebranie(input, await zebraniaWho());
  });

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_ZEBRANIE,
    async (_, id: number, input: ZebranieInput, expected?: ZebranieInput | null) => {
      await database.updateZebranie(id, input, expected ?? null);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_ZEBRANIE, async (_, id: number) => {
    await database.deleteZebranie(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_ZEBRANIE_WERSJA, async (_, id: number) => {
    await database.deleteZebranieWersja(id, await zebraniaWho());
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ADD_ZEBRANIE_WERSJA, async (_, zebranieId: number) => {
    return await database.addZebranieWersja(zebranieId, await zebraniaWho());
  });

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_ZEBRANIE_WERSJA,
    async (_, id: number, input: ZebranieWersjaInput, expectedUpdatedAt?: string | null) => {
      await database.updateZebranieWersja(id, input, await zebraniaWho(), expectedUpdatedAt ?? null);
      return true;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.SET_ZEBRANIE_DOKUMENT_GOTOWE,
    async (_, id: number, dokument: ZebranieDokumentKlucz, gotowe: boolean) => {
      await database.setZebranieDokumentGotowe(id, dokument, gotowe === true, await zebraniaWho());
      return true;
    },
  );

  // ---- Statements and budget plans ----

  /** A vDom "RozliczenieWsp" PDF picked by the user, read; null when they cancel. */
  const pickSprawozdaniaPdf = async (): Promise<{ lista: Sprawozdanie[]; plikNazwa: string } | null> => {
    const result = await showOpenDialog(mainWindow!, {
      title: 'Sprawozdania z vDom (RozliczenieWsp)',
      properties: ['openFile'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const lista = await parseSprawozdaniaPdf(filePath);
    if (lista.length === 0) {
      throw new AppError('sprawozdaniaPdfEmpty');
    }
    return { lista, plikNazwa: path.basename(filePath) };
  };

  /** A statement's PDF or Excel, written to Downloads under a name saying whose and when. */
  const writeSprawozdanie = async (
    spr: Sprawozdanie,
    format: ZebranieDokumentFormat,
    opts: { adres: string; wstep: boolean; wstepTekst: SprawozdanieWstepTekst | null },
  ): Promise<string> => {
    const name = nazwaPliku(
      `Sprawozdanie finansowe - ${nazwaNieruchomosci(spr.nazwa)} - ${formatData(spr.okresOd)}-${formatData(spr.okresDo)}`,
    );
    const filePath = uniquePath(app.getPath('downloads'), `${name}.${format}`);
    if (format === 'pdf') await sprawozdaniePdf(spr, opts, filePath);
    else await sprawozdanieXlsx(spr, opts.adres, filePath);
    return filePath;
  };

  // ---- Sprawozdania: the statement library, the one place statements are uploaded ----

  ipcMain.handle(IPC_CHANNELS.SPRAWOZDANIA_IMPORT, async () => {
    const picked = await pickSprawozdaniaPdf();
    if (!picked) return null;
    const { lista, plikNazwa } = picked;
    const zapisane = await database.importSprawozdania(lista, plikNazwa, await zebraniaWho());
    log.info(`[SPRAWOZDANIA] imported ${zapisane.length}/${lista.length} statements from ${plikNazwa}`);
    return { plikNazwa, zapisane };
  });

  ipcMain.handle(IPC_CHANNELS.SPRAWOZDANIE_DELETE, async (_, id: number) => {
    await database.deleteSprawozdanie(id);
    return true;
  });

  /** A library statement as PDF or Excel — read from the library, not from the screen. */
  ipcMain.handle(IPC_CHANNELS.SPRAWOZDANIE_EXPORT, async (_, request: SprawozdanieExportRequest) => {
    const row = await database.getSprawozdanie(request.sprawozdanieId);
    const spr = row?.dane;
    if (!spr) throw new AppError('sprawozdanieGoneFromLibrary');
    // The letterhead names the community as the app knows it, when its vDom
    // number has been matched to one; otherwise as vDom printed it.
    const wspolnota =
      spr.nrWsp != null
        ? (await database.getZebraniaWspolnoty().catch(() => [])).find((w) => w.vdomNr === spr.nrWsp)
        : undefined;
    const filePath = await writeSprawozdanie(spr, request.format, {
      adres: wspolnota?.adresNazwa || nazwaNieruchomosci(spr.nazwa),
      wstep: request.wstep !== false,
      wstepTekst: null,
    });
    return { filePath };
  });

  ipcMain.handle(IPC_CHANNELS.ZEBRANIA_SPRAWOZDANIA_LISTA, async () => database.getSprawozdaniaLista());

  ipcMain.handle(IPC_CHANNELS.ZEBRANIA_SPRAWOZDANIE_GET, async (_, id: number) => database.getSprawozdanie(id));

  ipcMain.handle(
    IPC_CHANNELS.ZEBRANIE_WERSJA_ATTACH_SPRAWOZDANIE,
    async (_, wersjaId: number, sprawozdanieId: number) => {
      await database.attachZebranieSprawozdanie(wersjaId, sprawozdanieId, await zebraniaWho());
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.ZEBRANIE_WERSJA_REMOVE_SPRAWOZDANIE, async (_, wersjaId: number) => {
    await database.unlinkZebranieSprawozdanie(wersjaId, await zebraniaWho());
    return true;
  });

  /** Whose statement a call is about — a version's id as a bare number, as the tab sent it before plans had one. */
  const celSprawozdania = (value: unknown): SprawozdanieCel => {
    const v = value as { planId?: unknown; wersjaId?: unknown } | null;
    if (v && typeof v === 'object' && typeof v.planId === 'number') return { planId: v.planId };
    return { wersjaId: Number(v && typeof v === 'object' ? v.wersjaId : value) };
  };

  /**
   * A version's or a Plany gospodarcze plan's statement as stored: the
   * library's figures with the owner's own merges, subcategories and introduction.
   */
  const sprawozdanieCelu = async (cel: SprawozdanieCel): Promise<ZebranieSprawozdanie> => {
    if ('planId' in cel) {
      const row = await database.getPlanWlasny(cel.planId);
      if (!row) throw new AppError('planGone');
      const { od, do: doDnia } = row.plan.sprawozdanieOkres;
      const spr = await database.getSprawozdanieOkresu(row.nrWsp, od, doDnia);
      if (!spr?.dane) throw new AppError('planSprawozdanieMissing');
      return { ...row.sprawozdanie, dane: spr.dane, plikNazwa: spr.plikNazwa, sprawozdanieId: spr.id, dodano: '', dodal: '' };
    }
    const wersja = await database.getZebranieWersja(cel.wersjaId);
    if (!wersja?.sprawozdanie) throw new AppError('wersjaNoSprawozdanie');
    return wersja.sprawozdanie;
  };

  ipcMain.handle(
    IPC_CHANNELS.ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_WSTEP,
    async (_, target: unknown, wstep: SprawozdanieWstepTekst | null) => {
      const cel = celSprawozdania(target);
      const who = await zebraniaWho();
      if ('planId' in cel) await database.patchPlanWlasnySprawozdanie(cel.planId, { wstep: normalizeWstepTekst(wstep) }, who);
      else await database.setZebranieSprawozdanieWstep(cel.wersjaId, wstep, who);
      return true;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_LACZENIA,
    async (_, target: unknown, rodzaj: SprawozdanieGrupowanie, lista: SprawozdanieLaczenie[]) => {
      const cel = celSprawozdania(target);
      const r: SprawozdanieGrupowanie = rodzaj === 'podkategorie' ? 'podkategorie' : 'laczenia';
      const who = await zebraniaWho();
      if ('planId' in cel) await database.patchPlanWlasnySprawozdanie(cel.planId, { [r]: lista }, who);
      else await database.setZebranieSprawozdanieLaczenia(cel.wersjaId, r, lista, who);
      return true;
    },
  );

  /**
   * Merges the AI suggests for a version's (or a module plan's) statement, read
   * from what is stored. Nothing is stored here — the tab shows them for review.
   */
  ipcMain.handle(IPC_CHANNELS.ZEBRANIE_SPRAWOZDANIE_LACZENIA_AI, async (_, target: unknown, rodzaj: SprawozdanieGrupowanie) => {
    const apiKey = converterRegistry.getAnthropicApiKey();
    if (!apiKey) throw new AppError('aiNotConfigured');
    const spr = await sprawozdanieCelu(celSprawozdania(target));
    // Subcategories are made over the merged rows, so they are proposed over them too.
    return rodzaj === 'podkategorie'
      ? proponujLaczeniaAi(zastosujLaczenia(spr.dane, spr.laczenia), spr.podkategorie, 'podkategorie', apiKey, database.getAiModel())
      : proponujLaczeniaAi(spr.dane, spr.laczenia, 'laczenia', apiKey, database.getAiModel());
  });

  /**
   * A draft of the introduction's paragraph, written by the AI over the
   * statement as the meeting (or the module plan) shows it. Nothing is stored
   * here — the tab puts it in the editor to be checked and saved.
   */
  ipcMain.handle(IPC_CHANNELS.ZEBRANIE_SPRAWOZDANIE_WSTEP_AI, async (_, target: unknown, wskazowki: unknown) => {
    const apiKey = converterRegistry.getAnthropicApiKey();
    if (!apiKey) throw new AppError('aiNotConfigured');
    const spr = await sprawozdanieCelu(celSprawozdania(target));
    return napiszWstepAi(
      sprawozdanieWersji(spr),
      typeof wskazowki === 'string' ? wskazowki : '',
      apiKey,
      database.getAiModel(),
    );
  });

  /**
   * The AI's proposal of a plan's advance "A" or "B" rate, over the plan as on screen
   * (a meeting version's or the Plany module's, unsaved edits too). Nothing is
   * stored here — the plan takes it when the user applies it.
   */
  ipcMain.handle(
    IPC_CHANNELS.ZEBRANIA_PLAN_ZALICZKA_AI,
    async (_, plan: unknown, rodzaj: unknown, wskazowki: unknown, dataZebrania: unknown) => {
      const apiKey = converterRegistry.getAnthropicApiKey();
      if (!apiKey) throw new AppError('aiNotConfigured');
      const p = normalizePlan(plan);
      if (!p) throw new AppError('planMissingForRate');
      return proponujZaliczkeAi(
        p,
        rodzaj === 'B' ? 'B' : 'A',
        typeof wskazowki === 'string' ? wskazowki : '',
        typeof dataZebrania === 'string' ? dataZebrania : null,
        apiKey,
        database.getAiModel(),
      );
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.ZEBRANIE_WERSJA_SET_PLAN,
    async (_, wersjaId: number, plan: PlanGospodarczy | null, expected?: PlanExpected | null) => {
      await database.setZebranieWersjaPlan(wersjaId, plan, await zebraniaWho(), expected ?? null);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.ZEBRANIA_WSPOLNOTY_GET, async () => database.getZebraniaWspolnoty());

  ipcMain.handle(
    IPC_CHANNELS.ZEBRANIA_WSPOLNOTA_SET,
    async (_, adresNazwa: string, patch: { vdomNr?: number | null; udzialy?: AdresUdzialy | null }) => {
      await database.setZebraniaWspolnota(adresNazwa, patch, await zebraniaWho());
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.ZEBRANIA_USTAWIENIA_GET, async () => database.getZebraniaUstawienia());

  /* ------------------------------ Pulpit ------------------------------ */
  // Thresholds for stuck tasks: everyone reads them, only an unlocked admin saves them.
  ipcMain.handle(IPC_CHANNELS.PULPIT_USTAWIENIA_GET, async () => database.getPulpitUstawienia());

  ipcMain.handle(IPC_CHANNELS.PULPIT_USTAWIENIA_SET, async (_, zmiana: unknown) => {
    const email = await zebraniaWho();
    if (!email || !isAdminUnlockedFor(email)) throw new AppError('adminLocked');
    const z = (zmiana ?? {}) as { todoDni?: unknown; inProgressDni?: unknown };
    return database.setPulpitUstawienia({ todoDni: z.todoDni, inProgressDni: z.inProgressDni }, email);
  });

  ipcMain.handle(IPC_CHANNELS.ZEBRANIA_USTAWIENIA_SET, async (_, value: ZebraniaUstawienia) => {
    await database.setZebraniaUstawienia(value, await zebraniaWho());
    return true;
  });

  /**
   * One document of one version, written to Downloads — read from the stored
   * version, not from the screen, so the file is exactly what was saved.
   */
  ipcMain.handle(IPC_CHANNELS.ZEBRANIA_DOKUMENT_EXPORT, async (_, request: ZebranieDokumentRequest) => {
    const wersja = await database.getZebranieWersja(request.wersjaId);
    if (!wersja) throw new AppError('wersjaGone');
    const dir = app.getPath('downloads');
    // The community's address for the letterhead — the entry's own, the
    // statement's printed name when the entry has none.
    const zebranie = await database.getZebranie(wersja.zebranieId).catch(() => null);
    let filePath: string;
    if (request.dokument === 'sprawozdanie') {
      const spr = wersja.sprawozdanie ? sprawozdanieWersji(wersja.sprawozdanie) : null;
      if (!spr) throw new AppError('wersjaNoSprawozdanie');
      filePath = await writeSprawozdanie(spr, request.format, {
        adres: zebranie?.adresNazwa || nazwaNieruchomosci(spr.nazwa),
        wstep: request.wstep !== false,
        wstepTekst: wersja.sprawozdanie?.wstep ?? null,
      });
    } else {
      const plan = wersja.plan;
      if (!plan) throw new AppError('wersjaNoPlan');
      const name = nazwaPliku(`Plan gospodarczy ${plan.rok} - ${plan.nieruchomosc}`);
      filePath = uniquePath(dir, `${name}.${request.format}`);
      const ctx = { dataZebrania: request.dataZebrania, adres: zebranie?.adresNazwa || plan.nieruchomosc };
      if (request.format === 'pdf') await planPdf(plan, ctx, filePath);
      else await planXlsx(plan, ctx, filePath);
    }
    try {
      await database.recordZebranieDokumentPobranie(
        wersja.id,
        request.dokument,
        [path.basename(filePath)],
        await zebraniaWho(),
      );
    } catch (error: unknown) {
      // The file is in Downloads either way; only the record of it is missing.
      log.warn('[ZEBRANIA] download not recorded:', error instanceof Error ? error.message : error);
    }
    return { filePath };
  });

  /** "Pakiet PDF": a version's materials in one file, behind a cover summing them up. */
  ipcMain.handle(IPC_CHANNELS.ZEBRANIA_PAKIET_EXPORT, async (_, request: ZebraniePakietRequest) => {
    const filePath = await eksportujPakiet({ database, downloadsDir: app.getPath('downloads') }, request);
    log.info(`[ZEBRANIA] package written: ${path.basename(filePath)}`);
    return { filePath };
  });

  // ---- Plany gospodarcze: plans made outside any meeting ----

  /**
   * Zebrania is the source of truth: a plan of the module may not duplicate a
   * Zebrania plan of the same community (vDom number) and year.
   */
  const assertPlanNieWZebraniach = async (nrWsp: number, rok: number) => {
    const [zebrania, wspolnoty] = await Promise.all([
      database.getZebrania(),
      database.getZebraniaWspolnoty().catch(() => []),
    ]);
    const hit = planWZebraniach(planyZZebran(zebrania, wspolnoty), nrWsp, rok);
    if (hit) {
      throw new AppError('planInZebrania', {
        rok,
        zebranie: hit.zebranie.nazwa || hit.zebranie.adresNazwa,
        wersja: wersjaLabel(hit.wersja),
      });
    }
  };

  ipcMain.handle(IPC_CHANNELS.PLANY_WLASNE_GET, async () => database.getPlanyWlasne());

  ipcMain.handle(
    IPC_CHANNELS.PLAN_WLASNY_ADD,
    async (_, nrWsp: number, nazwa: string, plan: PlanGospodarczy) => {
      await assertPlanNieWZebraniach(nrWsp, plan.rok);
      return await database.addPlanWlasny(nrWsp, nazwa, plan, await zebraniaWho());
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PLAN_WLASNY_SET,
    async (_, id: number, plan: PlanGospodarczy, expected?: PlanExpected | null) => {
      const stored = await database.getPlanWlasny(id);
      if (!stored) throw new AppError('planGone');
      await assertPlanNieWZebraniach(stored.nrWsp, plan.rok);
      await database.setPlanWlasny(id, plan, await zebraniaWho(), expected ?? null);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.PLAN_WLASNY_DELETE, async (_, id: number) => {
    await database.deletePlanWlasny(id);
    return true;
  });

  /** A module plan, or its statement, as PDF or Excel — read from what is stored, not from the screen. */
  ipcMain.handle(IPC_CHANNELS.PLAN_WLASNY_EXPORT, async (_, request: PlanWlasnyExportRequest) => {
    const row = await database.getPlanWlasny(request.planId);
    if (!row) throw new AppError('planGone');
    const plan = row.plan;
    const wspolnota = (await database.getZebraniaWspolnoty().catch(() => [])).find((w) => w.vdomNr === row.nrWsp);
    const dokument = request.dokument === 'sprawozdanie' ? 'sprawozdanie' : 'plan';
    let filePath: string;
    if (dokument === 'sprawozdanie') {
      const spr = await sprawozdanieCelu({ planId: row.id });
      filePath = await writeSprawozdanie(sprawozdanieWersji(spr), request.format, {
        adres: wspolnota?.adresNazwa || nazwaNieruchomosci(spr.dane.nazwa),
        wstep: request.wstep !== false,
        wstepTekst: spr.wstep,
      });
    } else {
      const name = nazwaPliku(`Plan gospodarczy ${plan.rok} - ${plan.nieruchomosc}`);
      filePath = uniquePath(app.getPath('downloads'), `${name}.${request.format}`);
      // No meeting: the date under "przyjęto na zebraniu w dniu" stays a blank to fill in.
      const ctx = { dataZebrania: null, adres: wspolnota?.adresNazwa || plan.nieruchomosc };
      if (request.format === 'pdf') await planPdf(plan, ctx, filePath);
      else await planXlsx(plan, ctx, filePath);
    }
    try {
      await database.recordPlanWlasnyPobranie(row.id, dokument, [path.basename(filePath)], await zebraniaWho());
    } catch (error: unknown) {
      log.warn('[PLANY] download not recorded:', error instanceof Error ? error.message : error);
    }
    return { filePath };
  });

  // ---- Podatki: nieruchomości (DN-1) ----

  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_LISTA, async () => database.getPodatkiNieruchomosci());

  ipcMain.handle(
    IPC_CHANNELS.PODATKI_NIER_ADD,
    async (_, nip: string, rok: number, dane: PodatekNieruchomosciDane) =>
      database.addPodatekNieruchomosci(nip, rok, dane, await zebraniaWho()),
  );

  ipcMain.handle(
    IPC_CHANNELS.PODATKI_NIER_SET,
    async (_, id: number, nip: string, dane: PodatekNieruchomosciDane) =>
      database.setPodatekNieruchomosci(id, nip, dane, await zebraniaWho()),
  );

  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_DELETE, async (_, id: number) => {
    await database.deletePodatekNieruchomosci(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_PRZENIES, async (_, zRoku: number, naRok: number) =>
    database.przeniesPodatkiNaRok(zRoku, naRok, await zebraniaWho()),
  );

  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_IMPORT, async (): Promise<PodatkiImportResult | null> => {
    const result = await showOpenDialog(mainWindow!, {
      title: 'Tabela do podatku od nieruchomości',
      properties: ['openFile'],
      filters: [{ name: 'Excel', extensions: ['xlsx', 'xls'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const { rekordy, pominiete } = parsePodatkiXlsx(fs.readFileSync(filePath));
    if (rekordy.length === 0) {
      throw new AppError('dn1ImportEmpty');
    }
    const { dodane, istniejace } = await database.addPodatkiNieruchomosciBrakujace(rekordy, await zebraniaWho());
    log.info(`[PODATKI] imported ${dodane}/${rekordy.length} declarations from ${path.basename(filePath)}`);
    return {
      plikNazwa: path.basename(filePath),
      dodane,
      istniejace,
      pominiete,
      lata: [...new Set(rekordy.map((r) => r.rok))].sort(),
    };
  });

  ipcMain.handle(IPC_CHANNELS.PODATKI_STAWKI_GET, async () => database.getPodatkiStawki());

  ipcMain.handle(IPC_CHANNELS.PODATKI_STAWKI_SET, async (_, rok: number, stawki: PodatkiStawkiDane) =>
    database.setPodatkiStawki(rok, stawki, await zebraniaWho()),
  );

  /** A declaration's file name: "DN-1 2027 - Wspólnota Mieszkaniowa Testowa 1.pdf" (+ " (podpisana)"). */
  const podatekPlik = (rek: PodatekNieruchomosci, dopisek = '') =>
    `${nazwaPliku(`DN-1 ${rek.rok} - ${rek.dane.nazwaPelna || rek.nip}`)}${dopisek}.pdf`;

  /** The year's rates, as the PDF prints them. */
  const stawkiRoku = async (rok: number) =>
    (await database.getPodatkiStawki()).find((s) => s.rok === rok)?.stawki ?? null;

  /**
   * The year's folder inside the tax folder set in Settings — "<folder>/DN-1
   * 2027" (or "CIT-8 2026"), PDFs and signed PDFs side by side — or null when none is set and
   * the files go to Downloads. A set folder that is gone (drive not mounted)
   * is an error: writing elsewhere would scatter the declarations.
   */
  const podatkiRokFolder = (rok: number, prefiks = 'DN-1'): string | null => {
    const folder = database.getSettings().podatkiFolder ?? '';
    if (!folder) return null;
    if (!fs.existsSync(folder)) {
      throw new AppError('podatkiFolderMissing', { folder });
    }
    const rokFolder = path.join(folder, `${prefiks} ${rok}`);
    fs.mkdirSync(rokFolder, { recursive: true });
    return rokFolder;
  };

  /** One declaration as PDF — read from the stored data, not from the screen. */
  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_PDF, async (_, id: number) => {
    const rek = await database.getPodatekNieruchomosci(id);
    if (!rek) throw new AppError('dn1Gone');
    const bytes = await dn1Pdf({ nip: rek.nip, rok: rek.rok, dane: rek.dane, stawki: await stawkiRoku(rek.rok) });
    const filePath = uniquePath(podatkiRokFolder(rek.rok) ?? app.getPath('downloads'), podatekPlik(rek));
    fs.writeFileSync(filePath, bytes);
    try {
      await database.recordPodatekPobranie(rek.id, path.basename(filePath), await zebraniaWho());
    } catch (error: unknown) {
      log.warn('[PODATKI] download not recorded:', error instanceof Error ? error.message : error);
    }
    return { filePath };
  });

  /** Today on this computer's calendar, as the form keeps dates: "2026-10-08". */
  const dzisIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  /**
   * One declaration made and signed with the card (PAdES), as "… (podpisana).pdf"
   * next to its PDF (Settings folder) or in Downloads. An empty poz. 123 gets the signing date. The PIN goes
   * straight to the card and is never logged.
   */
  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_PODPISZ, async (_, id: number, wybor: PodpisWybor) => {
    const rek = await database.getPodatekNieruchomosci(id);
    if (!rek) throw new AppError('dn1Gone');
    // Before the PIN: a missing folder must not cost a signature.
    const dir = podatkiRokFolder(rek.rok) ?? app.getPath('downloads');
    const bytes = await dn1Pdf({
      nip: rek.nip,
      rok: rek.rok,
      dane: zDataPodpisu(rek.dane, dzisIso()),
      stawki: await stawkiRoku(rek.rok),
    });
    const { pdf, podpis } = await zKartaDoPodpisu(database.getSettings().podpisBiblioteka ?? '', wybor, async (sesja) => ({
      pdf: await podpiszPdf(bytes, { ...sesja, powod: `Deklaracja DN-1 na ${rek.rok} r.` }),
      podpis: { podmiot: sesja.cert.podmiot, wystawca: sesja.cert.wystawca, numerSeryjny: sesja.cert.numerSeryjny },
    }));
    const filePath = uniquePath(dir, podatekPlik(rek, ' (podpisana)'));
    fs.writeFileSync(filePath, pdf);
    log.info(`[PODATKI] declaration ${rek.id} signed with certificate ${podpis.numerSeryjny}`);
    try {
      await database.recordPodatekPobranie(rek.id, path.basename(filePath), await zebraniaWho(), podpis);
    } catch (error: unknown) {
      log.warn('[PODATKI] download not recorded:', error instanceof Error ? error.message : error);
    }
    return { filePath, podpis };
  });

  /** "Przerwij" of a signing run: it stops after the declaration in hand. */
  let podpisyPrzerwane = false;
  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_PODPISZ_PRZERWIJ, () => {
    podpisyPrzerwane = true;
    return true;
  });

  /**
   * The ticked declarations of a year signed one by one under a single login —
   * one PIN for all — into the Settings folder's "DN-1 <rok>", else a new
   * "DN-1 <rok> podpisane" in Downloads. A declaration
   * the PDF cannot be made of yet is skipped with the reason before the card is
   * touched. A card failure (wrong PIN, card pulled out) stops the run: with
   * nothing signed yet it rejects, so the window can ask for the PIN again;
   * later it returns what got signed and why the rest did not — every ticked
   * declaration in one of the result's lists, for the summary.
   */
  ipcMain.handle(
    IPC_CHANNELS.PODATKI_NIER_PODPISZ_WIELE,
    async (event, rok: number, ids: number[], wybor: PodpisWybor): Promise<PodatkiPodpisWieleResult> => {
      podpisyPrzerwane = false;
      const only = new Set(ids);
      const rekordy = (await database.getPodatkiNieruchomosci()).filter((p) => p.rok === rok && only.has(p.id));
      const stawki = await stawkiRoku(rok);
      const nazwa = (rek: PodatekNieruchomosci) => rek.dane.nazwaPelna || rek.nip;
      const pominiete: PodatkiPodpisWieleResult['pominiete'] = [];
      const gotowe = rekordy.filter((rek) => {
        const problemy = problemyDN1(rek, stawki);
        if (problemy.length > 0) {
          pominiete.push({ id: rek.id, nazwa: nazwa(rek), powod: problemy.map((p) => opisProblemu(p, rok)).join('; ') });
        }
        return problemy.length === 0;
      });
      if (gotowe.length === 0) {
        return { folder: '', podpis: null, podpisane: [], pominiete, przerwano: null, niepodpisane: [] };
      }

      // Before the PIN: a missing folder must not cost a signature.
      const folder = podatkiRokFolder(rok) ?? uniquePath(app.getPath('downloads'), `DN-1 ${rok} podpisane`);
      const who = await zebraniaWho();
      const dzis = dzisIso();
      const postep = (zrobione: number, teraz: string) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('podatki:podpis-postep', { zrobione, wszystkie: gotowe.length, nazwa: teraz });
        }
      };
      const podpisane: PodatkiPodpisWieleResult['podpisane'] = [];
      let przetworzone = 0;
      let przerwano: string | null = null;
      let slad: PodatkiPodpisWieleResult['podpis'] = null;

      await zKartaDoPodpisu(database.getSettings().podpisBiblioteka ?? '', wybor, async (sesja) => {
        const podpis = { podmiot: sesja.cert.podmiot, wystawca: sesja.cert.wystawca, numerSeryjny: sesja.cert.numerSeryjny };
        slad = podpis;
        for (const rek of gotowe) {
          if (podpisyPrzerwane) {
            przerwano = errorTextIn(database, new AppError('podpisStopped'));
            break;
          }
          postep(przetworzone, nazwa(rek));
          try {
            const bytes = await dn1Pdf({ nip: rek.nip, rok, dane: zDataPodpisu(rek.dane, dzis), stawki });
            const pdf = await podpiszPdf(bytes, { ...sesja, powod: `Deklaracja DN-1 na ${rok} r.` });
            if (podpisane.length === 0) fs.mkdirSync(folder, { recursive: true });
            const filePath = uniquePath(folder, podatekPlik(rek, ' (podpisana)'));
            fs.writeFileSync(filePath, pdf);
            podpisane.push({ id: rek.id, nazwa: nazwa(rek), sciezka: filePath });
            await database.recordPodatekPobranie(rek.id, path.basename(filePath), who, podpis).catch((error: unknown) => {
              log.warn('[PODATKI] download not recorded:', error instanceof Error ? error.message : error);
            });
          } catch (error: unknown) {
            if (error instanceof BladKarty) {
              if (podpisane.length === 0) throw error;
              przerwano = errorTextIn(database, error);
              break;
            }
            pominiete.push({ id: rek.id, nazwa: nazwa(rek), powod: errorTextIn(database, error) });
          }
          przetworzone += 1;
        }
        postep(przetworzone, '');
      });

      log.info(
        `[PODATKI] ${podpisane.length}/${gotowe.length} declarations of ${rok} signed with one login` +
          (przerwano ? ` — stopped: ${przerwano}` : ''),
      );
      return {
        folder: podpisane.length > 0 ? folder : '',
        podpis: slad,
        podpisane,
        pominiete,
        przerwano,
        // The run stopped at `przetworzone`: that one and the rest are left.
        niepodpisane: gotowe.slice(przetworzone).map((rek) => ({ id: rek.id, nazwa: nazwa(rek) })),
      };
    },
  );

  ipcMain.handle(IPC_CHANNELS.PODATKI_NIER_SET_DOM, async (_, ids: number[], booked: boolean) =>
    database.setPodatkiDom(ids, booked, await zebraniaWho()),
  );

  /**
   * Every declaration of a year — or only the ticked ones — one PDF each, into
   * the Settings folder's "DN-1 <rok>", else a new "DN-1 <rok>" in Downloads. A community whose declaration cannot be printed
   * yet is skipped and named with the reason, rather than stopping the rest.
   */
  ipcMain.handle(
    IPC_CHANNELS.PODATKI_NIER_PDF_WSZYSTKIE,
    async (_, rok: number, ids?: number[]): Promise<PodatkiPdfWszystkieResult> => {
      const only = ids && ids.length > 0 ? new Set(ids) : null;
      const rekordy = (await database.getPodatkiNieruchomosci()).filter(
        (p) => p.rok === rok && (!only || only.has(p.id)),
      );
      const stawki = await stawkiRoku(rok);
      const folder = podatkiRokFolder(rok) ?? uniquePath(app.getPath('downloads'), `DN-1 ${rok}`);
      const who = await zebraniaWho();
      const pominiete: PodatkiPdfWszystkieResult['pominiete'] = [];
      let zapisane = 0;
      for (const rek of rekordy) {
        const nazwa = rek.dane.nazwaPelna || rek.nip;
        const problemy = problemyDN1(rek, stawki);
        if (problemy.length > 0) {
          pominiete.push({ nazwa, powod: problemy.map((p) => opisProblemu(p, rok)).join('; ') });
          continue;
        }
        try {
          const bytes = await dn1Pdf({ nip: rek.nip, rok, dane: rek.dane, stawki });
          if (zapisane === 0) fs.mkdirSync(folder, { recursive: true });
          const filePath = uniquePath(folder, podatekPlik(rek));
          fs.writeFileSync(filePath, bytes);
          zapisane += 1;
          await database.recordPodatekPobranie(rek.id, path.basename(filePath), who).catch((error: unknown) => {
            log.warn('[PODATKI] download not recorded:', error instanceof Error ? error.message : error);
          });
        } catch (error: unknown) {
          pominiete.push({ nazwa, powod: errorTextIn(database, error) });
        }
      }
      log.info(`[PODATKI] ${zapisane}/${rekordy.length} declarations of ${rok} saved to ${folder}`);
      return { folder: zapisane > 0 ? folder : '', zapisane, pominiete };
    },
  );

  // ---- Podatki: PIT (PIT-11, PIT-4R) ----

  registerPitHandlers({
    getMainWindow: () => mainWindow,
    database,
    who: zebraniaWho,
    rokFolder: podatkiRokFolder,
    downloads: app.getPath('downloads'),
    uniquePath,
    podpisBiblioteka: () => database.getSettings().podpisBiblioteka ?? '',
    // Electron's network stack for the e-Deklaracje gateway, as the CIT-8's sends use it.
    fetch: (url, init) => net.fetch(url, init),
  });

  // ---- Pozwy sądowe ----

  registerPozwyHandlers({
    getMainWindow: () => mainWindow,
    database,
    who: zebraniaWho,
    // Accounting-file paths come from rows any account writes, dropped files from the renderer:
    // local, or under a folder configured here — never a network host nobody set up.
    sprawdzSciezke: (sciezka) => checkLocalPathString(sciezka, { networkRoots: configuredFolders() }),
    downloads: app.getPath('downloads'),
    apiKey: () => converterRegistry.getAnthropicApiKey(),
  });

  // ---- Asystent AI ----

  registerAsystentHandlers({
    database,
    who: zebraniaWho,
    apiKey: () => converterRegistry.getAnthropicApiKey(),
  });

  // ---- Claude (MCP) ----

  zatrzymajMcp = uruchomMcp({
    getSetting: (key) => database.getSetting(key),
    setSetting: (key, value) => database.setSetting(key, value),
    zrodla: zrodlaZBazy(database),
    sesja: () => authService.requireSession(),
    sprawdzSciezke: (sciezka) => checkLocalPathString(sciezka, { networkRoots: configuredFolders() }),
    aktualizacja: () => pendingUpdate !== null,
  });

  // ---- Podatki: ZUS ----

  registerZusHandlers({
    getMainWindow: () => mainWindow,
    database,
    who: zebraniaWho,
    rokFolder: podatkiRokFolder,
    downloads: app.getPath('downloads'),
    uniquePath,
    wersja: app.getVersion(),
    // Electron's network stack, so the system proxy applies — as for the e-Deklaracje gateway.
    fetch: (url, init) => net.fetch(url, init),
  });

  // ---- Podatki: CIT-8 ----

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_LISTA, async () => {
    const lista = await database.getPodatkiCit();
    // Someone is looking at the returns: if a send still waits, the UPO automat must be running.
    const odstep = odstepAutomatuUpo(lista);
    if (odstep !== null) citUpoAutomat(odstep);
    return lista;
  });

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_ADD, async (_, adresNazwa: string, rok: number, dane: PodatekCitDane) =>
    database.addPodatekCit(adresNazwa, rok, dane, await zebraniaWho()),
  );

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_SET, async (_, id: number, dane: PodatekCitDane) =>
    database.setPodatekCit(id, dane, await zebraniaWho()),
  );

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_DELETE, async (_, id: number) => {
    await database.deletePodatekCit(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_PRZENIES, async (_, zRoku: number, naRok: number) =>
    database.przeniesCitNaRok(zRoku, naRok, await zebraniaWho()),
  );

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_SET_ZLOZONE, async (_, ids: number[], filed: boolean) =>
    database.setPodatkiCitZlozone(ids, filed, await zebraniaWho()),
  );

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_USTAWIENIA_GET, async () => database.getPodatkiCitUstawienia());

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_USTAWIENIA_SET, async (_, ustawienia: PodatkiCitUstawienia) =>
    database.setPodatkiCitUstawienia(ustawienia, await zebraniaWho()),
  );

  /**
   * Suggestions of the AI for statement rows no dictionary rule covers. Needs the
   * Anthropic key; nothing is stored here — the renderer keeps them as
   * unconfirmed suggestions in the return. `przyklady` is the dictionary the
   * model follows: the modal's unsaved rules, `[]` for the rules' own check, and
   * the saved dictionary when left out.
   */
  ipcMain.handle(
    IPC_CHANNELS.PODATKI_CIT_KLASYFIKUJ_AI,
    async (_, pozycje: CitAiPozycja[], przyklady?: CitAiPrzyklad[]) => {
      const apiKey = converterRegistry.getAnthropicApiKey();
      if (!apiKey) throw new AppError('aiNotConfigured');
      const lista = (Array.isArray(pozycje) ? pozycje : []).filter(
        (p) => p && typeof p.klucz === 'string' && typeof p.nazwa === 'string' && (p.strona === 'przychod' || p.strona === 'koszt'),
      );
      const slownik = Array.isArray(przyklady) ? przyklady : (await database.getPodatkiCitUstawienia()).slownik;
      const wzory = slownik.filter(
        (r) => r && typeof r.fraza === 'string' && (r.strona === 'przychod' || r.strona === 'koszt') && typeof r.kategoria === 'string',
      );
      return klasyfikujCitAi(lista, apiKey, database.getAiModel(), wzory);
    },
  );

  /** The statement library's row names, grouped — the CIT dictionary's review of what it does and does not cover. */
  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_PRZEGLAD, async () => przegladPozycjiCit(await database.getSprawozdaniaFull()));

  /** A return's file name: "CIT-8 2026 - Wspólnota Mieszkaniowa Testowa 1.pdf" (+ " (podpisana)", or .xml). */
  const citPlik = (rek: PodatekCit, dopisek = '', rozszerzenie: 'pdf' | 'xml' = 'pdf') =>
    `${nazwaPliku(`CIT-8 ${rek.rok} - ${rek.dane.nazwaPelna || rek.adresNazwa}`)}${dopisek}.${rozszerzenie}`;

  const citSlownik = async () => (await database.getPodatkiCitUstawienia()).slownik;

  /** The PDF of a stored return — read from the saved data, never from the screen. */
  const citBytes = async (rek: PodatekCit, dane = rek.dane) =>
    cit8Pdf({ rok: rek.rok, dane, slownik: await citSlownik() });

  const citZapiszPobranie = async (rek: PodatekCit, plik: string, who: string, podpis?: PodpisSlad) => {
    try {
      await database.recordPodatekCitPobranie(rek.id, plik, who, podpis);
    } catch (error: unknown) {
      log.warn('[CIT] download not recorded:', error instanceof Error ? error.message : error);
    }
  };

  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_PDF, async (_, id: number) => {
    const rek = await database.getPodatekCit(id);
    if (!rek) throw new AppError('citGone');
    const bytes = await citBytes(rek);
    const filePath = uniquePath(podatkiRokFolder(rek.rok, 'CIT-8') ?? app.getPath('downloads'), citPlik(rek));
    fs.writeFileSync(filePath, bytes);
    await citZapiszPobranie(rek, path.basename(filePath), await zebraniaWho());
    return { filePath };
  });

  /** The XML of one return as e-Deklaracje takes it, unsigned — next to its PDF. */
  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_XML, async (_, id: number) => {
    const rek = await database.getPodatekCit(id);
    if (!rek) throw new AppError('citGone');
    const xml = cit8Xml({ rok: rek.rok, dane: rek.dane, slownik: await citSlownik() });
    const filePath = uniquePath(podatkiRokFolder(rek.rok, 'CIT-8') ?? app.getPath('downloads'), citPlik(rek, '', 'xml'));
    fs.writeFileSync(filePath, xml, 'utf8');
    await citZapiszPobranie(rek, path.basename(filePath), await zebraniaWho());
    return { filePath };
  });

  /** The gateway is reached through Electron's network stack, so the system proxy applies. */
  const bramkaFetch: FetchLike = (url, init) => net.fetch(url, init);

  /**
   * One signed return to the gateway, recorded on the return whatever the answer.
   *
   * The send is recorded BEFORE the POST, as uncertain, and on production only if the guards
   * (`blokadyWysylkiProd`), asked about the return as it is at that moment (not as it was read before the
   * PIN), let it go: the record is the lock another computer finds, and the trace left if no answer ever
   * comes. The answer then settles it: a refId and a status, or an error that certainly kept the document
   * out (no connection, a SOAP fault). Anything else — a timeout, a dropped connection — leaves it
   * uncertain for a person to settle; on production it holds further production sends of the return back
   * until then (on the test gateway it only says so — which is where the flow can be tried out).
   * `potwierdzona`: the person confirmed this correction although an earlier send holds it back.
   */
  const citWyslij = async (
    rek: PodatekCit,
    xml: string,
    plik: string,
    srodowisko: EDeklaracjeSrodowisko,
    who: string,
    nazwa: string,
    potwierdzona: boolean,
  ): Promise<PodatkiWysylkaWynik> => {
    const wynik = (
      refId: string | null,
      status: number | null,
      opis: string,
      extra: Pick<PodatkiWysylkaWynik, 'niepewna' | 'niezapisana'> = {},
    ): PodatkiWysylkaWynik => ({ id: rek.id, nazwa, srodowisko, refId, status, opis, ...extra });
    // Stored on the return, worded in Polish like the gateway's own answers around it.
    const blad = (error: unknown) => localizeErrorMessage(error instanceof Error ? error.message : String(error), 'pl');
    const prod = srodowisko === 'prod';
    // The purpose the signed XML carries — the return may have been edited since.
    const cel = rek.dane.cel;
    const at = new Date().toISOString();

    let rezerwacja: Awaited<ReturnType<typeof database.rezerwujPodatekCitWysylke>>;
    try {
      rezerwacja = await database.rezerwujPodatekCitWysylke(
        rek.id,
        { at, by: who, srodowisko, plik, refId: null, status: null, opis: 'Wysyłanie…', sprawdzono: null, upo: null, cel, niepewna: true },
        (stored) => {
          if (!prod) return null;
          const blokady = blokadyWysylkiProd({ cel, wysylki: stored.dane.wysylki, zlozone: stored.dane.zlozone }).filter(
            (b) => !(potwierdzona && blokadaDoPotwierdzenia(b)),
          );
          return blokady.length > 0 ? blokady.map(opisBlokady).join(' ') : null;
        },
      );
    } catch (error: unknown) {
      log.error('[CIT] send not reserved, nothing sent:', blad(error));
      return wynik(null, null, `Nie wysłano: nie udało się zapisać wysyłki w bazie (${blad(error)}) — bez zapisu dokument nie idzie do bramki. Spróbuj ponownie.`);
    }
    if (!rezerwacja.rek) return wynik(null, null, 'Nie wysłano: tego zeznania już nie ma — mogło zostać usunięte.');
    if (rezerwacja.powod) return wynik(null, null, rezerwacja.powod);

    let odp: PodatkiWysylkaWynik;
    try {
      const r = await wyslijDokument(bramkaFetch, srodowisko, xml);
      odp = wynik(r.refId, r.status, r.opis);
    } catch (error: unknown) {
      odp =
        error instanceof BramkaNiePrzyjela
          ? wynik(null, null, blad(error))
          : wynik(
              null,
              null,
              `${blad(error)} Nie wiadomo, czy bramka przyjęła dokument — ${
                prod ? 'sprawdź to (e-Urząd Skarbowy, urząd) i ' : ''
              }rozstrzygnij tę wysyłkę na liście wysyłek zeznania, zanim wyślesz je ponownie.`,
              { niepewna: true },
            );
    }

    // The answer onto the record — tried again, since losing it loses the refId (and with it the UPO).
    let zapisBlad: string | null = null;
    for (let proba = 0; proba < 3; proba += 1) {
      try {
        const po = await database.zakonczPodatekCitWysylke(rek.id, at, {
          refId: odp.refId,
          status: odp.status,
          opis: odp.opis,
          niepewna: odp.niepewna,
        });
        zapisBlad = po ? null : 'zeznania już nie ma';
        break;
      } catch (error: unknown) {
        zapisBlad = blad(error);
        await new Promise((r) => setTimeout(r, 1000 * (proba + 1)));
      }
    }
    if (zapisBlad) {
      log.error(`[CIT] answer of send ${at} (return ${rek.id}, ${srodowisko}, refId ${odp.refId ?? '—'}) not recorded:`, zapisBlad);
      const numer = odp.refId ? `numer referencyjny ${odp.refId} — zanotuj go, bez niego nie pobierzesz UPO` : 'bramka nie podała numeru referencyjnego';
      odp = {
        ...odp,
        niezapisana: true,
        opis:
          `UWAGA: odpowiedzi bramki nie udało się zapisać w zeznaniu (${zapisBlad}); ${numer}.` +
          ' Wysyłka zostaje na liście jako niepewna' +
          (prod ? ' i blokuje kolejne, dopóki jej nie rozstrzygniesz.' : '.') +
          ` Odpowiedź bramki: ${odp.opis}`,
      };
    }
    log.info(`[CIT] return ${rek.id} sent to ${srodowisko}: ${odp.refId ?? '—'} ${odp.status ?? ''} ${odp.opis}`);
    return odp;
  };

  /** The UPO file of a send: "CIT-8 2026 - … UPO.xml", "(TEST)" from the test gateway. */
  const upoPlik = (rek: PodatekCit, w: EDeklaracjeWysylka) => citPlik(rek, w.srodowisko === 'test' ? ' UPO (TEST)' : ' UPO', 'xml');

  /** Writes a UPO into the year's folder — or finds it there already, same name and same bytes. */
  const zapiszUpoPlik = (rek: PodatekCit, w: EDeklaracjeWysylka, tresc: string): string => {
    const folder = podatkiRokFolder(rek.rok, 'CIT-8') ?? app.getPath('downloads');
    const nazwa = upoPlik(rek, w);
    const juz = path.join(folder, nazwa);
    if (fs.existsSync(juz) && fs.readFileSync(juz, 'utf8') === tresc) return juz;
    const sciezka = uniquePath(folder, nazwa);
    fs.writeFileSync(sciezka, tresc, 'utf8');
    return sciezka;
  };

  /**
   * Asks the gateway about every send of the given returns it took and has not answered for good — each on
   * the gateway it went to, whatever the switch says now. A UPO is kept on the send (so any computer can
   * download it) and saved into the year's folder; a production UPO ticks the return as filed. A 200 that
   * comes without the UPO itself is no receipt: the send keeps its status and is asked about again. One check
   * at a time: the automat and the button share this queue. `odstep`: when the automat should look again
   * (null = nothing of these returns waits any more).
   */
  let citUpoKolejka: Promise<unknown> = Promise.resolve();
  const citSprawdzUpo = (
    filtr: (rek: PodatekCit) => boolean,
    wysylka: (w: EDeklaracjeWysylka) => boolean = czekaNaUpo,
  ): Promise<{ wynik: PodatkiCitUpoResult; odstep: number | null }> => {
    const praca = citUpoKolejka.then(async (): Promise<{ wynik: PodatkiCitUpoResult; odstep: number | null }> => {
      const rekordy = (await database.getPodatkiCit()).filter(filtr);
      const who = await zebraniaWho();
      const wyniki: PodatkiCitUpoResult['wyniki'] = [];
      const bledy: PodatkiCitUpoResult['bledy'] = [];
      const zmienione = new Map<number, PodatekCit>();
      let folder = '';
      for (const rek of rekordy) {
        const nazwa = rek.dane.nazwaPelna || rek.adresNazwa;
        for (const w of rek.dane.wysylki.filter(wysylka)) {
          const refId = w.refId!;
          try {
            const odp = await pobierzUpo(bramkaFetch, w.srodowisko, refId);
            let upoSciezka: string | null = null;
            const teraz = new Date().toISOString();
            if (odp.status === 200 && odp.upo) {
              upoSciezka = zapiszUpoPlik(rek, w, odp.upo);
              folder = path.dirname(upoSciezka);
            }
            // "Processed" with no UPO in the answer is no receipt: nothing is filed until the UPO itself comes.
            const bezUpo = odp.status === 200 && !odp.upo;
            const status = bezUpo ? w.status : odp.status;
            const opis = bezUpo
              ? `Bramka podała status 200${odp.opis ? ` (${odp.opis})` : ''}, ale bez UPO — zapytam o nie ponownie.`
              : odp.opis;
            const po = await database.updatePodatekCitWysylka(
              rek.id,
              refId,
              {
                status,
                opis,
                sprawdzono: teraz,
                upo: upoSciezka && odp.upo ? { at: teraz, plik: path.basename(upoSciezka), tresc: odp.upo } : w.upo,
              },
              who,
            );
            if (po) zmienione.set(rek.id, po);
            wyniki.push({
              id: rek.id,
              nazwa,
              srodowisko: w.srodowisko,
              refId,
              status,
              opis,
              upoSciezka,
              zmiana: status !== w.status,
            });
          } catch (error: unknown) {
            bledy.push({ id: rek.id, nazwa, powod: errorTextIn(database, error) });
          }
        }
      }
      if (wyniki.length + bledy.length > 0) {
        log.info(`[CIT] UPO asked for ${wyniki.length + bledy.length} sends: ${wyniki.filter((w) => w.upoSciezka).length} UPO`);
      }
      return {
        wynik: { wyniki, bledy, rekordy: [...zmienione.values()], folder },
        odstep: odstepAutomatuUpo(rekordy.map((rek) => zmienione.get(rek.id) ?? rek)),
      };
    });
    citUpoKolejka = praca.catch(() => undefined);
    return praca;
  };

  /**
   * When the automat should look again: the soonest any send still waiting (and fresh enough to poll) asks
   * for by its age (`odstepUpoMs` — 30 s at first, then less and less often); null when nothing waits.
   */
  const odstepAutomatuUpo = (rekordy: PodatekCit[]): number | null => {
    const teraz = Date.now();
    const odstepy = rekordy.flatMap((rek) =>
      rek.dane.wysylki.filter((w) => czekaNaUpo(w) && swiezaWysylka(w, teraz)).map((w) => odstepUpoMs(w, teraz)),
    );
    return odstepy.length > 0 ? Math.min(...odstepy) : null;
  };

  /**
   * The automat: while any send waits for its answer, the gateway is asked — in the background, whether or
   * not the CIT tab is open — at a pace that slows down as the send gets older, and it stops by itself once
   * nothing waits. Kicked at start, after a send, after "Sprawdź UPO" and whenever the CIT list is read; a
   * kick asking for an earlier look than the one planned brings it forward. What changed is pushed to the
   * window ("podatki:cit-upo"), which reloads and says it.
   */
  const UPO_PIERWSZY_MS = 30_000;
  let citUpoTimer: NodeJS.Timeout | null = null;
  let citUpoTermin = 0;
  let citUpoBiegnie = false;
  /** A kick while a pass runs: the earliest look it asked for, kept for when the pass is over. */
  let citUpoPonow: number | null = null;
  const citUpoAutomat = (zaMs = UPO_PIERWSZY_MS) => {
    if (citUpoBiegnie) {
      citUpoPonow = Math.min(citUpoPonow ?? zaMs, zaMs);
      return;
    }
    const termin = Date.now() + zaMs;
    if (citUpoTimer) {
      if (citUpoTermin <= termin) return;
      clearTimeout(citUpoTimer);
    }
    citUpoTermin = termin;
    citUpoTimer = setTimeout(async () => {
      citUpoTimer = null;
      citUpoBiegnie = true;
      let dalej: number | null = null;
      try {
        const czeka = (w: EDeklaracjeWysylka) => czekaNaUpo(w) && swiezaWysylka(w);
        const { wynik, odstep } = await citSprawdzUpo((rek) => rek.dane.wysylki.some(czeka), czeka);
        const zmiany = wynik.wyniki.filter((w) => w.zmiana);
        if (zmiany.length > 0 && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('podatki:cit-upo-zmiana', { ...wynik, wyniki: zmiany });
        }
        // Still waiting, or the gateway could not be reached this time — look again when the oldest asks.
        dalej = odstep;
      } catch (error: unknown) {
        // Not signed in yet, no network to the database: the next kick starts it again.
        log.debug('[CIT] UPO automat paused:', error instanceof Error ? error.message : error);
      }
      citUpoBiegnie = false;
      const ponow = citUpoPonow;
      citUpoPonow = null;
      const nastepny = dalej === null ? ponow : ponow === null ? dalej : Math.min(dalej, ponow);
      if (nastepny !== null) citUpoAutomat(nastepny);
    }, zaMs);
  };
  citUpoAutomat(15_000);

  /** "Sprawdź UPO" by hand: the year's waiting sends, or those of `ids` — then the automat carries on if needed. */
  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_UPO, async (_, rok: number, ids?: number[]): Promise<PodatkiCitUpoResult> => {
    const only = ids && ids.length > 0 ? new Set(ids) : null;
    const { wynik, odstep } = await citSprawdzUpo((p) => p.rok === rok && (!only || only.has(p.id)));
    if (odstep !== null) citUpoAutomat(odstep);
    return wynik;
  });

  /** "Pobierz UPO": the UPO kept on a send, written into the year's folder (or found there) — its path. */
  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_UPO_POBIERZ, async (_, id: number, refId: string) => {
    const rek = await database.getPodatekCit(id);
    if (!rek) throw new AppError('citGone');
    const w = rek.dane.wysylki.find((x) => x.refId === refId);
    if (!w?.upo?.tresc) throw new AppError('citUpoMissing');
    return { filePath: zapiszUpoPlik(rek, w, w.upo.tresc) };
  });

  /**
   * A person settles a send the app could not: an uncertain one did not reach the gateway (it stops
   * blocking) or did (on production the return is ticked as filed), or a send stuck "in progress" is no
   * longer waited for. Found by its `at` — an uncertain send has no refId. The return as it now is.
   */
  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_WYSYLKA_ROZSTRZYGNIJ, async (_, id: number, at: string, jak: unknown) => {
    if (jak !== 'nie_dotarla' && jak !== 'dotarla' && jak !== 'porzucona') throw new AppError('citSettlementUnknown');
    const rek = await database.rozstrzygnijPodatekCitWysylke(id, String(at), jak, await zebraniaWho());
    log.info(`[CIT] send ${at} of return ${id} settled by hand: ${jak}`);
    return rek;
  });

  /** "Przerwij" of a signing run: it stops after the return in hand. */
  let citPodpisyPrzerwane = false;
  ipcMain.handle(IPC_CHANNELS.PODATKI_CIT_PODPISZ_PRZERWIJ, () => {
    citPodpisyPrzerwane = true;
    return true;
  });

  /**
   * The ticked returns of a year (or the one open on its screen) signed one by one under a single login — one
   * PIN for all — into the Settings folder's "CIT-8 <rok>", else a new "CIT-8 <rok> podpisane" in Downloads.
   * The contract of the PIT run: the XML gets the XAdES signature e-Deklaracje wants ("… (podpisana).xml"),
   * the PDF is the community's copy, signed with PAdES only when asked. A return whose XML cannot be made yet
   * is skipped with the reason before the card is touched; a card failure stops the run (rejecting when
   * nothing is signed yet, so the window can ask for the PIN again). Every file written is one entry of
   * `podpisane`, so a return shows up with its XML and its PDF.
   *
   * With `wyslij` each signed XML then goes to the e-Deklaracje gateway of Settings → Administracja (test
   * unless switched) — after the card session has closed, so no network wait holds the card. A send that
   * fails is noted for that return and the rest go on. On the production gateway `citWyslij` holds back what
   * may already be filed (`blokadyWysylkiProd`); a correction an earlier send holds back goes only when its
   * id is in `potwierdzoneKorekty` — the window asks before the PIN.
   */
  ipcMain.handle(
    IPC_CHANNELS.PODATKI_CIT_PODPISZ_WIELE,
    async (
      event,
      rok: number,
      ids: number[],
      wybor: PodpisWybor,
      opcje: { pdfPodpisany: boolean; wyslij?: boolean; potwierdzoneKorekty?: number[] },
    ): Promise<PodatkiPodpisWieleResult> => {
      citPodpisyPrzerwane = false;
      const potwierdzone = new Set(Array.isArray(opcje?.potwierdzoneKorekty) ? opcje.potwierdzoneKorekty : []);
      const srodowisko = database.getEDeklaracjeSrodowisko();
      const only = new Set(ids);
      const rekordy = (await database.getPodatkiCit()).filter((p) => p.rok === rok && only.has(p.id));
      const slownik = await citSlownik();
      const nazwa = (rek: PodatekCit) => rek.dane.nazwaPelna || rek.adresNazwa;
      const pominiete: PodatkiPodpisWieleResult['pominiete'] = [];
      const gotowe = rekordy.filter((rek) => {
        const problemy = problemyCIT8Xml(rek, slownik);
        if (problemy.length > 0) {
          pominiete.push({ id: rek.id, nazwa: nazwa(rek), powod: problemy.map((p) => opisProblemuCit(p, rok)).join('; ') });
        }
        return problemy.length === 0;
      });
      if (gotowe.length === 0) {
        return { folder: '', podpis: null, podpisane: [], pominiete, przerwano: null, niepodpisane: [] };
      }

      // Before the PIN: a missing folder must not cost a signature.
      const folder = podatkiRokFolder(rok, 'CIT-8') ?? uniquePath(app.getPath('downloads'), `CIT-8 ${rok} podpisane`);
      const who = await zebraniaWho();
      const dzis = dzisIso();
      const postep = (zrobione: number, teraz: string) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('podatki:cit-podpis-postep', { zrobione, wszystkie: gotowe.length, nazwa: teraz });
        }
      };
      const podpisane: PodatkiPodpisWieleResult['podpisane'] = [];
      /** The signed XMLs to send once the card is let go. */
      const doWyslania: { rek: PodatekCit; xml: string; plik: string }[] = [];
      let podpisaneZeznania = 0;
      let przetworzone = 0;
      let przerwano: string | null = null;
      let slad: PodatkiPodpisWieleResult['podpis'] = null;

      await zKartaDoPodpisu(database.getSettings().podpisBiblioteka ?? '', wybor, async (sesja) => {
        const podpis = { podmiot: sesja.cert.podmiot, wystawca: sesja.cert.wystawca, numerSeryjny: sesja.cert.numerSeryjny };
        slad = podpis;
        for (const rek of gotowe) {
          if (citPodpisyPrzerwane) {
            przerwano = errorTextIn(database, new AppError('podpisStopped'));
            break;
          }
          postep(przetworzone, nazwa(rek));
          let etap: 'xml' | 'pdf' = 'xml';
          try {
            // Everything that can fail without the card is made first: a signature must never be spent on a
            // return whose other half cannot be made.
            const xml = cit8Xml({ rok, dane: rek.dane, slownik });
            const pdf = await cit8Pdf({ rok, dane: zDataPodpisu(rek.dane, dzis), slownik });
            const podpisanyXml = await podpiszXml(xml, sesja);
            // Both signatures before any file: a PAdES failure used to leave the XML signed, saved and sent
            // while the return was listed as skipped. Now a return is signed whole — or skipped whole.
            etap = 'pdf';
            const bytes = opcje?.pdfPodpisany
              ? await podpiszPdf(pdf, { ...sesja, powod: `Zeznanie CIT-8 za ${rok} r.` })
              : pdf;
            etap = 'xml';
            if (podpisaneZeznania === 0) fs.mkdirSync(folder, { recursive: true });
            const sciezkaXml = uniquePath(folder, citPlik(rek, ' (podpisana)', 'xml'));
            fs.writeFileSync(sciezkaXml, podpisanyXml, 'utf8');
            podpisane.push({ id: rek.id, nazwa: nazwa(rek), sciezka: sciezkaXml });
            podpisaneZeznania += 1;
            await citZapiszPobranie(rek, path.basename(sciezkaXml), who, podpis);
            doWyslania.push({ rek, xml: podpisanyXml, plik: path.basename(sciezkaXml) });

            const sciezkaPdf = uniquePath(folder, citPlik(rek, opcje?.pdfPodpisany ? ' (podpisana)' : ''));
            fs.writeFileSync(sciezkaPdf, bytes);
            podpisane.push({ id: rek.id, nazwa: nazwa(rek), sciezka: sciezkaPdf });
            await citZapiszPobranie(rek, path.basename(sciezkaPdf), who, opcje?.pdfPodpisany ? podpis : undefined);
          } catch (error: unknown) {
            if (error instanceof BladKarty) {
              if (podpisaneZeznania === 0) throw error;
              przerwano = errorTextIn(database, error);
              break;
            }
            const powod = errorTextIn(database, error);
            pominiete.push({
              id: rek.id,
              nazwa: nazwa(rek),
              powod: etap === 'pdf' ? errorTextIn(database, new AppError('citPdfSignFailed', { detail: powod })) : powod,
            });
          }
          przetworzone += 1;
        }
        postep(przetworzone, '');
      });

      log.info(
        `[CIT] ${podpisaneZeznania}/${gotowe.length} returns of ${rok} signed with one login` +
          (przerwano ? ` — stopped: ${przerwano}` : ''),
      );

      const wysylki: PodatkiWysylkaWynik[] = [];
      if (opcje?.wyslij) {
        for (const [i, { rek, xml, plik }] of doWyslania.entries()) {
          if (citPodpisyPrzerwane) {
            const opis = 'Nie wysłano: przerwane na Twoje polecenie. Podpisany plik jest zapisany.';
            wysylki.push({ id: rek.id, nazwa: nazwa(rek), srodowisko, refId: null, status: null, opis });
            continue;
          }
          postep(i, `${nazwa(rek)} — e-Deklaracje`);
          wysylki.push(await citWyslij(rek, xml, plik, srodowisko, who, nazwa(rek), potwierdzone.has(rek.id)));
        }
        postep(doWyslania.length, '');
        log.info(`[CIT] ${wysylki.filter((w) => w.refId).length}/${doWyslania.length} returns of ${rok} sent (${srodowisko})`);
        if (wysylki.some((w) => w.refId)) citUpoAutomat(UPO_PIERWSZY_MS);
      }
      return {
        folder: podpisaneZeznania > 0 ? folder : '',
        podpis: slad,
        podpisane,
        pominiete,
        przerwano,
        // The run stopped at `przetworzone`: that one and the rest are left.
        niepodpisane: gotowe.slice(przetworzone).map((rek) => ({ id: rek.id, nazwa: nazwa(rek) })),
        ...(opcje?.wyslij ? { wysylki } : {}),
      };
    },
  );

  /**
   * Every return of a year — or only the ticked ones — as XML, PDF or both, into the Settings folder's
   * "CIT-8 <rok>", else a new "CIT-8 <rok>" in Downloads. A community whose file cannot be made yet is
   * skipped and named with the reason, rather than stopping the rest; the XML asks more of the data than
   * the PDF (office code, full seat address), so a return may come out as a PDF alone.
   */
  ipcMain.handle(
    IPC_CHANNELS.PODATKI_CIT_PLIKI,
    async (_, rok: number, ids: number[] | undefined, tryb: 'xml' | 'pdf' | 'oba' = 'pdf'): Promise<PodatkiCitPlikiResult> => {
      const only = ids && ids.length > 0 ? new Set(ids) : null;
      const rekordy = (await database.getPodatkiCit()).filter((p) => p.rok === rok && (!only || only.has(p.id)));
      const slownik = await citSlownik();
      const folder = podatkiRokFolder(rok, 'CIT-8') ?? uniquePath(app.getPath('downloads'), `CIT-8 ${rok}`);
      const who = await zebraniaWho();
      const pominiete: PodatkiCitPlikiResult['pominiete'] = [];
      let zapisane = 0;
      let plikow = 0;
      const zapisz = async (rek: PodatekCit, plik: string, tresc: Uint8Array | string) => {
        if (plikow === 0) fs.mkdirSync(folder, { recursive: true });
        const filePath = uniquePath(folder, plik);
        fs.writeFileSync(filePath, tresc);
        plikow += 1;
        await citZapiszPobranie(rek, path.basename(filePath), who);
      };
      for (const rek of rekordy) {
        const nazwa = rek.dane.nazwaPelna || rek.adresNazwa;
        const powody: string[] = [];
        let cos = false;
        if (tryb !== 'xml') {
          try {
            await zapisz(rek, citPlik(rek), await cit8Pdf({ rok, dane: rek.dane, slownik }));
            cos = true;
          } catch (error: unknown) {
            powody.push(errorTextIn(database, error));
          }
        }
        if (tryb !== 'pdf') {
          try {
            await zapisz(rek, citPlik(rek, '', 'xml'), cit8Xml({ rok, dane: rek.dane, slownik }));
            cos = true;
          } catch (error: unknown) {
            powody.push(errorTextIn(database, error));
          }
        }
        if (cos) zapisane += 1;
        if (powody.length > 0) pominiete.push({ nazwa, powod: powody.join(' ') });
      }
      log.info(`[CIT] ${zapisane}/${rekordy.length} returns of ${rok} (${tryb}, ${plikow} files) saved to ${folder}`);
      return { folder: plikow > 0 ? folder : '', zapisane, pominiete };
    },
  );

  // ---- Podpis kwalifikowany (karta Szafir przez PKCS#11) ----

  ipcMain.handle(IPC_CHANNELS.PODPIS_KARTA_STAN, async () => stanKarty(database.getSettings().podpisBiblioteka ?? ''));

  ipcMain.handle(IPC_CHANNELS.PODPIS_BIBLIOTEKA_WSKAZ, async () => {
    const result = await showOpenDialog(mainWindow!, {
      title: 'Biblioteka PKCS#11 karty do podpisu',
      // Szafir keeps it inside its .app bundle on macOS.
      properties: ['openFile', 'treatPackageAsDirectory'],
      filters: [
        process.platform === 'win32'
          ? { name: 'Biblioteka (DLL)', extensions: ['dll'] }
          : { name: 'Biblioteka', extensions: ['dylib', 'so'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    database.setSetting('podpisBiblioteka', result.filePaths[0]);
    return stanKarty(result.filePaths[0]);
  });

  ipcMain.handle(IPC_CHANNELS.PODPIS_BIBLIOTEKA_AUTO, async () => {
    database.setSetting('podpisBiblioteka', '');
    return stanKarty('');
  });

  // ---- Podpis kwalifikowany: any PDF or XML signed with the card ----

  ipcMain.handle(IPC_CHANNELS.PODPIS_PDF_WYBIERZ, async () => {
    const result = await showOpenDialog(mainWindow!, {
      title: 'Pliki PDF i XML do podpisania',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF, XML', extensions: ['pdf', 'xml'] }],
    });
    if (result.canceled) return [];
    return result.filePaths.map((p) => ({ fileName: path.basename(p), filePath: p }));
  });

  /** What the screen shows about a dropped file — and whether it can be signed at all. */
  ipcMain.handle(IPC_CHANNELS.PODPIS_PDF_ANALIZA, async (_, filePath: string): Promise<PodpisPdfAnaliza> => {
    try {
      return await analizujPlik(filePath, fs.readFileSync(filePath));
    } catch (error: unknown) {
      const brak = (error as NodeJS.ErrnoException).code === 'ENOENT';
      return {
        rozmiar: 0,
        strony: null,
        blokada: (brak
          ? new AppError('podpisFileMissing')
          : new AppError('podpisFileUnreadable', { detail: error instanceof Error ? error.message : String(error) })
        ).message,
      };
    }
  });

  /** "Przerwij" of a run: it stops after the file in hand. */
  let podpisPdfPrzerwane = false;
  ipcMain.handle(IPC_CHANNELS.PODPIS_PDF_PRZERWIJ, () => {
    podpisPdfPrzerwane = true;
    return true;
  });

  /**
   * The given PDFs and XMLs signed one by one under a single card login, each
   * into "<name> (podpisany).<ext>" next to its original (PAdES / XAdES). Files
   * the app cannot sign (already signed, encrypted, not UTF-8, unreadable) are
   * named with the reason before the card is touched. A card failure with
   * nothing signed yet rejects, so the window asks for the PIN again; later it
   * stops the run and returns the rest as unsigned. A run that reached the card goes to the history.
   */
  ipcMain.handle(
    IPC_CHANNELS.PODPIS_PDF_PODPISZ,
    async (event, filePaths: string[], wybor: PodpisWybor): Promise<PodpisPdfWynik> => {
      podpisPdfPrzerwane = false;
      const wynik = await podpiszPliki({
        biblioteka: database.getSettings().podpisBiblioteka ?? '',
        wybor,
        pliki: filePaths,
        postep: (zrobione, wszystkie, nazwa) => {
          if (!event.sender.isDestroyed()) event.sender.send('podpis:pdf-postep', { zrobione, wszystkie, nazwa });
        },
        czyPrzerwano: () => podpisPdfPrzerwane,
        wolnaSciezka: uniquePath,
      });
      log.info(
        `[PODPIS] ${wynik.podpisane.length}/${filePaths.length} files signed, ${wynik.pominiete.length} skipped` +
          (wynik.przerwano ? ` — stopped: ${wynik.przerwano}` : ''),
      );

      const pliki: PodpisHistoriaPlik[] = [
        ...wynik.podpisane.map((p): PodpisHistoriaPlik => ({ nazwa: p.nazwa, zrodlo: p.zrodlo, wynik: p.sciezka, status: 'podpisany' })),
        ...wynik.pominiete.map((p): PodpisHistoriaPlik => ({ nazwa: p.nazwa, zrodlo: p.zrodlo, wynik: '', status: 'pominiety', powod: p.powod })),
        ...wynik.niepodpisane.map((p): PodpisHistoriaPlik => ({ nazwa: p.nazwa, zrodlo: p.zrodlo, wynik: '', status: 'niepodpisany' })),
      ];
      // A run that never reached the card (every file held back) did nothing to record.
      if (wynik.podpis) {
        try {
          await database.addPodpisHistoria({
            signedBy: await zebraniaWho(),
            podpis: wynik.podpis,
            pliki,
            przerwano: wynik.przerwano,
          });
          archiwum.zglos({
            zrodlo: 'podpis',
            pliki: pliki.flatMap((p) => [
              { rola: 'zrodlo' as const, sciezka: p.zrodlo },
              ...(p.wynik ? [{ rola: 'podpisany' as const, sciezka: p.wynik }] : []),
            ]),
          });
        } catch (error: unknown) {
          log.warn('[PODPIS] run not recorded in history:', error instanceof Error ? error.message : error);
        }
      }
      return wynik;
    },
  );

  ipcMain.handle(IPC_CHANNELS.PODPIS_HISTORIA_GET, async () => {
    try {
      return await database.getPodpisHistoria();
    } catch (error: unknown) {
      log.error('[PODPIS] history read failed:', error instanceof Error ? error.message : String(error));
      return [];
    }
  });

  ipcMain.handle(IPC_CHANNELS.PODPIS_HISTORIA_CLEAR, async () => {
    await database.clearPodpisHistoria();
    void archiwum.usunZrodlo('podpis');
    return true;
  });

  ipcMain.handle(
    IPC_CHANNELS.SET_ZEBRANIE_WERSJA_NAZWA,
    async (_, id: number, nazwa: string) => {
      await database.setZebranieWersjaNazwa(id, nazwa, await zebraniaWho());
      return true;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.RECORD_ZEBRANIE_POBRANIE,
    async (_, wersjaId: number, materialId: string, pliki: string[]) => {
      try {
        await database.recordZebraniePobranie(
          wersjaId,
          materialId,
          Array.isArray(pliki) ? pliki.map(String) : [],
          await zebraniaWho(),
        );
        return true;
      } catch (error: unknown) {
        // A record of a download, not the download: the files are already there.
        log.error(
          '[ZEBRANIA] download record failed:',
          error instanceof Error ? error.message : String(error),
        );
        return false;
      }
    },
  );

  // Kalendarz (spotkania)
  ipcMain.handle(IPC_CHANNELS.GET_APP_USERS, async () => {
    try {
      return await database.getAppUsers();
    } catch (error: unknown) {
      // An empty picker is a far better failure than a dead modal: the meeting
      // can still be saved without participants.
      log.error(
        '[KALENDARZ] account list read failed:',
        error instanceof Error ? error.message : String(error),
      );
      return [];
    }
  });

  // Naming an account is an admin action available to any signed-in user: this
  // is a single small office sharing one database, and the alternative — a role
  // system — would be scaffolding around a list of five people.
  ipcMain.handle(
    IPC_CHANNELS.SET_APP_USER_NAME,
    async (_, id: string, firstName: string, lastName: string) => {
      await database.setAppUserName(id, firstName, lastName);
      return true;
    },
  );

  // Zadania (Kanban)
  ipcMain.handle(IPC_CHANNELS.GET_ZADANIA, async () => {
    return await database.getZadania();
  });

  ipcMain.handle(IPC_CHANNELS.ADD_ZADANIE, async (_, input: ZadanieInput) => {
    // Who filed the card comes from the session, never from the renderer.
    const session = await authService.getSession();
    return await database.addZadanie(input, session?.email ?? '');
  });

  ipcMain.handle(IPC_CHANNELS.UPDATE_ZADANIE, async (_, id: number, input: ZadanieInput) => {
    // Who changed it also comes from the session: the notifier uses it to skip
    // the changes the person made themselves.
    const session = await authService.getSession();
    return await database.updateZadanie(id, input, session?.email ?? '');
  });

  ipcMain.handle(IPC_CHANNELS.GET_ZADANIE, async (_, id: number) => {
    return await database.getZadanie(Number(id));
  });

  // A quick edit on the board: only the fields sent are written.
  ipcMain.handle(IPC_CHANNELS.PATCH_ZADANIE, async (_, id: number, patch: ZadaniePatch) => {
    const session = await authService.getSession();
    return await database.patchZadanie(Number(id), patch ?? {}, session?.email ?? '');
  });

  ipcMain.handle(
    IPC_CHANNELS.MOVE_ZADANIE,
    async (_, id: number, status: ZadanieStatus, orderedIds: number[]) => {
      const session = await authService.getSession();
      return await database.moveZadanie(
        id,
        status,
        Array.isArray(orderedIds) ? orderedIds.map(Number) : [],
        session?.email ?? '',
      );
    },
  );

  // Attachments. Picking and uploading are two calls so the renderer can show a
  // loader for the upload alone — the file dialog can stay open for minutes.
  // The path never crosses to the renderer and back: the pick hands out a token,
  // so the renderer cannot ask the main process to upload an arbitrary file.
  const pendingAttachmentPicks = new Map<string, string>();

  ipcMain.handle(IPC_CHANNELS.ZADANIA_PICK_ATTACHMENT, async () => {
    const result = await showOpenDialog(mainWindow!, { properties: ['openFile'] });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const checked = await checkAttachmentFile(filePath);
    if (!checked.ok) return { ok: false as const, error: checked.error };
    const token = randomUUID();
    pendingAttachmentPicks.set(token, filePath);
    return { ok: true as const, token, nazwa: path.basename(filePath), rozmiar: checked.size };
  });

  ipcMain.handle(
    IPC_CHANNELS.ZADANIA_UPLOAD_ATTACHMENT,
    async (
      _,
      token: string,
    ): Promise<
      { ok: true; zalacznik: ZadanieZalacznik } | { ok: false; error: AttachmentRefusal | 'failed' }
    > => {
      const filePath = pendingAttachmentPicks.get(token);
      pendingAttachmentPicks.delete(token);
      if (!filePath) return { ok: false, error: 'failed' };
      try {
        const session = await authService.getSession();
        return { ok: true, zalacznik: await uploadAttachment(filePath, session?.email ?? '') };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'too_large' || message === 'not_a_file' || message === 'unreadable') {
          return { ok: false, error: message };
        }
        log.error('[ZADANIA] attachment upload failed:', message);
        return { ok: false, error: 'failed' };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.ZADANIA_DOWNLOAD_ATTACHMENT,
    async (_, zalacznik: Pick<ZadanieZalacznik, 'sciezka' | 'nazwa'>) => {
      // Ask where to save BEFORE fetching: the dialog appears at once, and
      // cancelling costs no download.
      const result = await dialog.showSaveDialog(mainWindow!, {
        defaultPath: path.join(app.getPath('downloads'), path.basename(zalacznik.nazwa || 'zalacznik')),
      });
      if (result.canceled || !result.filePath) return null;
      try {
        await fs.promises.writeFile(result.filePath, await downloadAttachment(zalacznik.sciezka));
      } catch (error: unknown) {
        log.error(
          '[ZADANIA] attachment download failed:',
          error instanceof Error ? error.message : String(error),
        );
        throw error;
      }
      return result.filePath;
    },
  );

  // Every file of a card at once: one folder dialog instead of one save dialog
  // per file. One after another, so two files of the same name both land (the
  // second gets a suffix) instead of racing for the same path; a file that fails
  // is named in the result and the rest still come down.
  ipcMain.handle(
    IPC_CHANNELS.ZADANIA_DOWNLOAD_ALL_ATTACHMENTS,
    async (
      _,
      zalaczniki: Pick<ZadanieZalacznik, 'sciezka' | 'nazwa'>[],
    ): Promise<{ folder: string; saved: number; failed: string[] } | null> => {
      const list = Array.isArray(zalaczniki) ? zalaczniki : [];
      if (list.length === 0) return null;
      const result = await showOpenDialog(mainWindow!, {
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      const folder = result.filePaths[0];
      let saved = 0;
      const failed: string[] = [];
      for (const z of list) {
        const nazwa = path.basename(String(z?.nazwa || 'zalacznik'));
        try {
          const bytes = await downloadAttachment(String(z?.sciezka));
          await fs.promises.writeFile(uniquePath(folder, nazwa), bytes);
          saved++;
        } catch (error: unknown) {
          log.error(
            `[ZADANIA] attachment download failed (${nazwa}):`,
            error instanceof Error ? error.message : String(error),
          );
          failed.push(nazwa);
        }
      }
      return { folder, saved, failed };
    },
  );

  // An image attachment shown in place (a thumbnail, the viewer). Never throws:
  // a board opened offline asks for every visible picture at once, and each one
  // that cannot come down just stays a plain file — no error dialog per picture.
  ipcMain.handle(
    IPC_CHANNELS.ZADANIA_ATTACHMENT_IMAGE,
    async (_, sciezka: string): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> => {
      const key = String(sciezka);
      if (!imageMimeType(key)) return { ok: false };
      try {
        return { ok: true, bytes: new Uint8Array(await downloadAttachment(key)) };
      } catch (error: unknown) {
        log.warn(
          '[ZADANIA] attachment image could not be fetched:',
          error instanceof Error ? error.message : String(error),
        );
        return { ok: false };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.ZADANIA_ATTACHMENT_THUMB,
    async (_, sciezka: string): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> => {
      try {
        const bytes = await readThumbnail(String(sciezka));
        return bytes ? { ok: true, bytes: new Uint8Array(bytes) } : { ok: false };
      } catch {
        // Offline or the like: the renderer falls back to the picture itself.
        return { ok: false };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.ZADANIA_STORE_ATTACHMENT_THUMB,
    async (_, sciezka: string, bytes: Uint8Array): Promise<boolean> => {
      if (!ArrayBuffer.isView(bytes)) return false;
      return storeThumbnail(String(sciezka), Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    },
  );

  ipcMain.handle(IPC_CHANNELS.ZADANIA_DISCARD_ATTACHMENTS, async (_, paths: string[]) => {
    await database.discardZadanieZalaczniki(Array.isArray(paths) ? paths.map(String) : []);
    return true;
  });

  // Comments on a task. The author comes from the session, as it does for a card:
  // the notifier skips a person's own comments by it, and delete is scoped to it.
  ipcMain.handle(IPC_CHANNELS.GET_ZADANIE_KOMENTARZE, async (_, zadanieId: number) => {
    return await database.getZadanieKomentarze(zadanieId);
  });

  // Notes pinned to the board. The author comes from the session, as for comments.
  ipcMain.handle(IPC_CHANNELS.GET_ZADANIA_NOTATKI, async () => {
    return await database.getZadaniaNotatki();
  });

  ipcMain.handle(IPC_CHANNELS.ADD_ZADANIE_NOTATKA, async (_, tresc: string) => {
    const session = await authService.getSession();
    return await database.addZadanieNotatka(String(tresc ?? ''), session?.email ?? '');
  });

  ipcMain.handle(IPC_CHANNELS.UPDATE_ZADANIE_NOTATKA, async (_, id: number, tresc: string) => {
    const session = await authService.getSession();
    if (!session?.email) return false;
    await database.updateZadanieNotatka(id, String(tresc ?? ''), session.email);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_ZADANIE_NOTATKA, async (_, id: number) => {
    const session = await authService.getSession();
    if (!session?.email) return false;
    await database.deleteZadanieNotatka(id, session.email);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.GET_ZADANIA_KOMENTARZE_PODSUMOWANIE, async () => {
    return await database.getZadaniaKomentarzePodsumowanie();
  });

  ipcMain.handle(IPC_CHANNELS.ADD_ZADANIE_KOMENTARZ, async (_, input: ZadanieKomentarzInput) => {
    const session = await authService.getSession();
    return await database.addZadanieKomentarz(input, session?.email ?? '');
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_ZADANIE_KOMENTARZ, async (_, id: number) => {
    const session = await authService.getSession();
    if (!session?.email) return false;
    await database.deleteZadanieKomentarz(id, session.email);
    return true;
  });

  // The chat. The author comes from the session, and delete is scoped to it; which
  // conversations the person sees is decided by the database (czat.sql).
  ipcMain.handle(IPC_CHANNELS.CZAT_ROZMOWY, async () => {
    return lampka ? await lampka.rozmowyDlaOkna() : await database.getCzatRozmowy();
  });

  ipcMain.handle(IPC_CHANNELS.CZAT_WIADOMOSCI, async (_, zakres: CzatZakres) => {
    return await database.getCzatWiadomosci(zakres);
  });

  ipcMain.handle(IPC_CHANNELS.CZAT_PRZECZYTANO, async (_, rozmowaId: number, id: number) => {
    await database.setCzatPrzeczytano(rozmowaId, id);
    lampka?.przeczytano(rozmowaId, id);
  });

  ipcMain.handle(IPC_CHANNELS.CZAT_ODCZYTY, async (_, rozmowaId: number) => {
    return await database.getCzatOdczyty(rozmowaId);
  });

  ipcMain.handle(IPC_CHANNELS.CZAT_OBECNI, async () => {
    return await database.getCzatObecni();
  });

  ipcMain.handle(IPC_CHANNELS.CZAT_Z_OSOBA, async (_, email: string) => {
    return await database.getCzatZOsoba(email);
  });

  ipcMain.handle(IPC_CHANNELS.CZAT_GRUPA, async (_, input: CzatGrupaInput) => {
    return await database.saveCzatGrupa(input);
  });

  ipcMain.handle(IPC_CHANNELS.CZAT_OPUSC, async (_, id: number) => {
    await database.opuscCzatGrupe(id);
  });

  ipcMain.handle(
    IPC_CHANNELS.CZAT_WYSLIJ,
    async (_, rozmowaId: number, tresc: string, mentions: string[], pliki: CzatPlik[]) => {
      const session = await authService.getSession();
      // The bytes come from the renderer, which read the files the person chose:
      // no path crosses over, so nothing else on the disk can be asked for.
      return await database.addCzatWiadomosc(
        Number(rozmowaId),
        String(tresc ?? ''),
        mentions ?? [],
        session?.email ?? '',
        (Array.isArray(pliki) ? pliki : [])
          .filter((p) => ArrayBuffer.isView(p?.bytes))
          .map((p) => ({ nazwa: String(p.nazwa ?? ''), bytes: p.bytes })),
      );
    },
  );

  ipcMain.handle(IPC_CHANNELS.CZAT_USUN, async (_, id: number) => {
    const session = await authService.getSession();
    await database.deleteCzatWiadomosc(id, session?.email ?? '');
  });

  ipcMain.handle(IPC_CHANNELS.DELETE_ZADANIE, async (_, id: number) => {
    await database.deleteZadanie(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ARCHIVE_ZADANIE, async (_, id: number, archived: boolean) => {
    const session = await authService.getSession();
    return await database.setZadanieArchived(Number(id), archived === true, session?.email ?? '');
  });

  ipcMain.handle(IPC_CHANNELS.SET_APP_USER_COLOR, async (_, id: string, color: string | null) => {
    await database.setAppUserColor(id, color);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.GET_SPOTKANIA_TYPY, async () => {
    return await database.getSpotkaniaTypy();
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_SPOTKANIE_TYP,
    async (_, nazwa: string, kolor: string, opis: string, dniNaDokumenty?: number | null) => {
      return await database.addSpotkanieTyp(nazwa, kolor, opis ?? '', dniNaDokumenty ?? null);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_SPOTKANIE_TYP,
    async (
      _,
      id: number,
      nazwa: string,
      kolor: string,
      opis: string,
      dniNaDokumenty?: number | null,
    ) => {
      await database.updateSpotkanieTyp(id, nazwa, kolor, opis ?? '', dniNaDokumenty ?? null);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_SPOTKANIE_TYP, async (_, id: number) => {
    await database.deleteSpotkanieTyp(id);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.GET_SPOTKANIA, async () => {
    return await database.getSpotkania();
  });

  ipcMain.handle(IPC_CHANNELS.GET_SPOTKANIE, async (_, id: number) => {
    return await database.getSpotkanie(id);
  });

  ipcMain.handle(IPC_CHANNELS.DATA_CACHE_INVALIDATE, async () => {
    database.invalidateAllCaches();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ARCHIWUM_STAN, async () => archiwum.stan());
  ipcMain.handle(IPC_CHANNELS.ARCHIWUM_POBIERANIE_ANULUJ, async (_, id: string) => {
    if (typeof id === 'string') archiwum.anulujPobieranie(id);
    return true;
  });

  /**
   * The month as a PDF in Downloads. The meetings are read again here rather
   * than taken from the renderer, so the file shows what is saved; the request
   * only says which of them the filters on screen let through.
   */
  ipcMain.handle(IPC_CHANNELS.KALENDARZ_PDF_EXPORT, async (_, request: KalendarzPdfRequest) => {
    const problem = kalendarzOkresProblem(request?.okresOd, request?.okresDo);
    if (problem) {
      if (problem === 'za-dlugi') throw new AppError('kalendarzPeriodTooLong', { max: KALENDARZ_PDF_MAX_MIESIECY });
      throw new AppError(problem === 'format' ? 'kalendarzPeriodInvalid' : 'kalendarzPeriodReversed');
    }
    const [spotkania, typy, lokalizacje, session] = await Promise.all([
      database.getSpotkania(),
      database.getSpotkaniaTypy(),
      database.getSpotkaniaLokalizacje(),
      authService.getSession().catch(() => null),
    ]);
    const filePath = uniquePath(app.getPath('downloads'), kalendarzPdfName(request.okresOd, request.okresDo));
    await kalendarzPdf({ request, spotkania, typy, lokalizacje, autor: session?.email ?? '' }, filePath);
    return { filePath };
  });

  ipcMain.handle(IPC_CHANNELS.ADD_SPOTKANIE, async (_, input: SpotkanieInput) => {
    // Who created it comes from the session, never from the renderer — it is a
    // record of who did something, not a field anyone gets to fill in.
    const session = await authService.getSession();
    return await database.addSpotkanie(input, session?.email ?? '');
  });

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_SPOTKANIE,
    async (_, id: number, input: SpotkanieInput, expectedUpdatedAt?: string | null) => {
      // Who moved the date comes from the session, never from the renderer —
      // it is a record of who did something, not a field anyone gets to fill in.
      const session = await authService.getSession();
      return await database.updateSpotkanie(id, input, session?.email ?? '', expectedUpdatedAt ?? null);
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_SPOTKANIE, async (_, id: number) => {
    await database.deleteSpotkanie(id);
    return true;
  });

  // "I have seen that this moved." Same rule: the acknowledger is the session.
  ipcMain.handle(IPC_CHANNELS.ACK_SPOTKANIE_TERMIN, async (_, id: number) => {
    const session = await authService.getSession();
    await database.ackSpotkanieTermin(id, session?.email ?? '');
    return true;
  });

  ipcMain.handle(
    IPC_CHANNELS.SET_SPOTKANIE_TERMIN_STATUS,
    async (_, id: number, status: SpotkanieTerminStatus) => {
      await database.setSpotkanieTerminStatus(id, status);
      return true;
    },
  );

  // Who moved it is the session, never the renderer — the notifier relies on it.
  ipcMain.handle(
    IPC_CHANNELS.SET_SPOTKANIE_MATERIALY,
    async (_, id: number, status: SpotkanieMaterialyStatus) => {
      const session = await authService.getSession();
      await database.setSpotkanieMaterialy(id, status, session?.email ?? '');
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.GET_SPOTKANIA_MAILINGI, async () => {
    try {
      return await database.getSpotkaniaMailingi();
    } catch (error: unknown) {
      // A meeting without its send list is still a usable meeting; a dead view
      // is not. Same call as the account list above.
      log.error(
        '[KALENDARZ] mailing list read failed:',
        error instanceof Error ? error.message : String(error),
      );
      return [];
    }
  });

  /* ----------------- Księgowania: priorities and notes ----------------- */
  // Who flagged / wrote / resolved comes from the session, never from the
  // renderer — it is a record of who did something, not a field to fill in.

  const sessionEmail = async (): Promise<string> => {
    try {
      return (await authService.getSession())?.email ?? '';
    } catch {
      return ''; // a signature only — never block the work over it
    }
  };

  ipcMain.handle(IPC_CHANNELS.GET_KS_PRIORYTETY, async () => database.getKsiegowaniaPriorytety());

  // Who posts which community in which month. The read fails soft: until
  // supabase/ksiegowania-przypisania.sql is run the dashboard simply has none.
  ipcMain.handle(IPC_CHANNELS.GET_KS_PRZYPISANIA, async () => {
    try {
      return await database.getKsiegowaniaPrzypisania();
    } catch (error: unknown) {
      log.error('[KSIEGOWANIA] assignments read failed:', getErrorMessage(error));
      return [];
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.SET_KS_PRZYPISANIE,
    async (_, monthKey: string, adresId: number | null, adresNazwa: string, email: string | null) =>
      database.setKsiegowaniePrzypisanie(monthKey, adresId, adresNazwa, email, await sessionEmail()),
  );

  // Communities with nothing to post in a month. A failed read is the view's to
  // handle: its first load shows none (the migration not run yet), and a re-read
  // after a write keeps what is on screen instead of wiping every mark.
  ipcMain.handle(IPC_CHANNELS.GET_KS_NIEKSIEGOWALNE, async () => database.getKsiegowaniaNieksiegowalne());

  ipcMain.handle(
    IPC_CHANNELS.ADD_KS_NIEKSIEGOWALNE,
    async (_, monthKey: string, adresId: number | null, adresNazwa: string) =>
      database.addKsiegowanieNieksiegowalne(monthKey, adresId, adresNazwa, await sessionEmail()),
  );

  ipcMain.handle(IPC_CHANNELS.REMOVE_KS_NIEKSIEGOWALNE, async (_, monthKey: string, adresNazwa: string) =>
    database.removeKsiegowanieNieksiegowalne(monthKey, adresNazwa),
  );

  // The booking audit's PDFs: listed, opened in the preview, marked done, assigned.
  ipcMain.handle(IPC_CHANNELS.GET_KS_KONTROLE, async () => database.getKsiegowaniaKontroleStan());

  ipcMain.handle(IPC_CHANNELS.SET_KS_KONTROLA_DONE, async (_, id: number, done: boolean) =>
    database.setKsiegowanieKontrolaDone(Number(id), done === true, await sessionEmail()),
  );

  ipcMain.handle(IPC_CHANNELS.SET_KS_KONTROLA_OSOBA, async (_, id: number, email: string | null) =>
    database.setKsiegowanieKontrolaOsoba(Number(id), email),
  );

  ipcMain.handle(IPC_CHANNELS.PREVIEW_KS_KONTROLA, async (_, id: number) => {
    const kontrola = await database.getKsiegowanieKontrola(Number(id));
    if (!kontrola) throw new AppError('ksKontrolaNieMa');
    const copy = checkOpenablePath(await localDokumentCopy(kontrola.obiekt, KONTROLE_BUCKET));
    if (!copy) return false;
    return showPreview(copy, kontrola.nazwa);
  });

  ipcMain.handle(IPC_CHANNELS.PREVIEW_KS_SCIAGAWKA, async () => {
    const copy = checkOpenablePath(await sciagawkaCopy());
    return copy ? showPreview(copy, 'Ściągawka.pdf') : false;
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_KS_PRIORYTET,
    async (_, monthKey: string, adresId: number | null, adresNazwa: string, notatka: string) =>
      database.addKsiegowaniePriorytet(monthKey, adresId, adresNazwa, notatka ?? '', await sessionEmail()),
  );

  ipcMain.handle(
    IPC_CHANNELS.SET_KS_PRIORYTET_NOTATKA,
    async (_, id: number, notatka: string, mentions: string[]) => {
      await database.setKsiegowaniePriorytetNotatka(id, notatka ?? '', mentions ?? [], await sessionEmail());
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.REMOVE_KS_PRIORYTET, async (_, id: number) => {
    await database.removeKsiegowaniePriorytet(id);
    return true;
  });

  ipcMain.handle(
    IPC_CHANNELS.REORDER_KS_PRIORYTETY,
    async (_, monthKey: string, orderedIds: number[]) => {
      const ids = (Array.isArray(orderedIds) ? orderedIds : []).filter(
        (id): id is number => typeof id === 'number' && Number.isFinite(id),
      );
      await database.reorderKsiegowaniaPriorytety(monthKey, ids);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.GET_KS_UWAGI, async () => {
    try {
      return await database.getKsiegowaniaUwagi();
    } catch (error: unknown) {
      // The Converter asks on every drop: a missing note list (the migration not
      // run yet, a network blip) must not stop anyone converting.
      log.error(
        '[KSIEGOWANIA] notes read failed:',
        error instanceof Error ? error.message : String(error),
      );
      return [];
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_KS_UWAGA,
    async (_, adresId: number | null, adresNazwa: string, tresc: string, mentions: string[]) =>
      database.addKsiegowanieUwaga(adresId, adresNazwa, tresc, mentions ?? [], await sessionEmail()),
  );

  ipcMain.handle(IPC_CHANNELS.UPDATE_KS_UWAGA, async (_, id: number, tresc: string, mentions: string[]) => {
    await database.updateKsiegowanieUwaga(id, tresc, mentions ?? []);
    return true;
  });

  ipcMain.handle(
    IPC_CHANNELS.SET_KS_UWAGA_RESOLVED,
    async (_, id: number, resolved: boolean) => {
      await database.setKsiegowanieUwagaResolved(id, resolved === true, await sessionEmail());
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_KS_UWAGA, async (_, id: number) => {
    await database.deleteKsiegowanieUwaga(id);
    return true;
  });

  /* ------------- Księgowania: "Znajdź pliki księgowe" (folder scan) ------------- */

  // Statements pinned before their header facts (period, balances) were read:
  // read them from the statements folder, else from the statement's cloud
  // copy — only the very file pinned (same hash), under the name the bank gave
  // it. Once per row per session; the next load shows the result.
  const backfillPlikFacts = async (pliki: KsiegowaniePlik[]): Promise<void> => {
    if (!database.statementFactsStored('pliki')) return;
    const root = (database.getSetting('statementsFolder') || '').trim();
    const rootHere = !!root && fs.existsSync(root);
    const todo = pliki.filter(
      (p) =>
        p.kind === 'statement' && p.status === 'ok' && !p.statementFacts && !!p.converterId && !cloudFactsTried.has(`p:${p.id}`),
    );
    // Claimed before the first wait: a dashboard reload meanwhile must not start a second pass.
    for (const plik of todo) cloudFactsTried.add(`p:${plik.id}`);
    let filled = 0;
    for (const plik of todo) {
      const bankName = plik.originalName ?? plik.fileName;
      try {
        const absPath = rootHere && isSafeScanRelPath(plik.relPath) ? path.join(root, ...plik.relPath.split('/')) : null;
        const facts =
          absPath && fs.existsSync(absPath) && (await sha1(absPath)) === plik.fileHash
            ? statementFactsToStore(plik.converterId!, absPath, bankName)
            : await factsFromCloudCopy([kluczSkanu(plik.relPath)], plik.fileHash, plik.converterId!, bankName);
        if (!facts) continue;
        await database.setKsiegowaniePlikFacts(plik.id, facts);
        filled++;
      } catch (error: unknown) {
        log.warn(`[KSIEGOWANIA] statement ${plik.id} header not read:`, getErrorMessage(error));
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
    if (filled > 0) log.info(`[KSIEGOWANIA] pinned statements filled in: ${filled} statement header(s)`);
  };

  ipcMain.handle(IPC_CHANNELS.GET_KS_PLIKI, async () => {
    try {
      const pliki = await database.getKsiegowaniaPliki();
      void backfillPlikFacts(pliki).catch((error: unknown) =>
        log.warn('[KSIEGOWANIA] statement header backfill failed:', getErrorMessage(error)),
      );
      return pliki;
    } catch (error: unknown) {
      // The dashboard reads this on every load: a missing table (the migration
      // not run yet) must only hide the scan's filters, not the dashboard.
      log.error('[KSIEGOWANIA] files read failed:', error instanceof Error ? error.message : String(error));
      return [];
    }
  });

  // One scan at a time: a second click while the first is reading the folder
  // would pin the same files twice.
  let scanRunning = false;

  /** The database as the scan uses it, with every file it pins also sent to the cloud. */
  const archivingScanStore = (root: string): ScanStore => ({
    addKsiegowaniePlik: async (draft) => {
      const plik = await database.addKsiegowaniePlik(draft);
      archiwum.zglosSkan(root, plik);
      return plik;
    },
    replaceKsiegowaniePlik: async (id, draft) => {
      const plik = await database.replaceKsiegowaniePlik(id, draft);
      archiwum.zglosSkan(root, plik);
      return plik;
    },
    setKsiegowaniePlikIgnored: (id, hashes) => database.setKsiegowaniePlikIgnored(id, hashes),
  });

  ipcMain.handle(IPC_CHANNELS.SCAN_KS_PLIKI, async (event, monthKey: string) => {
    if (!/^\d{4}-\d{2}$/.test(monthKey ?? '')) return { success: false, error: 'invalid-month' };
    const root = (database.getSetting('statementsFolder') || '').trim();
    if (!root) return { success: false, error: 'no-folder' };
    if (!fs.existsSync(root)) return { success: false, error: 'folder-missing', folder: root };
    if (scanRunning) return { success: false, error: 'busy' };
    scanRunning = true;
    try {
      await authService.requireSession();
      const [adresy, banks, kontoTypy, history, existing] = await Promise.all([
        database.getAllAdresy(),
        database.getAllBanks(),
        database.getKontoTypy(),
        // Converted / ticked is the dashboard's state, not the history log's.
        database.getKsiegowaniaKonwersje(),
        database.getKsiegowaniaPliki(monthKey),
      ]);
      const report = await scanStatementsFolder(
        {
          root,
          monthKey,
          adresy,
          banks: banks.filter((b) => !!b.converterId),
          kontoTypy,
          history,
          existing,
          scannedBy: await sessionEmail(),
          onProgress: (p) => {
            if (!event.sender.isDestroyed()) event.sender.send('ksiegowania:scan-progress', p);
          },
        },
        archivingScanStore(root),
      );
      log.info(
        `[KSIEGOWANIA] scan ${monthKey}: examined ${report.examined}, added ${report.added.length}, ` +
          `conflicts ${report.conflicts.length}, errors ${report.errors.length}, unrecognized ${report.unrecognized.length}`,
      );
      return { success: true, report };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[KSIEGOWANIA] scan failed:', message);
      return { success: false, error: message };
    } finally {
      scanRunning = false;
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.RESOLVE_KS_SCAN,
    async (_, decisions: { id: string; decision: ScanDecision }[]) => {
      const root = (database.getSetting('statementsFolder') || '').trim();
      const valid = (Array.isArray(decisions) ? decisions : []).filter(
        (d) => typeof d?.id === 'string' && ['replace', 'keep', 'add'].includes(d?.decision),
      );
      return resolveScanConflicts(root, valid, archivingScanStore(root));
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_KS_PLIK, async (_, id: number) => {
    await database.deleteKsiegowaniePlik(id);
    return true;
  });

  // A PDF's preview from the scan report — so a file the scan could not place
  // can be read without leaving the dialog.
  ipcMain.handle(IPC_CHANNELS.PREVIEW_PDF, async (_, requestedPath: string) => {
    const filePath = checkOpenablePath(requestedPath, { networkRoots: configuredFolders() });
    if (!filePath || !/\.pdf$/i.test(filePath)) return false;
    if (!fs.statSync(filePath, { throwIfNoEntry: false })?.isFile()) return false;
    return showPreview(filePath, path.basename(filePath));
  });

  /* ---------------- Adresy — documents (resolutions electing a board) ---------------- */

  ipcMain.handle(IPC_CHANNELS.ADRESY_DOKUMENTY_GET, async () => database.getAdresyDokumentyStan());

  // Picking and uploading are two calls, as in Zadania: the dialog can stay open
  // for minutes, and the path never comes back from the renderer — a token does.
  const pendingDokumentPicks = new Map<string, string>();

  ipcMain.handle(IPC_CHANNELS.ADRESY_DOKUMENT_PICK, async () => {
    const result = await showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      filters: [{ name: 'PDF, JPG, PNG', extensions: ['pdf', 'jpg', 'jpeg', 'png'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const checked = await checkDokumentFile(filePath);
    if (!checked.ok) return { ok: false as const, error: checked.error };
    const token = randomUUID();
    pendingDokumentPicks.set(token, filePath);
    return { ok: true as const, token, nazwa: path.basename(filePath), rozmiar: checked.size };
  });

  ipcMain.handle(
    IPC_CHANNELS.ADRESY_DOKUMENT_ADD,
    async (
      _,
      token: string,
      adresId: number,
      opis: unknown,
    ): Promise<{ ok: true; dokument: AdresDokument } | { ok: false; error: AdresDokumentOdmowa | 'failed' }> => {
      const filePath = pendingDokumentPicks.get(String(token));
      pendingDokumentPicks.delete(String(token));
      if (!filePath || !Number.isInteger(adresId)) return { ok: false, error: 'failed' };
      let obiekt: string | null = null;
      try {
        const session = await authService.getSession();
        const sent = await uploadDokument(filePath);
        obiekt = sent.obiekt;
        const o = (opis ?? {}) as { numer?: unknown; dataDokumentu?: unknown };
        const dokument = await database.addAdresDokument({
          adresId,
          rodzaj: 'uchwala_zarzad',
          nazwa: sent.nazwa,
          numer: String(o.numer ?? ''),
          dataDokumentu: o.dataDokumentu == null ? null : String(o.dataDokumentu),
          obiekt: sent.obiekt,
          rozmiar: sent.rozmiar,
          dodanyBy: session?.email ?? '',
        });
        return { ok: true, dokument };
      } catch (error: unknown) {
        // The file went up but its row did not: it would be a file nobody lists.
        if (obiekt) void removeDokumenty([obiekt]);
        const message = error instanceof Error ? error.message : String(error);
        if (['too_large', 'not_a_file', 'unreadable', 'wrong_type'].includes(message)) {
          return { ok: false, error: message as AdresDokumentOdmowa };
        }
        // A refusal worth its own words (the community is gone) reaches the renderer as one.
        if (error instanceof AppError) throw error;
        log.error('[ADRESY] document upload failed:', message);
        return { ok: false, error: 'failed' };
      }
    },
  );

  ipcMain.handle(IPC_CHANNELS.ADRESY_DOKUMENT_UPDATE, async (_, id: number, opis: unknown) =>
    database.updateAdresDokumentOpis(Number(id), opis),
  );

  ipcMain.handle(IPC_CHANNELS.ADRESY_DOKUMENT_DELETE, async (_, id: number) => {
    const obiekt = await database.deleteAdresDokument(Number(id));
    if (obiekt) void removeDokumenty([obiekt]);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.ADRESY_DOKUMENT_PREVIEW, async (_, id: number) => {
    const dokument = await database.getAdresDokument(Number(id));
    if (!dokument) throw new AppError('adresDokumentNieMa');
    const copy = checkOpenablePath(await localDokumentCopy(dokument.obiekt));
    if (!copy) return false;
    return showPreview(copy, dokument.nazwa);
  });

  ipcMain.handle(IPC_CHANNELS.ADRESY_DOKUMENT_DOWNLOAD, async (_, id: number) => {
    const dokument = await database.getAdresDokument(Number(id));
    if (!dokument) throw new AppError('adresDokumentNieMa');
    // Where to, before fetching: the dialog comes at once, and a cancel costs no download.
    const result = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: path.join(app.getPath('downloads'), safeFileName(dokument.nazwa, 'uchwala.pdf')),
    });
    if (result.canceled || !result.filePath) return null;
    await fs.promises.writeFile(result.filePath, await downloadDokument(dokument.obiekt));
    return result.filePath;
  });

  // "Zgłoś złe rozpoznanie" on the review screen → a task with the case collected.
  registerRecognitionReportHandlers({
    database,
    who: async () => (await authService.getSession())?.email ?? '',
    statementPath: (inputPath) =>
      fs.existsSync(inputPath) ? inputPath : cloudStatementCopies.get(inputPath) ?? inputPath,
  });

  /* ------------------------------ Przeglądy ------------------------------ */

  registerPrzegladyHandlers({
    getMainWindow: () => mainWindow,
    database,
    who: zebraniaWho,
    sprawdzSciezke: (sciezka) => checkOpenablePath(sciezka),
    pokaz: showPreview,
  });

  /* ------------------------- Meeting locations ------------------------- */

  ipcMain.handle(IPC_CHANNELS.GET_SPOTKANIA_LOKALIZACJE, async () => {
    return await database.getSpotkaniaLokalizacje();
  });

  ipcMain.handle(
    IPC_CHANNELS.ADD_SPOTKANIE_LOKALIZACJA,
    async (_, nazwa: string, adres: string, opis: string) => {
      return await database.addSpotkanieLokalizacja(nazwa, adres, opis);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.UPDATE_SPOTKANIE_LOKALIZACJA,
    async (_, id: number, nazwa: string, adres: string, opis: string) => {
      await database.updateSpotkanieLokalizacja(id, nazwa, adres, opis);
      return true;
    },
  );

  ipcMain.handle(IPC_CHANNELS.DELETE_SPOTKANIE_LOKALIZACJA, async (_, id: number) => {
    await database.deleteSpotkanieLokalizacja(id);
    return true;
  });

  // Auth (Supabase)
  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_IN, async (_, email: string, password: string) => {
    const result = await authService.signIn(email, password);
    if (result.ok) {
      // A session is required to read app_config — retry the cloud AI key now.
      void loadCloudAIKey();
      void lampka?.odswiez();
    }
    return result;
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_SIGN_OUT, async () => {
    await authService.signOut();
    void lampka?.odswiez();
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_GET_SESSION, async () => {
    return authService.getSession();
  });

  // Asked by the login screen when it opens with no session: was the user
  // logged out by an expiry (worth explaining) or by their own click?
  ipcMain.handle(IPC_CHANNELS.AUTH_CONSUME_EXPIRY_NOTICE, () => {
    return consumeSessionExpiryNotice();
  });
}

function setupAutoUpdater() {
  // Configure logging to file
  log.transports.file.level = 'debug';
  autoUpdater.logger = log;
  
  // Configure auto-updater for manual download only
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false; // User will install manually

  // Never install an older version than the running one: a downgrade offered by
  // the feed would bring back fixed vulnerabilities. (The former
  // ELECTRON_UPDATER_ALLOW_UNVERIFIED variable did not exist in electron-updater,
  // and forceDevUpdateConfig only matters unpackaged, where no check runs.)
  autoUpdater.allowDowngrade = false;

  log.info('=== Auto-updater configuration ===');
  log.info('App version:', app.getVersion());
  log.info('Is packaged:', app.isPackaged);
  log.info('Platform:', process.platform);
  log.info('Arch:', process.arch);
  log.info('Feed URL:', 'https://github.com/wikunia-pura/statement_converter');
  log.info('Log file location:', log.transports.file.getFile().path);

  // Check for updates on app start (only in production)
  if (app.isPackaged) {
    log.info('App is packaged, will check for updates in 3 seconds');
    // …and every hour after that, for as long as the app stays open. The
    // renderer's own dialog reports the result, so this uses the plain check
    // rather than checkForUpdatesAndNotify() and its hourly OS notification.
    setInterval(() => {
      if (updateDownloadStarted) {
        log.info('[UPDATE] Hourly check skipped — download already under way');
        return;
      }
      log.info('[UPDATE] Hourly check for a new version');
      autoUpdater.checkForUpdates().catch((err) => {
        log.error('[UPDATE] Hourly check failed:', err);
      });
    }, UPDATE_CHECK_INTERVAL_MS);
    setTimeout(() => {
      log.info('Starting auto-update check...');
      // macOS: niepodpisana aplikacja — używamy tylko checkForUpdates (bez Notify),
      // żeby uniknąć systemowej notyfikacji "kliknij aby zainstalować", która i tak by
      // odpaliła nieobsługiwany flow downloadUpdate. Renderer pokaże własny dialog.
      if (process.platform === 'darwin') {
        autoUpdater.checkForUpdates().catch((err) => {
          log.error('macOS startup update check failed:', err);
        });
      } else {
        // The failure itself reaches the window through the 'error' event below;
        // this only keeps the rejection from going unhandled.
        autoUpdater.checkForUpdatesAndNotify().catch((err) => {
          log.error('Startup update check failed:', err);
        });
      }
    }, 3000);
  } else {
    log.info('App is not packaged, skipping auto-update check');
  }

  // Listen for update events
  autoUpdater.on('checking-for-update', () => {
    log.info('=== Checking for updates ===');
    log.info('Current version:', app.getVersion());
  });

  autoUpdater.on('update-available', (info) => {
    log.info('=== Update available ===');
    log.info('New version:', info.version);
    log.info('Release date:', info.releaseDate);
    log.info('Download URL:', info.path || 'N/A');
    log.info('Full info:', JSON.stringify(info, null, 2));
    pendingUpdate = { version: info.version, releaseDate: info.releaseDate };
    if (mainWindow) {
      // The update dialog blocks all work and is a modal of the page, which a preview would cover.
      closePreview();
      mainWindow.webContents.send('update-available', info);
    }
  });

  autoUpdater.on('update-not-available', (info) => {
    log.info('=== Update not available ===');
    log.info('Current version is the latest:', info.version);
    pendingUpdate = null;
    // The server answered again: the footer drops its "can't reach updates" note.
    if (mainWindow) {
      mainWindow.webContents.send('update-not-available', info);
    }
  });

  autoUpdater.on('download-progress', (progressObj) => {
    log.info('Download progress:', Math.round(progressObj.percent) + '%', 
      'Speed:', Math.round(progressObj.bytesPerSecond / 1024) + ' KB/s');
    if (mainWindow) {
      mainWindow.webContents.send('download-progress', progressObj);
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    updateDownloadStarted = true;
    log.info('=== Update downloaded successfully ===');
    log.info('Version:', info.version);
    const downloadsFolder = app.getPath('downloads');
    log.info('Downloads folder:', downloadsFolder);
    log.info('Platform:', process.platform);
    if (mainWindow) {
      mainWindow.webContents.send('update-downloaded', {
        ...info,
        downloadPath: downloadsFolder,
        platform: process.platform
      });
    }
    // The update gate waits on this: install and start again on the new version.
    log.info('Will quit and install in 2 seconds');
    setTimeout(() => {
      log.info('Quitting and installing update now...');
      // Don't let the exit-time backup preventDefault this quit — the updater
      // relaunches the app and the startup backup covers the gap.
      backupOnExitDone = true;
      autoUpdater.quitAndInstall();
    }, 2000); // krótka pauza na wyświetlenie info
  });

  autoUpdater.on('error', (err) => {
    // Read before the reset below: a download the person started that fails is
    // reported to them even when the cause is only the server timing out.
    const phase: UpdateErrorEvent['phase'] = updateDownloadStarted ? 'download' : 'check';
    // A failed download must not mute the hourly reminder for the rest of the day.
    updateDownloadStarted = false;
    // The update cannot be had right now, so the app stops blocking work until
    // a check finds it again (the window does the same on this event).
    pendingUpdate = null;
    log.error('=== Update error ===');
    log.error('Error message:', err.message);
    log.error('Error stack:', err.stack);
    log.error('Error details:', JSON.stringify(err, null, 2));
    log.error('Platform:', process.platform);
    log.error('App version:', app.getVersion());
    const event: UpdateErrorEvent = { message: err.message, phase, transient: isTransientUpdateError(err) };
    log.error('Classified as:', `${event.phase}, ${event.transient ? 'transient' : 'not transient'}`);
    if (mainWindow) {
      mainWindow.webContents.send('update-error', event);
    }
  });
}

/**
 * Tell the renderer the moment the Supabase session stops being usable.
 *
 * Until this existed, a dead session was invisible: the sidebar still showed
 * "Wyloguj (email)", while every cloud read came back empty and surfaced as a
 * nonsense data error ("Bank not found"). Re-logging in fixed it, which is
 * exactly the instruction the app now gives instead of leaving it to guesswork.
 */
function setupSessionWatch() {
  onSessionLost(() => {
    void lampka?.odswiez();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    // The message is a modal of the page, which a preview would cover.
    closePreview();
    const notify = () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('auth:session-expired', { message: SESSION_EXPIRED_MESSAGE });
      }
    };
    // A send into a page that is still loading goes nowhere, and there is only
    // ever one report per lost session — so wait for the page instead.
    if (mainWindow.webContents.isLoading()) {
      mainWindow.webContents.once('did-finish-load', notify);
    } else {
      notify();
    }
  });
  authService.watchSessionLoss();
}

// One copy of the app only. It now lives in the tray and starts with the
// system, so a second launch (a double-click on the icon while it runs hidden)
// must not start a second process — two would each fire the task notifications.
// The second launch just brings the first one's window forward.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());
}

// No server the app talks to (Supabase, GitHub, the e-Deklaracje gateway, the AI)
// asks for a TLS client certificate — returns are signed inside the XML. Since
// Electron 44 a request that did get asked would pick the first certificate in
// the system store on its own, and with a card driver installed that can mean a
// PIN prompt out of nowhere; so the answer is always "none".
app.on('select-client-certificate', (event, _webContents, _url, _list, callback) => {
  event.preventDefault();
  callback();
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;

  // Set dock icon for macOS in development mode
  if (process.platform === 'darwin' && !app.isPackaged) {
    const iconPath = path.join(__dirname, '..', '..', '..', 'src', 'renderer', 'assets', 'icon-rounded.png');
    if (fs.existsSync(iconPath)) {
      const image = nativeImage.createFromPath(iconPath);
      app.dock?.setIcon(image);
    }
  }

  if (SUPABASE_TARGET.test) {
    log.warn(
      `[MAIN] TEST DATABASE: Supabase project ${SUPABASE_TARGET.projectRef} (${SUPABASE_TARGET.url}), ` +
        `data folder ${app.getPath('userData')}`,
    );
  }

  database = new DatabaseService();
  setDatabaseInstance(database);  // Pass database instance to ConverterRegistry
  setEarlierExpensesReader((adresId, since) => earlierExpenses(adresId, since, {
    database,
    sprawdzSciezke: (sciezka) => checkLocalPathString(sciezka, { networkRoots: configuredFolders() }),
  }));
  converterRegistry = new ConverterRegistry();
  
  // Log loaded converters for debugging
  const loadedConverters = converterRegistry.getAllConverters();
  log.info(`[MAIN] Loaded ${loadedConverters.length} converters: ${loadedConverters.map(c => c.id).join(', ')}`);
  
  setupIpcHandlers();
  setupAutoUpdater();
  setupSessionWatch();

  // Started by the system at login: stay out of the way. Windows passes the flag
  // we registered below; macOS reports it through the login-item settings.
  startHidden =
    RUN_IN_BACKGROUND &&
    (process.argv.includes('--hidden') ||
      (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin));
  createWindow();

  if (RUN_IN_BACKGROUND) {
    createTray({
      showWindow: showMainWindow,
      quit: () => app.quit(),
      getLanguage: () => (database.getSettings().language === 'en' ? 'en' : 'pl'),
    });
    // Always on, as asked: notifications about tasks only work while the app is
    // running, so the app starts with the system, hidden. Set on every launch
    // (not once) so a reinstall or an update cannot leave it unregistered; the
    // person can still switch it off in the system's own startup list. (macOS
    // starts hidden through `wasOpenedAtLogin` above; `openAsHidden` only ever
    // worked up to macOS 12, which Electron 44 no longer runs on.)
    // Not from a test run: it is often a branch build started from release/, and
    // registering that bundle would make it the app the system starts at login —
    // on production, as nothing sets SUPABASE_URL there.
    if (!SUPABASE_TARGET.test) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  }

  // Windows files a notification under the app's AppUserModelID; without one
  // the toast is attributed to "electron.exe" and may be dropped altogether.
  if (process.platform === 'win32') app.setAppUserModelId('com.filefunky.app');
  notifier = new Notifier({
    getEmail: async () => (await authService.getSession())?.email ?? null,
    getZadania: () => database.getZadania(),
    getZadaniaPrzypisane: (email) => database.getZadaniaPrzypisane(email),
    getPocztaPrzypisane: (email) => database.getPocztaPrzypisane(email),
    getZadaniaByIds: (ids) => database.getZadaniaByIds(ids),
    getKomentarzeAfter: (afterId) => database.getZadaniaKomentarzeAfter(afterId),
    getLatestKomentarzId: () => database.getLatestZadanieKomentarzId(),
    getPocztaKomentarzeAfter: (afterId) => database.getPocztaKomentarzeAfter(afterId),
    getLatestPocztaKomentarzId: () => database.getLatestPocztaKomentarzId(),
    getPocztaByIds: (ids) => database.getPocztaByIds(ids),
    getCzatNowe: (email, afterId) => database.getCzatNowe(email, afterId),
    getLatestCzatId: () => database.getLatestCzatId(),
    getPriorytety: (fromMonthKey) => database.getKsiegowaniaPriorytety(fromMonthKey),
    getUwagiAfter: (afterId) => database.getKsiegowaniaUwagiAfter(afterId),
    getUwagiTagging: (email) => database.getKsiegowaniaUwagiTagging(email),
    getLatestUwagaId: () => database.getLatestKsiegowanieUwagaId(),
    getSpotkania: (fromIso) => database.getSpotkania(fromIso),
    getSpotkaniaTypy: () => database.getSpotkaniaTypy(),
    getNotificationPrefs: (email) => database.getNotificationPrefs(email),
    getAppUsers: () => database.getAppUsers(),
    getLanguage: () => (database.getSettings().language === 'en' ? 'en' : 'pl'),
    isWindowFocused: () => !!mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused(),
    onInboxChanged: () => {
      mainWindow?.webContents.send('inbox:changed');
      void lampka?.odswiez(false);
    },
    onCzatShown: () => void lampka?.odswiez(),
    onOpen: (target) => {
      // The notification is about somebody else's change, which a list cached
      // in the last minute may not have yet.
      database.invalidateAllCaches();
      showMainWindow();
      // What the notification is about is on the page, under an open preview.
      closePreview();
      if (target.view === 'ksiegowania') mainWindow?.webContents.send('ksiegowania:open');
      else if (target.view === 'poczta') mainWindow?.webContents.send('poczta:open');
      else if (target.view === 'czat') mainWindow?.webContents.send('czat:open', target.rozmowaId);
      else if (target.view === 'kalendarz') {
        mainWindow?.webContents.send('kalendarz:open', target.spotkanieId);
      } else mainWindow?.webContents.send('zadania:open', target.zadanieId);
    },
  });
  notifier.start();

  const jezyk = () => (database.getSettings().language === 'en' ? 'en' : 'pl');
  lampka = new Lampka({
    getEmail: async () => (await authService.getSession())?.email ?? null,
    getRozmowy: () => database.getCzatRozmowy(),
    ileDzwonek: (email) => listInbox(email).filter((n) => !n.read).length,
    pokaz: (ile) => pokazLampke(ile, mainWindow, jezyk()),
  });
  lampka.start();

  uruchomObecnosc({
    getEmail: async () => (await authService.getSession())?.email ?? null,
    zglos: (bezczynnyS) => database.zglosCzatObecnosc(bezczynnyS),
  });

  // Poczta: the team's mailbox, scanned by whichever computer holds the lease.
  const pocztaDeps = {
    database,
    getEmail: async () => (await authService.getSession())?.email ?? null,
    getWindow: () => mainWindow,
    getApiKey: () => converterRegistry.getAnthropicApiKey() || null,
    naZmiane: () => {
      database.invalidateAllCaches();
      mainWindow?.webContents.send(IPC_CHANNELS.POCZTA_CHANGED);
    },
  };
  const pocztaSkaner = utworzSkaner(pocztaDeps);
  registerPocztaIpc(pocztaDeps, pocztaSkaner);
  uruchomSkaner(pocztaSkaner);

  // Anthropic key lives in Supabase (app_config), not in the public binaries.
  // Try shortly after start (covers a restored session); sign-in retries too.
  setTimeout(() => {
    void loadCloudAIKey();
  }, 5000);

  // Automatic backups: at least one every four hours while the app runs (and it
  // now runs all day, in the tray), plus one on quit. `runAutoBackup` decides
  // whether four hours have passed since the newest file, so asking often is
  // cheap and survives sleep, restarts and a machine that was off.
  //   - startup: after a delay, so the persisted Supabase session has time to
  //     restore (without one the reads fail and the run is skipped, logged).
  //     It also covers a session that crashed before its exit backup.
  //   - scheduled: said aloud only when the off-site copy FAILED. A toast every
  //     four hours over whatever the person is doing would be noise, but a copy
  //     that silently stopped reaching the backups repo is exactly what they
  //     need to hear about.
  const runScheduledBackup = async (trigger: 'startup' | 'scheduled') => {
    const info = await runAutoBackup(database);
    if (!info || !mainWindow || mainWindow.isDestroyed()) return;
    if (trigger === 'startup' || info.upload === 'failed') {
      mainWindow.webContents.send('backup:auto-created', { ...info, trigger });
    }
  };
  setTimeout(() => void runScheduledBackup('startup'), 15000);
  setInterval(() => void runScheduledBackup('scheduled'), BACKUP_CHECK_INTERVAL_MS);

  // Copies of the files history points at, in the Supabase bucket `archiwum`.
  // Background only: inert until supabase/archiwum-pliki.sql has been run.
  archiwum.init({
    database,
    kto: async () => (await authService.getSession().catch(() => null))?.email ?? '',
    configuredFolders,
    statementsFolder: () => String(database.getSetting('statementsFolder') || '').trim(),
  });

  // macOS: a click on the Dock icon. A hidden window still counts as a window, so
  // "there are none" is not the test any more — show whichever there is.
  app.on('activate', () => showMainWindow());
});

/**
 * Fetch the Anthropic key from the shared `app_config` table and hand it to
 * the converter registry. Needs a signed-in Supabase session; failures are
 * logged and retried on the next sign-in. A local ai-config.yml/env key
 * (dev override) short-circuits the fetch — unless the API rejects it, in
 * which case the cloud key takes over.
 */
async function loadCloudAIKey(): Promise<void> {
  try {
    const localKey = converterRegistry.getAnthropicApiKey();
    if (localKey) {
      // A revoked dev key used to shadow the cloud one for good: the failure
      // only surfaced mid-conversion as "AI unavailable". Verify it once here
      // and step aside when the API itself rejects it.
      if ((await isAnthropicKeyAccepted(localKey)) !== false) return;
      log.warn(
        '[AI Config] Local Anthropic key (ai-config.yml / env) rejected by the API ' +
          '— falling back to the cloud key from app_config'
      );
    }

    const key = await database.getAppConfigValue('anthropic_api_key');
    if (!key) {
      log.warn('[AI Config] No anthropic_api_key row in app_config — AI features disabled');
      return;
    }
    converterRegistry.setAnthropicApiKey(key, /* replace */ true);

    // Report a dead cloud key at startup instead of at the first conversion.
    const stored = converterRegistry.getAnthropicApiKey();
    if ((await isAnthropicKeyAccepted(stored)) === false) {
      log.error(
        '[AI Config] Anthropic key from app_config is rejected by the API (401/403) — ' +
          'AI stays disabled until the key is replaced in Supabase app_config'
      );
      return;
    }
    log.info('[AI Config] Anthropic key loaded from Supabase app_config');
  } catch (error) {
    log.warn(`[AI Config] Cloud key fetch failed: ${getErrorMessage(error)}`);
  }
}

/**
 * Cheap liveness check for an Anthropic key (a models list costs no tokens).
 * Returns null when the answer is unknowable — offline, DNS down, 5xx — so a
 * flaky network never discards a perfectly good key.
 */
async function isAnthropicKeyAccepted(key: string): Promise<boolean | null> {
  if (!key) return false;
  if (typeof fetch !== 'function') return null;
  try {
    const response = await fetch('https://api.anthropic.com/v1/models?limit=1', {
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) return false;
    return response.ok ? true : null;
  } catch {
    return null;
  }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    database.close();
    app.quit();
  }
});

app.on('before-quit', (event) => {
  // Every real quit passes through here — Cmd+Q, the tray's "Zamknij", the
  // updater's quitAndInstall — so this is where the window stops refusing to close.
  isQuitting = true;
  if (backupOnExitDone || !database) return;
  event.preventDefault();
  runExitBackup(() => app.quit());
});

app.on('quit', () => {
  zatrzymajMcp();
  database.close();
  zamknijKarte();
});
