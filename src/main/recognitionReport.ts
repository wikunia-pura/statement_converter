/**
 * "Zgłoś złe rozpoznanie" on the review screen: a task on the Zadania board with
 * everything needed to reproduce a recognition problem — the collected facts,
 * the row as JSON and the statement file. Who reports comes from the session,
 * and the files attached are only those the conversion itself holds.
 */
import { app, ipcMain } from 'electron';
import fs from 'fs';
import path from 'path';
import log from 'electron-log';
import type DatabaseService from './database';
import { conversionCache } from './conversionCache';
import {
  checkAttachmentFile,
  removeAttachments,
  uploadAttachmentBytes,
} from './zadaniaStorage';
import { IPC_CHANNELS, ZadanieZalacznik } from '../shared/types';
import { AppError } from '../shared/app-errors';
import {
  RECOGNITION_REPORT_ASSIGNEE,
  RECOGNITION_REPORT_COMMENT_MAX,
  RecognitionReportContext,
  RecognitionReportRequest,
  RecognitionReportResult,
  recognitionReportBody,
  recognitionReportTitle,
  rulesMatchingRow,
} from '../shared/recognition-report';

export interface RecognitionReportDeps {
  database: DatabaseService;
  who: () => Promise<string>;
  /** Where the statement is read from: its cloud copy when not on this computer. */
  statementPath: (inputPath: string) => string;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function report(
  { database, who, statementPath }: RecognitionReportDeps,
  request: RecognitionReportRequest,
): Promise<RecognitionReportResult> {
  const comment = (request.comment ?? '').trim().slice(0, RECOGNITION_REPORT_COMMENT_MAX);
  if (!comment) throw new AppError('recognitionReportNoComment');
  const cached = conversionCache.get(request.tempConversionId);
  const index = request.transaction?.index;
  const raw = cached?.processedTransactions[index];
  if (!cached || !raw) throw new AppError('conversionExpired');

  const [reporter, users, contractors] = await Promise.all([
    who(),
    database.getAppUsers(),
    database.getAllKontrahenci(),
  ]);
  const adresId = cached.adresId ?? null;
  const adres = adresId !== null ? await database.getAdresById(adresId) : undefined;
  const assignee = users.find((u) =>
    [u.firstName, u.displayName].some(
      (name) => name?.trim().toLowerCase() === RECOGNITION_REPORT_ASSIGNEE,
    ),
  );

  const matchedName = request.recognised.matchedContractor?.contractorName;
  const matchedContractor = matchedName
    ? contractors.find((k) => k.nazwa === matchedName) ?? null
    : null;
  const chosenId = request.decision?.manualContractorId
    ?? request.decision?.manualRemainingIncomeId
    ?? request.decision?.manualRemainingCostId;
  const chosenContractor = contractors.find((k) => k.id === chosenId) ?? null;
  const mappings = adres?.apartmentMappings ?? [];

  // Attachments. A file that cannot be attached is named in the task instead —
  // the report itself must not be lost over it.
  const zalaczniki: ZadanieZalacznik[] = [];
  const attachmentNotes: string[] = [];
  const attach = async (nazwa: string, upload: () => Promise<ZadanieZalacznik>) => {
    try {
      zalaczniki.push(await upload());
      attachmentNotes.push(`${nazwa} — dołączony`);
    } catch (error: unknown) {
      const why = reason(error);
      log.error('[RECOGNITION REPORT] attachment failed:', why);
      attachmentNotes.push(
        `${nazwa} — NIE dołączony (${why === 'too_large' ? 'większy niż 5 MB' : why === 'unreadable' ? 'nie da się go odczytać na tym komputerze' : why})`,
      );
    }
  };
  const data = {
    request: { ...request, comment },
    processedTransaction: raw,
    accountConfig: cached.accountConfig ?? null,
    converterId: cached.converterId,
    apartmentMappings: mappings,
    matchedContractor,
    chosenContractor,
  };
  await attach('transakcja.json', () =>
    uploadAttachmentBytes('transakcja.json', Buffer.from(JSON.stringify(data, null, 2), 'utf8'), reporter),
  );
  const fileName = path.basename(cached.inputPath);
  await attach(fileName, async () => {
    const source = statementPath(cached.inputPath);
    const checked = await checkAttachmentFile(source);
    if (!checked.ok) throw new Error(checked.error);
    return uploadAttachmentBytes(fileName, await fs.promises.readFile(source), reporter);
  });

  const context: RecognitionReportContext = {
    appVersion: app.getVersion(),
    platform: process.platform,
    fileName: cached.fileName,
    bankName: cached.bankName,
    converterId: cached.converterId,
    inputPath: cached.inputPath,
    adresId,
    communityName: adres?.nazwa ?? null,
    apartmentPrefix: cached.accountConfig?.apartmentPrefix ?? null,
    matchedContractor,
    chosenContractor,
    matchingRules: rulesMatchingRow(request.transaction, mappings),
    attachmentNotes,
  };

  try {
    const zadanie = await database.addZadanie(
      {
        tytul: recognitionReportTitle(request, context),
        opis: recognitionReportBody({ ...request, comment }, context),
        status: 'todo',
        priorytet: 'normal',
        przypisanyEmail: assignee?.email ?? null,
        termin: null,
        zalaczniki,
        spotkanieId: null,
      },
      reporter,
    );
    return { zadanieId: zadanie.id, assigned: !!assignee };
  } catch (error: unknown) {
    await removeAttachments(zalaczniki.map((z) => z.sciezka));
    throw error;
  }
}

export function registerRecognitionReportHandlers(deps: RecognitionReportDeps): void {
  ipcMain.handle(
    IPC_CHANNELS.REPORT_RECOGNITION_PROBLEM,
    async (_, request: RecognitionReportRequest) => report(deps, request),
  );
}
