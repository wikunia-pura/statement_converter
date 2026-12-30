import React, { useState, useEffect, useRef, useMemo } from 'react';
import { FileEntry, Bank, Adres, KontoTyp, ConversionHistory, KsiegowanieUwaga } from '../../shared/types';
import { translations, Language } from '../translations';
import { generateId } from '../../shared/utils';
import { TransactionReviewScreen } from '../components/TransactionReviewScreen';
import { useNotify } from '../components/Notifications';
import Icon from '../components/Icon';
import Loader, { Spinner } from '../components/Loader';
import ModalDismiss, { ModalFooter, ModalHeader } from '../components/Modal';
import OverflowMenu from '../components/OverflowMenu';
import Select from '../components/Select';
import { FormSection } from '../components/FormSection';
import SearchableSelect from '../components/SearchableSelect';
import { findAdresByAccountNumbers, normalizeAccount } from '../../shared/account-extractor';
import { statementMismatches, StatementMismatch } from '../../shared/statement-mismatch';
import { localizeErrorMessage } from '../../shared/app-errors';
import { withoutRefusedStatements } from '../../shared/drop-refusal';
import { resolveOutputFilePath } from '../../shared/outputPaths';
import ConversionHistoryTimeline from '../components/ConversionHistoryTimeline';
import { PostingNoteNotice, PostingNoteNoticeItem, uwagaMeta } from '../components/PostingNotes';
import {
  conversionAccountLabel,
  conversionsByAccount,
  manualMarkOf,
  monthLabel,
  openUwagiByAdresId,
  priorConversionsOf,
  toBookingRows,
} from '../../shared/bookings';
import { plural } from '../plural';
import { useConversionSession } from '../conversionSession';
import TableScroll from '../components/TableScroll';

interface SearchableAdresSelectProps {
  adresy: Adres[];
  selectedAdresId: number | null;
  onChange: (adresId: number | null) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  /** When set, only addresses linked to this bankId (or unlinked addresses) are shown. */
  bankFilter?: number | null;
  disabled?: boolean;
}

/**
 * The community picker of a file row — the app's SearchableSelect, searching by
 * name and by every alternative spelling (shown as the option's second line).
 */
const SearchableAdresSelect: React.FC<SearchableAdresSelectProps> = ({
  adresy,
  selectedAdresId,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  bankFilter,
  disabled = false,
}) => {
  // Bank-scoped: if a bank is chosen for the file, only show addresses linked to that bank
  // plus addresses with no bank link (which act as "any bank"). If no bank is chosen, show all.
  const options = useMemo(
    () => [
      { value: '', label: placeholder },
      ...(bankFilter ? adresy.filter((a) => !a.bankId || a.bankId === bankFilter) : adresy).map((a) => ({
        value: String(a.id),
        label: a.nazwa,
        hint: a.alternativeNames && a.alternativeNames.length > 0 ? a.alternativeNames.join(', ') : undefined,
        keywords: (a.alternativeNames ?? []).join(' '),
      })),
    ],
    [adresy, bankFilter, placeholder],
  );
  return (
    <SearchableSelect
      overlay
      value={selectedAdresId != null ? String(selectedAdresId) : ''}
      options={options}
      onChange={(v) => onChange(v ? Number(v) : null)}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      emptyText={emptyText}
      ariaLabel={placeholder}
      menuMinWidth={280}
      disabled={disabled}
    />
  );
};

interface ConverterProps {
  language: Language;
  files: FileEntry[];
  setFiles: React.Dispatch<React.SetStateAction<FileEntry[]>>;
  selectedBank: number | null;
  setSelectedBank: React.Dispatch<React.SetStateAction<number | null>>;
  /** Called when the user clicks "+ Add address with this account" — App.tsx switches to the Adresy view with the account pre-filled in the new-adres modal. */
  onAddAdresWithAccount?: (accountNumber: string) => void;
  /** Called when the user clicks "Full history" in the recent-activity panel — App.tsx switches to the History view. */
  onNavigateToHistory?: () => void;
  /**
   * Shown inside the dashboard's conversion dialog: the files arrive already
   * recognised (community, bank, account type, PDF), so the bank picker, the
   * drop zone and the recent-activity panel give way to the list alone.
   */
  embedded?: boolean;
  /**
   * With `embedded`: the community the user brings a statement for. While the
   * list is empty the dialog shows a drop zone (and a bank picker when the
   * bank is not known); what is dropped is converted for this community.
   */
  dropForAdresId?: number;
  /**
   * With `dropForAdresId`: the month (`YYYY-MM`) Księgowania is open on. A
   * statement dropped for another month is refused — it would be posted under
   * the wrong month. A file that does not say its month is let through.
   */
  dropForMonthKey?: string;
  /** The dialog around is down to its bar: the review keeps its state, off screen. */
  reviewMinimized?: boolean;
  /** Put the review away to the bar; without it the screen has no such button. */
  onMinimizeReview?: () => void;
}

/** A dropped file the Converter did not take, with the reason in the app's language. */
interface DropRefusal {
  fileName: string;
  reason: string;
}

/** Why the last drop was turned away, inside the drop zone (a click there does not open the file picker). */
const DropRefusals: React.FC<{ refusals: DropRefusal[]; title: string }> = ({ refusals, title }) =>
  refusals.length === 0 ? null : (
    <div className="drop-zone-refusal" role="alert" onClick={(e) => e.stopPropagation()}>
      <span className="drop-zone-refusal__title">
        <Icon name="alert-triangle" size={14} />
        {title}
      </span>
      {refusals.map((r) => (
        <span key={r.fileName} className="drop-zone-refusal__line">
          <strong>{r.fileName}</strong> — {r.reason}
        </span>
      ))}
    </div>
  );

const Converter: React.FC<ConverterProps> = ({ language, files, setFiles, selectedBank, setSelectedBank, onAddAdresWithAccount, onNavigateToHistory, embedded = false, dropForAdresId, dropForMonthKey, reviewMinimized, onMinimizeReview }) => {
  const t = translations[language];
  const notify = useNotify();
  /** The files the last drop turned away, and why — shown in the drop zone. */
  const [dropRefusals, setDropRefusals] = useState<DropRefusal[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [adresy, setAdresy] = useState<Adres[]>([]);
  const [kontoTypy, setKontoTypy] = useState<KontoTyp[]>([]);
  const [conversionHistory, setConversionHistory] = useState<ConversionHistory[]>([]);
  // The dashboard's conversion records — what "already processed" is judged by.
  // Not the history log: clearing that must not switch the warning off.
  const [conversionRecords, setConversionRecords] = useState<ConversionHistory[]>([]);
  // The records could not be read: "already processed" cannot be judged, and the
  // log is no stand-in for them — the files say so instead of staying silent.
  const [recordsUnavailable, setRecordsUnavailable] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [showDuplicatesModal, setShowDuplicatesModal] = useState(false);
  const [duplicateFiles, setDuplicateFiles] = useState<string[]>([]);
  // The run of conversions and its review screen live with the file list's
  // owner, not here — see `ConversionSessionProvider`. Leaving this view no
  // longer stops a batch; coming back shows it where it got to.
  const session = useConversionSession();
  const reviewData = session.reviewData;
  const [outputFolder, setOutputFolder] = useState('');
  // Files whose "Anuluj" was pressed and whose conversion has not stopped yet.
  const [cancellingIds, setCancellingIds] = useState<Set<string>>(new Set());
  const [progressByFile, setProgressByFile] = useState<Record<string, { label: string; percent: number }>>({});
  // Open "uwagi do księgowania" (notes the team left on a community), read from
  // the dashboard's table. They are re-read whenever an address is recognised or
  // picked — a note written a minute ago by a colleague must still be seen.
  const [openUwagi, setOpenUwagi] = useState<KsiegowanieUwaga[]>([]);
  const openUwagiRef = useRef<KsiegowanieUwaga[]>([]);
  const [noteNotices, setNoteNotices] = useState<PostingNoteNoticeItem[]>([]);
  // Notes already announced in a message this session; the message is shown once
  // per note, while the callout under the address stays as long as it is open.
  const announcedUwagiRef = useRef<Set<number>>(new Set());

  // Subscribe to conversion progress events from main process
  useEffect(() => {
    if (!window.electronAPI?.onConversionProgress) return;
    const unsubscribe = window.electronAPI.onConversionProgress((p) => {
      setProgressByFile((prev) => ({
        ...prev,
        [p.fileName]: { label: p.label, percent: p.percent },
      }));
    });
    return () => {
      try { unsubscribe?.(); } catch { /* ignore */ }
    };
  }, []);

  // Drop progress entries for files no longer in 'processing' state
  useEffect(() => {
    const processingNames = new Set(
      files.filter((f) => f.status === 'processing').map((f) => f.fileName),
    );
    setProgressByFile((prev) => {
      const next: typeof prev = {};
      for (const [name, value] of Object.entries(prev)) {
        if (processingNames.has(name)) next[name] = value;
      }
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [files]);

  useEffect(() => {
    // One message for whatever failed: an empty bank list or community picker
    // with no word why reads as "there is nothing", not as "it did not load".
    void Promise.all([loadBanks(), loadAdresy(), loadKontoTypy(), loadSettings(), loadHistory()]).then(
      (loaded) => {
        if (loaded.includes(false)) notify.error(t.convLoadError);
      },
    );
    void loadUwagi();
  }, []);

  /** Both conversion lists; false when the history log could not be read (the records say so on the files). */
  const loadHistory = async (): Promise<boolean> => {
    // Apart from each other: the records decide "already processed", the log only
    // feeds the recent-activity panel, and neither stands in for the other.
    const [, historyLoaded] = await Promise.all([
      window.electronAPI.getKsiegowaniaKonwersje().then(
        (records) => {
          setConversionRecords(records);
          setRecordsUnavailable(false);
        },
        (error) => {
          console.error('Error loading conversion records:', error);
          setRecordsUnavailable(true);
        }
      ),
      window.electronAPI.getHistory().then(
        (history) => {
          setConversionHistory(history);
          return true;
        },
        (error) => {
          console.error('Error loading history:', error);
          return false;
        },
      ),
    ]);
    return historyLoaded;
  };

  // Keep the recent-activity panel in sync: every conversion (success or error)
  // is written to history server-side. Reloaded once a run is over rather than
  // after every file — a batch of twenty used to re-read the whole history
  // twenty times. Coming back to the view mid-batch is covered by the mount load.
  const seenRuns = useRef(session.runsFinished);
  useEffect(() => {
    if (seenRuns.current === session.runsFinished) return;
    seenRuns.current = session.runsFinished;
    void loadHistory();
  }, [session.runsFinished]);

  // Each loaded file's SHA-1, by path: the content its conversions recorded, so
  // a statement already converted (or posted in DOM) is recognised by what it
  // is, not by a name banks reuse month after month. null = could not be read.
  const [fileHashes, setFileHashes] = useState<ReadonlyMap<string, string | null>>(new Map());
  const hashRequested = useRef(new Set<string>());
  useEffect(() => {
    for (const file of files) {
      if (hashRequested.current.has(file.filePath)) continue;
      hashRequested.current.add(file.filePath);
      void window.electronAPI
        .fileHash(file.filePath)
        .catch(() => null)
        .then((hash) => setFileHashes((prev) => new Map(prev).set(file.filePath, hash)));
    }
  }, [files]);

  // The dashboard's records, read the way the dashboard reads them — what a
  // loaded statement's earlier conversions are looked up in.
  const bookingRows = useMemo(() => toBookingRows(conversionRecords, adresy), [conversionRecords, adresy]);

  // Recent activity panel: only the last 30 days, so the converter view stays
  // a quick reference without turning into the full History view.
  const recentHistory = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return conversionHistory.filter((entry) => new Date(entry.convertedAt).getTime() >= cutoff);
  }, [conversionHistory]);

  const loadKontoTypy = async (): Promise<boolean> => {
    try {
      const data = await window.electronAPI.getKontoTypy();
      setKontoTypy(data);
      return true;
    } catch (error) {
      console.error('Error loading konto typy:', error);
      return false;
    }
  };

  /**
   * Resolve the account type for a file: prefer the type of the address account
   * that matches one of the file's detected account numbers; fall back to the
   * default type (or the first configured type).
   */
  const resolveAccountTypeId = (
    adresId: number | null,
    detectedAccounts: string[] | undefined,
  ): number | null => {
    const defaultTypeId = kontoTypy.find((k) => k.isDefault)?.id ?? kontoTypy[0]?.id ?? null;
    const adres = adresy.find((a) => a.id === adresId);
    if (!adres) return defaultTypeId;
    const normDetected = (detectedAccounts ?? [])
      .map(normalizeAccount)
      .filter((x): x is string => !!x);
    const matchedAccount = (adres.accountNumbers ?? []).find((acc) => normDetected.includes(acc));
    const typeId = matchedAccount ? adres.accountTypes?.[matchedAccount] : undefined;
    return typeId ?? defaultTypeId;
  };

  // The AI and auto-approve settings are read by the conversion session when a
  // run starts; the view only needs the output folder.
  const loadSettings = async (): Promise<boolean> => {
    try {
      const settings = await window.electronAPI.getSettings();
      setOutputFolder(settings.outputFolder ?? '');
      return true;
    } catch (error) {
      console.error('Error loading settings:', error);
      return false;
    }
  };

  const loadBanks = async (): Promise<boolean> => {
    setIsLoading(true);
    try {
      const banksData = await window.electronAPI.getBanks();
      // Konwersja działa tylko dla banków z przypisanym konwerterem — banki używane wyłącznie w Homebankingu nie powinny pojawiać się tu w dropdownach.
      setBanks(banksData.filter((b) => !!b.converterId));
      return true;
    } catch (error) {
      console.error('Error loading banks:', error);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  /** Open notes, fresh from the table; on failure, whatever was last known. */
  const loadUwagi = async (): Promise<KsiegowanieUwaga[]> => {
    try {
      const open = (await window.electronAPI.getKsiegowaniaUwagi()).filter((u) => !u.resolvedAt);
      openUwagiRef.current = open;
      setOpenUwagi(open);
      return open;
    } catch {
      return openUwagiRef.current; // a missing note list must never stop a conversion
    }
  };

  /**
   * Raise the message for communities that were just recognised (or picked) and
   * have notes not yet announced. Everything announced here is remembered, so
   * dropping a second statement of the same community does not repeat itself.
   */
  const announceUwagi = (adresIds: (number | null)[], open: KsiegowanieUwaga[], adresyList: Adres[]) => {
    const byAdres = openUwagiByAdresId(adresyList, open);
    const items: PostingNoteNoticeItem[] = [];
    for (const id of new Set(adresIds.filter((x): x is number => x !== null))) {
      const adres = adresyList.find((a) => a.id === id);
      const unseen = (byAdres.get(id) ?? []).filter((u) => !announcedUwagiRef.current.has(u.id));
      if (!adres || unseen.length === 0) continue;
      unseen.forEach((u) => announcedUwagiRef.current.add(u.id));
      items.push({ adresId: id, adresNazwa: adres.nazwa, uwagi: unseen });
    }
    if (items.length > 0) setNoteNotices((prev) => [...prev, ...items]);
  };

  /** "Sprawa rozwiązana" — the same act as on the dashboard, one click from the file. */
  const resolveUwaga = async (id: number) => {
    try {
      await window.electronAPI.setKsiegowanieUwagaResolved(id, true);
      await loadUwagi();
      notify.success(t.convNoteResolved);
    } catch {
      notify.error(t.ksUwagaError);
    }
  };

  const uwagiByAdres = useMemo(() => openUwagiByAdresId(adresy, openUwagi), [adresy, openUwagi]);

  const formatNoteDate = (iso: string): string =>
    new Date(iso).toLocaleString(language === 'en' ? 'en-GB' : 'pl-PL', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  const loadAdresy = async (): Promise<boolean> => {
    try {
      const adresyData = await window.electronAPI.getAdresy();
      setAdresy(adresyData);
      return true;
    } catch (error) {
      console.error('Error loading addresses:', error);
      return false;
    }
  };

  const checkForDuplicates = (newFiles: { fileName: string; filePath: string }[]) => {
    const existingFileNames = files.map(f => f.fileName.toLowerCase());
    const duplicates: string[] = [];
    const uniqueFiles: { fileName: string; filePath: string }[] = [];

    newFiles.forEach(file => {
      if (existingFileNames.includes(file.fileName.toLowerCase())) {
        duplicates.push(file.fileName);
      } else {
        uniqueFiles.push(file);
      }
    });

    return { duplicates, uniqueFiles };
  };

  const handleFileSelect = async () => {
    if (!selectedBank) {
      notify.warning(t.pleaseSelectBank);
      return;
    }
    const selectedFiles = await window.electronAPI.selectFiles();
    if (selectedFiles.length > 0) {
      const { duplicates, uniqueFiles } = checkForDuplicates(selectedFiles);
      
      if (duplicates.length > 0) {
        setDuplicateFiles(duplicates);
        setShowDuplicatesModal(true);
      }
      
      if (uniqueFiles.length > 0) {
        addFiles(uniqueFiles, selectedBank);
      }
    }
  };

  /**
   * Księgowania's hand-dropped statement must be the month on screen: the files
   * of any other month are refused, each with a word why in the drop zone, and
   * so is the PDF that came with one. A file whose month cannot be read is let through.
   */
  const keepDropMonth = async (newFiles: { fileName: string; filePath: string }[], bankId: number) => {
    if (!dropForMonthKey) return newFiles;
    const statements = newFiles.filter((f) => !f.fileName.toLowerCase().endsWith('.pdf'));
    const months = await Promise.all(
      statements.map((f) => window.electronAPI.statementMonth(f.filePath, bankId).catch(() => null)),
    );
    const locale = language === 'en' ? 'en-GB' : 'pl-PL';
    const label = (key: string) => (language === 'en' ? monthLabel(key, locale) : monthLabel(key, locale).toLowerCase());
    const refused = new Set<string>();
    const reasons: DropRefusal[] = [];
    statements.forEach((file, idx) => {
      const month = months[idx];
      if (!month || month === dropForMonthKey) return;
      refused.add(file.filePath);
      reasons.push({
        fileName: file.fileName,
        reason: t.ksDropWrongMonthReason.replace('{month}', label(month)).replace('{current}', label(dropForMonthKey)),
      });
    });
    // After `keepStatementFormat`, which starts the drop's list afresh.
    if (reasons.length > 0) setDropRefusals((prev) => [...prev, ...reasons]);
    return withoutRefusedStatements(newFiles, refused);
  };

  /**
   * A file that is plainly not the bank's statement format — an ELIXIR report
   * for PKO BP, an MT942 for PKO SA, a .docx, an empty file — is refused on
   * drop, and so is a statement with not one transaction in it — each with a
   * word why, shown in the drop zone itself — and so is the PDF that came with
   * it. (The conversion refuses it again, whatever way it gets there.)
   */
  const keepStatementFormat = async (newFiles: { fileName: string; filePath: string }[], bankId: number) => {
    const statements = newFiles.filter((f) => !f.fileName.toLowerCase().endsWith('.pdf'));
    const problems = await Promise.all(
      statements.map((f) => window.electronAPI.statementDropProblem(f.filePath, bankId).catch(() => null)),
    );
    const refused = new Set<string>();
    const reasons: DropRefusal[] = [];
    statements.forEach((file, idx) => {
      const problem = problems[idx];
      if (!problem) return;
      refused.add(file.filePath);
      reasons.push({ fileName: file.fileName, reason: localizeErrorMessage(problem, language) });
    });
    setDropRefusals(reasons);
    return withoutRefusedStatements(newFiles, refused);
  };

  const addFiles = async (droppedFiles: { fileName: string; filePath: string }[], bankId: number) => {
    const bank = banks.find((b) => b.id === bankId);
    const newFiles = await keepDropMonth(await keepStatementFormat(droppedFiles, bankId), bankId);
    if (newFiles.length === 0) return;

    // Separate PDFs from conversion files
    const pdfFiles: { fileName: string; filePath: string }[] = [];
    const conversionFiles: { fileName: string; filePath: string }[] = [];

    for (const file of newFiles) {
      if (file.fileName.toLowerCase().endsWith('.pdf')) {
        pdfFiles.push(file);
      } else {
        conversionFiles.push(file);
      }
    }

    // Build a map of PDF base names for quick lookup
    const pdfByBaseName = new Map<string, string>();
    for (const pdf of pdfFiles) {
      const baseName = pdf.fileName.replace(/\.pdf$/i, '').toLowerCase();
      pdfByBaseName.set(baseName, pdf.filePath);
    }

    // Detect community accounts in parallel for all dropped conversion files.
    // Detection is best-effort and never throws — failures yield [], which simply
    // leaves the row's adres empty (same as the pre-existing behavior).
    const detections = await Promise.all(
      conversionFiles.map(async (file) => {
        try {
          return await window.electronAPI.detectAccountNumbers(file.filePath, bankId);
        } catch {
          return [] as string[];
        }
      }),
    );

    // Read the notes now, so the message below reflects what the team wrote up to
    // this moment and not what was there when the view was opened.
    const freshUwagi = await loadUwagi();

    // Create file entries, auto-pairing PDFs by matching base name
    const fileEntries: FileEntry[] = [];
    conversionFiles.forEach((file, idx) => {
      const baseName = file.fileName.replace(/\.[^.]+$/, '').toLowerCase();
      const matchedPdf = pdfByBaseName.get(baseName);
      if (matchedPdf) pdfByBaseName.delete(baseName);

      const detectedAccounts = detections[idx] ?? [];
      // Resolve detected accounts → an Adres. Bank-scoped, mirroring the dropdown.
      // Duplicate prevention at save-time means at most one match here in practice.
      const match = findAdresByAccountNumbers(detectedAccounts, adresy, bankId);

      // A statement brought for one community stays with it; if the file says
      // otherwise, the row warns (see `statementMismatches`) rather than refuses.
      const adresId = dropForAdresId ?? match.adres?.id ?? null;

      const entry: FileEntry = {
        id: generateId(),
        fileName: file.fileName,
        filePath: file.filePath,
        bankId,
        bankName: bank?.name || null,
        adresId,
        status: 'pending',
        ...(matchedPdf ? { pdfPath: matchedPdf } : {}),
      };
      if (detectedAccounts.length > 0) entry.detectedAccounts = detectedAccounts;
      if (match.adres) entry.adresAutoMatched = true;
      entry.accountTypeId = resolveAccountTypeId(adresId, detectedAccounts);
      fileEntries.push(entry);
    });

    // Also try to match remaining PDFs to already-existing files without a PDF
    const updatedExisting = files.map(f => {
      if (f.pdfPath) return f; // already has PDF
      const baseName = f.fileName.replace(/\.[^.]+$/, '').toLowerCase();
      const matchedPdf = pdfByBaseName.get(baseName);
      if (matchedPdf) {
        pdfByBaseName.delete(baseName);
        return { ...f, pdfPath: matchedPdf };
      }
      return f;
    });

    setFiles([...updatedExisting, ...fileEntries]);

    // A community was recognised from the statement: if the team left a note on
    // it, say so before anyone starts posting.
    announceUwagi(fileEntries.map((entry) => entry.adresId), freshUwagi, adresy);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);

    if (!selectedBank) {
      notify.warning(t.pleaseSelectBank);
      return;
    }

    const droppedFiles = Array.from(e.dataTransfer.files).map((file) => ({
      fileName: file.name,
      filePath: window.electronAPI.getPathForFile(file),
    }));

    const { duplicates, uniqueFiles } = checkForDuplicates(droppedFiles);
    
    if (duplicates.length > 0) {
      setDuplicateFiles(duplicates);
      setShowDuplicatesModal(true);
    }
    
    if (uniqueFiles.length > 0) {
      addFiles(uniqueFiles, selectedBank);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const handleBankChange = (fileId: string, bankId: number) => {
    setFiles(
      files.map((file) => {
        if (file.id === fileId) {
          const bank = banks.find((b) => b.id === bankId);
          // If the previously chosen address is linked to a different bank, clear it
          // so the user doesn't accidentally convert into the wrong community.
          const currentAdres = adresy.find((a) => a.id === file.adresId);
          const adresStillValid =
            !currentAdres || !currentAdres.bankId || currentAdres.bankId === bankId;
          return {
            ...file,
            bankId,
            bankName: bank?.name || null,
            adresId: adresStillValid ? file.adresId : null,
          };
        }
        return file;
      })
    );
  };

  const handleAdresChange = (fileId: string, adresId: number | null) => {
    // Picking a community by hand is as good a moment as recognising one.
    if (adresId !== null) {
      void loadUwagi().then((open) => announceUwagi([adresId], open, adresy));
    }
    setFiles(
      files.map((file) =>
        // A manual change drops the "auto-matched" indicator — the badge is only
        // meaningful for the value the matcher picked. Re-resolve the account type
        // for the newly-selected address.
        file.id === fileId
          ? {
              ...file,
              adresId,
              adresAutoMatched: false,
              accountTypeId: resolveAccountTypeId(adresId, file.detectedAccounts),
            }
          : file,
      ),
    );
  };

  const handleAccountTypeChange = (fileId: string, accountTypeId: number | null) => {
    setFiles(files.map((file) => (file.id === fileId ? { ...file, accountTypeId } : file)));
  };

  const handlePdfUpload = async (fileId: string) => {
    const pdfFile = await window.electronAPI.selectPdf();
    if (pdfFile) {
      setFiles(
        files.map((file) =>
          file.id === fileId ? { ...file, pdfPath: pdfFile.filePath } : file
        )
      );
    }
  };

  const handlePdfRemove = (fileId: string) => {
    setFiles(
      files.map((file) =>
        file.id === fileId ? { ...file, pdfPath: undefined } : file
      )
    );
  };

  const handleConvert = (fileId: string) => session.convert(fileId);

  // A file that left "processing" is no longer being cancelled.
  useEffect(() => {
    setCancellingIds((prev) => {
      const still = [...prev].filter((id) => files.some((f) => f.id === id && f.status === 'processing'));
      return still.length === prev.size ? prev : new Set(still);
    });
  }, [files]);

  /** "Anuluj" under a conversion's progress bar. */
  const handleCancelConversion = async (file: FileEntry) => {
    setCancellingIds((prev) => new Set(prev).add(file.id));
    const stopped = await window.electronAPI.cancelConversion(file.filePath);
    // Nothing to stop (it had just finished): the button simply goes away with
    // the progress bar when the result arrives.
    if (!stopped) {
      setCancellingIds((prev) => {
        const next = new Set(prev);
        next.delete(file.id);
        return next;
      });
    }
  };

  const handleConvertAll = () => session.convertAll();

  const handleRemoveFile = (fileId: string) => {
    setFiles(files.filter((f) => f.id !== fileId));
  };

  const handleClearAll = () => {
    setFiles([]);
  };

  const handleOpenFile = async (fileId: string, type: 'preview' | 'accounting') => {
    const file = files.find((f) => f.id === fileId);
    if (file && file.status === 'success' && file.outputPath) {
      const filePath = resolveOutputFilePath(file.outputPath, type);

      const success = await window.electronAPI.openFile(filePath);
      if (!success) {
        notify.error(t.fileNotFound);
      }
    } else {
      notify.error(t.fileNotFound);
    }
  };

  return (
    <div className="content-body">
        {isLoading ? (
          // Inside the conversion modal a whole-view placeholder would be a card in a card.
          <Loader label={t.loading} inline={embedded} />
        ) : !selectedBank && !embedded ? (
          <div className="converter-hero">
            <span className="converter-hero__icon" aria-hidden="true">
              <Icon name="building" size={26} />
            </span>
            <h2 className="converter-hero__title">{t.selectBank}</h2>
            <p className="converter-hero__text">{t.convChooseBankIntro}</p>
            <div className="converter-hero__select">
              <Select
                size="lg"
                value={selectedBank}
                onChange={(v) => setSelectedBank(v ? Number(v) : null)}
                placeholder={t.chooseBank}
                options={banks.map((bank) => ({ value: String(bank.id), label: bank.name }))}
                ariaLabel={t.selectBank}
              />
            </div>
          </div>
        ) : (
          <>
            <div className="card">
          {/* In the dashboard's conversion dialog the files arrive already
              recognised, so the bank picker and the drop zone give way to the list. */}
          {!embedded && (
          <>
          <div style={{ marginBottom: '20px' }}>
            <h2 style={{ marginBottom: '15px', fontSize: '18px', color: 'var(--accent)' }}>{t.addFiles}</h2>
            <div className="bank-selector-inline">
              <label style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', display: 'block' }}>
                {t.selectBank}
              </label>
              <Select
                size="lg"
                value={selectedBank}
                onChange={(v) => setSelectedBank(v ? Number(v) : null)}
                placeholder={t.chooseBank}
                options={banks.map((bank) => ({ value: String(bank.id), label: bank.name }))}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div
            className={`drop-zone${files.length > 0 ? ' drop-zone--compact' : ''}${dragOver ? ' drag-over' : ''}`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={handleFileSelect}
          >
            <div className="drop-zone-icon"><Icon name="upload" size={40} /></div>
            <div className="drop-zone-text">
              {t.dragDropFiles}
            </div>
            <DropRefusals refusals={dropRefusals} title={t.convDropRefusedTitle} />
          </div>
          </>
          )}

          {/* A statement brought by hand for one community: the drop zone is all
              there is until something is dropped, then the list takes over. */}
          {embedded && dropForAdresId != null && files.length === 0 && (
            <>
              {/* The community's own bank settles it; without one, the user says which. */}
              {!selectedBank && (
                <div className="bank-selector-inline" style={{ marginBottom: '16px' }}>
                  <label style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', display: 'block' }}>
                    {t.selectBank}
                  </label>
                  <Select
                    size="lg"
                    value={selectedBank}
                    onChange={(v) => setSelectedBank(v ? Number(v) : null)}
                    placeholder={t.chooseBank}
                    options={banks.map((bank) => ({ value: String(bank.id), label: bank.name }))}
                    style={{ width: '100%' }}
                  />
                </div>
              )}
              <div
                className={`drop-zone${dragOver ? ' drag-over' : ''}`}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onClick={handleFileSelect}
              >
                <div className="drop-zone-icon"><Icon name="upload" size={40} /></div>
                <div className="drop-zone-text">{t.dragDropFiles}</div>
                <div className="drop-zone-hint">{t.convDropPdfHint}</div>
                {dropForMonthKey && (
                  <div className="drop-zone-hint">
                    {t.ksDropMonthHint.replace(
                      '{month}',
                      language === 'en'
                        ? monthLabel(dropForMonthKey, 'en-GB')
                        : monthLabel(dropForMonthKey, 'pl-PL').toLowerCase(),
                    )}
                  </div>
                )}
                <DropRefusals refusals={dropRefusals} title={t.convDropRefusedTitle} />
              </div>
            </>
          )}

          {files.length > 0 && (
            <>
              {!embedded && <hr className="card-separator" />}
              {/* In the dashboard's dialog the drop zone gives way to the list, so a
                  file turned away from the same drop is reported here. */}
              {embedded && <DropRefusals refusals={dropRefusals} title={t.convDropRefusedTitle} />}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h2>{t.files}</h2>
              <div className="button-group" style={{ margin: 0 }}>
                <button 
                  className="button button-secondary"
                  onClick={() => outputFolder && window.electronAPI.openFile(outputFolder)}
                  disabled={!outputFolder}
                  data-tip={outputFolder || t.convOutputFolderMissing}
                >
                  <Icon name="folder" size={14} /> {t.openOutputFolder}
                </button>
                <button 
                  className="button button-success" 
                  onClick={handleConvertAll}
                  disabled={files.every(f => f.status === 'success') || files.some(f => !f.adresId)}
                  data-tip={
                    files.every(f => f.status === 'success')
                      ? t.convAllConverted
                      : files.some(f => !f.adresId)
                      ? t.convSomeWithoutAdres
                      : undefined
                  }
                  style={(files.every(f => f.status === 'success') || files.some(f => !f.adresId)) ? { 
                    opacity: 0.5, 
                    cursor: 'not-allowed' 
                  } : {}}
                ><Icon name="arrow-right" size={14} />{' '}
                  {t.convertAll}
                </button>
                <button className="button button-danger" onClick={handleClearAll}>
                  <Icon name="trash" size={14} />{' '}{t.clearAll}
                </button>
              </div>
            </div>

            {/* In the dashboard's dialog the columns are fixed, so the table fits
                the dialog and the file name wraps instead of pushing it wider. */}
            <TableScroll>
              <table className={`conv-table${embedded ? ' conv-table--fit' : ''}`}>
                <colgroup>
                  <col className="conv-table__index" />
                  <col className="conv-table__file" />
                  <col className="conv-table__bank" />
                  <col className="conv-table__adres" />
                  <col className="conv-table__pdf" />
                  <col className="conv-table__status" />
                  <col className="conv-table__actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t.fileName}</th>
                    <th>{t.bank}</th>
                    <th>{t.adres}</th>
                    <th>PDF</th>
                    <th>{t.status}</th>
                    <th style={{ textAlign: 'right' }}>{t.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {files.map((file, index) => {
                    // From the dashboard the scan has already tied the statement to
                    // its community (by the account number in the file) and its bank
                    // (by the format): those stay as they are, only shown.
                    const lockBank = embedded && file.bankId != null;
                    const lockAdres = embedded && file.adresId != null;
                    const showError = file.status === 'error' && !!file.errorMessage;
                    return (
                    <React.Fragment key={file.id}>
                    <tr
                      className={
                        file.status === 'processing' ? 'processing-row' : showError ? 'conv-table__row--with-detail' : ''
                      }
                    >
                      {file.status === 'processing' ? (
                        <td colSpan={7}>
                          <div className="processing-loader">
                            <Spinner />
                            <div className="loader-content" style={{ flex: 1 }}>
                              <span className="loader-text">{t.convProcessingFile}: <strong>{file.fileName}</strong></span>
                              <span className="loader-subtext">
                                {progressByFile[file.fileName]?.label || t.convPleaseWait}
                              </span>
                              {progressByFile[file.fileName] && (
                                <div className="conversion-progress-bar">
                                  <div
                                    className="conversion-progress-bar-fill"
                                    style={{ width: `${progressByFile[file.fileName].percent}%` }}
                                  />
                                  <span className="conversion-progress-bar-text">
                                    {progressByFile[file.fileName].percent}%
                                  </span>
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              className="button button-small button-secondary"
                              onClick={() => void handleCancelConversion(file)}
                              disabled={cancellingIds.has(file.id)}
                              data-tip={t.convCancelHint}
                            >
                              <Icon name="x" size={13} />{' '}
                              {cancellingIds.has(file.id) ? t.convCancelling : t.cancel}
                            </button>
                          </div>
                        </td>
                      ) : (
                        <>
                          <td>{index + 1}</td>
                          <td>
                            <div className="conv-table__name" data-tip={file.filePath}>{file.fileName}</div>
                            {(() => {
                              // Something does not agree between the file and the community
                              // it is loaded for — most likely the wrong file.
                              if (file.status === 'success') return null;
                              const prior = fileHashes.has(file.filePath)
                                ? priorConversionsOf(bookingRows, {
                                    fileName: file.fileName,
                                    hash: fileHashes.get(file.filePath) ?? null,
                                  })
                                : [];
                              const problems = statementMismatches(file, adresy, banks, prior);
                              if (problems.length === 0) return null;
                              const reason = (m: StatementMismatch): string => {
                                if (m.kind === 'prior-other-community') return t.convMismatchPrior.replace('{name}', m.name);
                                if (m.kind === 'account-other-community') return t.convMismatchAccountOther.replace('{name}', m.name);
                                if (m.kind === 'account-not-registered') return t.convMismatchAccountUnknown;
                                return t.convMismatchBank.replace('{adres}', m.adresBank).replace('{file}', m.fileBank);
                              };
                              return (
                                <div className="conv-mismatch" role="alert">
                                  <span className="conv-mismatch__title">
                                    <Icon name="alert-triangle" size={13} />
                                    {t.convMismatchTitle}
                                  </span>
                                  {problems.map((m) => (
                                    <span key={m.kind} className="conv-mismatch__line">{reason(m)}</span>
                                  ))}
                                </div>
                              );
                            })()}
                            {(() => {
                              // Not on a file converted just now: it is the one in the records.
                              if (file.status === 'success') return null;
                              if (recordsUnavailable) {
                                return (
                                  <div
                                    style={{
                                      marginTop: '6px',
                                      padding: '3px 8px',
                                      background: 'var(--warning-bg)',
                                      color: 'var(--warning)',
                                      border: '1px solid var(--warning-border)',
                                      borderRadius: '4px',
                                      fontSize: '12px',
                                      fontWeight: 600,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      lineHeight: 1.3,
                                      maxWidth: '100%',
                                    }}
                                  >
                                    <span>{t.alreadyProcessedUnknown}</span>
                                  </div>
                                );
                              }
                              // Still reading the file: say nothing rather than judge by name.
                              if (!fileHashes.has(file.filePath)) return null;
                              const prior = priorConversionsOf(bookingRows, {
                                fileName: file.fileName,
                                hash: fileHashes.get(file.filePath) ?? null,
                              });
                              if (prior.length === 0) return null;
                              const perAccount = conversionsByAccount(prior, kontoTypy);
                              // Marked on the Pulpit as posted without a conversion: in DOM, no account.
                              const manualMark = manualMarkOf(prior);
                              let manualText: string | null = null;
                              if (manualMark) {
                                const { entry } = manualMark;
                                const date = formatNoteDate(entry.bookedInDomAt ?? entry.convertedAt);
                                manualText = entry.bookedInDomBy
                                  ? t.convPriorManualBy.replace('{date}', date).replace('{who}', entry.bookedInDomBy)
                                  : t.convPriorManual.replace('{date}', date);
                              }
                              const inDom = !!manualMark || perAccount.some((g) => g.row.bookedInDom);
                              return (
                                <div className={`conv-prior${inDom ? ' is-in-dom' : ''}`}>
                                  {manualText && (
                                    <span className="conv-prior__line">
                                      <Icon name="check-circle" size={13} />
                                      {manualText}
                                    </span>
                                  )}
                                  {perAccount.map(({ account, row }) => {
                                    const label = account ? conversionAccountLabel(account) : null;
                                    const { entry } = row;
                                    let text: string;
                                    if (row.bookedInDom) {
                                      text = (label ? t.convPriorInDom : t.convPriorInDomNoAccount).replace(
                                        '{account}',
                                        label ?? '',
                                      );
                                      if (entry.bookedInDomAt) {
                                        const date = formatNoteDate(entry.bookedInDomAt);
                                        text += ` — ${
                                          entry.bookedInDomBy
                                            ? t.convPriorMarkedBy.replace('{date}', date).replace('{who}', entry.bookedInDomBy)
                                            : t.convPriorMarked.replace('{date}', date)
                                        }`;
                                      }
                                    } else {
                                      text = (label ? t.convPriorConverted : t.convPriorConvertedNoAccount)
                                        .replace('{date}', formatNoteDate(entry.convertedAt))
                                        .replace('{account}', label ?? '');
                                    }
                                    return (
                                      <span key={label ?? ''} className="conv-prior__line">
                                        <Icon name={row.bookedInDom ? 'check-circle' : 'alert-triangle'} size={13} />
                                        {text}
                                      </span>
                                    );
                                  })}
                                  <span className="conv-prior__hint">{t.convPriorHint}</span>
                                </div>
                              );
                            })()}
                          </td>
                          <td data-tip={lockBank ? t.convLockedFromScan : undefined}>
                            <Select
                              overlay
                              disabled={lockBank}
                              value={file.bankId}
                              onChange={(v) => handleBankChange(file.id, Number(v))}
                              placeholder={t.chooseBank}
                              options={banks.map((bank) => ({ value: String(bank.id), label: bank.name }))}
                            />
                          </td>
                          <td>
                            <div data-tip={lockAdres ? t.convLockedFromScan : undefined}>
                            <SearchableAdresSelect
                              adresy={adresy}
                              selectedAdresId={file.adresId}
                              onChange={(adresId) => handleAdresChange(file.id, adresId)}
                              placeholder={t.chooseAdres}
                              searchPlaceholder={t.searchAdres}
                              emptyText={t.convNoResults}
                              bankFilter={file.bankId}
                              disabled={lockAdres}
                            />
                            </div>
                            {file.adresId && kontoTypy.length > 0 && (
                              <div style={{ marginTop: '6px' }}>
                                <label style={{ fontSize: '11px', color: 'var(--text-tertiary)', display: 'block', marginBottom: '2px' }}>
                                  {t.accountTypeColumn}
                                </label>
                                <Select
                                  overlay
                                  value={file.accountTypeId}
                                  onChange={(v) =>
                                    handleAccountTypeChange(file.id, v ? Number(v) : null)
                                  }
                                  options={kontoTypy.map((typ) => ({
                                    value: String(typ.id),
                                    label: `${typ.name} (${typ.bankAccountSymbol})`,
                                  }))}
                                  style={{ width: '100%' }}
                                />
                              </div>
                            )}
                            {file.adresId && file.adresAutoMatched && (
                              <div
                                style={{
                                  fontSize: '11px',
                                  color: 'var(--accent)',
                                  marginTop: '4px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                                data-tip={file.detectedAccounts?.join(', ')}
                              >
                                <Icon name="check" size={11} /> {t.autoMatchedFromAccount}
                              </div>
                            )}
                            {file.adresId && (uwagiByAdres.get(file.adresId)?.length ?? 0) > 0 && (
                              <div className="conv-note">
                                <span className="conv-note__title">
                                  <Icon name="message-square" size={12} /> {t.convNoteInRow}
                                </span>
                                {uwagiByAdres.get(file.adresId)!.map((uwaga) => (
                                  <div key={uwaga.id} className="conv-note__item">
                                    <p className="conv-note__text" data-tip={uwagaMeta(uwaga, language, formatNoteDate)}>
                                      {uwaga.tresc}
                                    </p>
                                    <button
                                      type="button"
                                      className="button button-small button-secondary"
                                      data-tip={t.ksUwagaResolveTip}
                                      onClick={() => void resolveUwaga(uwaga.id)}
                                    >
                                      <Icon name="check-circle" size={13} /> {t.ksUwagaResolve}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                            {!file.adresId &&
                              file.detectedAccounts &&
                              file.detectedAccounts.length > 0 &&
                              onAddAdresWithAccount && (
                                <div style={{ marginTop: '6px' }}>
                                  <div
                                    style={{
                                      fontSize: '11px',
                                      color: 'var(--text-tertiary)',
                                      marginBottom: '4px',
                                    }}
                                  >
                                    {t.accountDetectedNoMatch}
                                  </div>
                                  <button
                                    type="button"
                                    className="button button-small button-secondary"
                                    onClick={() => onAddAdresWithAccount(file.detectedAccounts![0])}
                                    style={{ fontSize: '11px', padding: '4px 8px' }}
                                  ><Icon name="plus" size={13} />{' '}
                                    {t.accountDetectedNoMatchAction}
                                  </button>
                                </div>
                              )}
                          </td>
                          <td>
                            {file.pdfPath ? (
                              <span className="pdf-chip" data-tip={file.pdfPath}>
                                <Icon name="file-text" size={13} />
                                <span className="pdf-chip__name">{file.pdfPath.split(/[\\/]/).pop() || 'PDF'}</span>
                                <button
                                  type="button"
                                  className="pdf-chip__remove"
                                  onClick={() => handlePdfRemove(file.id)}
                                  data-tip={t.convPdfRemove}
                                  aria-label={t.convPdfRemove}
                                >
                                  <Icon name="x" size={12} />
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="button button-small button-secondary"
                                onClick={() => handlePdfUpload(file.id)}
                                data-tip={t.convPdfAdd}
                              >
                                <Icon name="plus" size={13} /> {t.convPdfAddShort}
                              </button>
                            )}
                          </td>
                          <td>
                            <span
                              className={`status-badge status-${
                                file.status === 'success'
                                  ? 'success'
                                  : file.status === 'error'
                                  ? 'error'
                                  : 'pending'
                              }`}
                            >
                              {file.status === 'success' ? t.success : file.status === 'error' ? t.error : t.pending}
                            </span>
                            {file.status === 'success' && file.conversionSummary && (
                              <div className="conv-table__meta">
                                {plural(
                                  file.conversionSummary.totalTransactions,
                                  language,
                                  ['transakcja', 'transakcje', 'transakcji'],
                                  ['transaction', 'transactions'],
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            <div className="conv-table__actions-cell">
                              {file.status === 'success' && (
                                <>
                                  <button
                                    type="button"
                                    className="button button-small button-secondary"
                                    onClick={() => handleOpenFile(file.id, 'preview')}
                                  >
                                    <Icon name="eye" size={13} /> {t.openPreview}
                                  </button>
                                  <button
                                    type="button"
                                    className="button button-small button-secondary"
                                    onClick={() => handleOpenFile(file.id, 'accounting')}
                                  >
                                    <Icon name="bar-chart" size={13} /> {t.openAccounting}
                                  </button>
                                  <OverflowMenu
                                    label={t.convMoreActions}
                                    items={[
                                      { icon: 'refresh', label: t.convertAgain, onClick: () => handleConvert(file.id) },
                                      {
                                        icon: 'trash',
                                        label: t.convRemoveFromList,
                                        onClick: () => handleRemoveFile(file.id),
                                        danger: true,
                                      },
                                    ]}
                                  />
                                </>
                              )}
                              {/* Over the dashboard the list is the work itself: its last file is not removable, or the window is left empty. */}
                              {file.status !== 'success' && !(embedded && files.length <= 1) && (
                                <button
                                  type="button"
                                  className="button button-ghost button-icon icon-danger"
                                  onClick={() => handleRemoveFile(file.id)}
                                  data-tip={t.remove}
                                  aria-label={`${t.remove}: ${file.fileName}`}
                                >
                                  <Icon name="trash" size={15} />
                                </button>
                              )}
                              {(file.status === 'pending' || file.status === 'error') && (
                                <button
                                  className="button button-small button-success"
                                  onClick={() => handleConvert(file.id)}
                                  disabled={!file.bankId || !file.adresId}
                                  data-tip={!file.bankId ? t.convPickBankFirst : !file.adresId ? t.convPickAdresFirst : undefined}
                                  style={(!file.bankId || !file.adresId) ? { 
                                    opacity: 0.5, 
                                    cursor: 'not-allowed' 
                                  } : {}}
                                ><Icon name={file.status === 'error' ? 'refresh' : 'arrow-right'} size={13} />{' '}
                                  {file.status === 'error' ? t.convTryAgain : t.convert}
                                </button>
                              )}
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                    {/* The error, under its file and across the whole row. */}
                    {showError && (
                      <tr className="conv-table__detail-row">
                        <td colSpan={7}>
                          <div className="callout callout--danger">
                            <Icon name="alert-circle" size={16} />
                            <div className="callout__body conv-table__error-text">{file.errorMessage}</div>
                            <button
                              type="button"
                              className="button button-small button-subtle"
                              onClick={() => {
                                navigator.clipboard.writeText(file.errorMessage || '');
                                notify.success(t.convErrorCopied);
                              }}
                              data-tip={t.convErrorCopy}
                            >
                              <Icon name="copy" size={13} /> {t.convCopy}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
            </>
          )}

        </div>
          </>
        )}

        {/* Recent activity — last 30 days, same timeline as the full History view.
            Hidden while loading and while the full-screen review is up. */}
        {!isLoading && !reviewData && !embedded && (
          <FormSection
            icon="history"
            title={t.historyLast30Days}
            aside={
              onNavigateToHistory ? (
                <button type="button" className="button button-small button-subtle" onClick={onNavigateToHistory}>
                  {t.goToFullHistory} <Icon name="arrow-right" size={13} />
                </button>
              ) : undefined
            }
          >
            <ConversionHistoryTimeline history={recentHistory} language={language} showSearch={false} />
          </FormSection>
        )}

        {/* Transaction Review Screen */}
        {reviewData && (
          <TransactionReviewScreen
            key={reviewData.tempConversionId}
            reviewData={reviewData}
            language={language}
            hasMoreFiles={session.queueLength > 0}
            remainingCount={session.queueLength}
            onFinalizeAndNext={session.finalizeAndNext}
            onFinalizeAndStop={session.finalizeAndStop}
            onSkip={session.skip}
            onCancel={session.cancelReview}
            minimized={reviewMinimized}
            onMinimize={onMinimizeReview}
          />
        )}

        {noteNotices.length > 0 && (
          <PostingNoteNotice
            items={noteNotices}
            language={language}
            formatDateTime={formatNoteDate}
            onClose={() => setNoteNotices([])}
          />
        )}

        {/* Duplicates Modal */}
        {showDuplicatesModal && (
          <div className="modal-overlay" onClick={() => setShowDuplicatesModal(false)}>
            <div className="modal modal--md" onClick={(e) => e.stopPropagation()}>
              <ModalDismiss onClose={() => setShowDuplicatesModal(false)} />
              <ModalHeader icon="alert-triangle" title={t.zaliczkiDuplicatesTitle} subtitle={t.zaliczkiDuplicatesMessage} />
              <div className="modal-body modal-body--sectioned">
                <ul className="record-list">
                  {duplicateFiles.map((fileName, index) => (
                    <li key={index} className="record-row">
                      <span className="record-row__icon" aria-hidden="true">
                        <Icon name="file-text" size={15} />
                      </span>
                      <div className="record-row__main">
                        <div className="record-row__title record-row__title--wrap">{fileName}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <ModalFooter onCancel={() => setShowDuplicatesModal(false)} cancelLabel={t.zaliczkiDuplicatesOk} />
            </div>
          </div>
        )}
    </div>
  );
};

export default Converter;
