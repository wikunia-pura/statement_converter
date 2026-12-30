import { contextBridge, ipcRenderer, webUtils } from 'electron';
// Type-only, erased from the emitted JS: a sandboxed preload cannot load local modules.
import type * as SharedTypes from '../shared/types';
import type { UpdateErrorEvent } from '../shared/update-errors';

// The channel names, restated here because the sandboxed preload can only
// `require('electron')` — it cannot load src/shared/types.ts at run time.
// The check below keeps the two copies identical at compile time.
const IPC_CHANNELS = {
  GET_BANKS: 'db:get-banks',
  ADD_BANK: 'db:add-bank',
  UPDATE_BANK: 'db:update-bank',
  DELETE_BANK: 'db:delete-bank',
  DELETE_ALL_BANKS: 'db:delete-all-banks',
  IMPORT_BANKS_FROM_FILE: 'db:import-banks-from-file',
  EXPORT_BANKS_TO_FILE: 'db:export-banks-to-file',
  GET_KONTRAHENCI: 'db:get-kontrahenci',
  ADD_KONTRAHENT: 'db:add-kontrahent',
  UPDATE_KONTRAHENT: 'db:update-kontrahent',
  SET_KONTRAHENT_NIEAKTYWNY: 'db:set-kontrahent-nieaktywny',
  DELETE_KONTRAHENT: 'db:delete-kontrahent',
  DELETE_ALL_KONTRAHENCI: 'db:delete-all-kontrahenci',
  IMPORT_KONTRAHENCI_FROM_FILE: 'db:import-kontrahenci-from-file',
  IMPORT_KONTRAHENCI_FROM_DOM: 'db:import-kontrahenci-from-dom',
  EXPORT_KONTRAHENCI_TO_FILE: 'db:export-kontrahenci-to-file',
  GET_ADRESY: 'db:get-adresy',
  ADD_ADRES: 'db:add-adres',
  UPDATE_ADRES: 'db:update-adres',
  SET_RULE_CERTAIN: 'db:set-rule-certain',
  RULE_PAST_BOOKINGS: 'rules:past-bookings',
  RULE_PHRASE_AI: 'rules:phrase-ai',
  RULE_OWNER_AI: 'rules:owner-ai',
  SET_ADRES_ZARZAD: 'db:set-adres-zarzad',
  ADRESY_DOKUMENTY_GET: 'adresy:dokumenty-get',
  ADRESY_DOKUMENT_PICK: 'adresy:dokument-pick',
  ADRESY_DOKUMENT_ADD: 'adresy:dokument-add',
  ADRESY_DOKUMENT_UPDATE: 'adresy:dokument-update',
  ADRESY_DOKUMENT_DELETE: 'adresy:dokument-delete',
  ADRESY_DOKUMENT_PREVIEW: 'adresy:dokument-preview',
  ADRESY_DOKUMENT_DOWNLOAD: 'adresy:dokument-download',
  SET_ADRES_IDENTYFIKACJA: 'db:set-adres-identyfikacja',
  SET_ADRES_POWIERZCHNIE: 'db:set-adres-powierzchnie',
  ADRESY_ZASIL_Z_DN1: 'db:adresy-zasil-z-dn1',
  DELETE_ADRES: 'db:delete-adres',
  DELETE_ALL_ADRESY: 'db:delete-all-adresy',
  IMPORT_ADRESY_FROM_FILE: 'db:import-adresy-from-file',
  EXPORT_ADRESY_TO_FILE: 'db:export-adresy-to-file',
  GET_KONTO_TYPY: 'db:get-konto-typy',
  ADD_KONTO_TYP: 'db:add-konto-typ',
  UPDATE_KONTO_TYP: 'db:update-konto-typ',
  DELETE_KONTO_TYP: 'db:delete-konto-typ',
  IMPORT_KONTO_TYPY_FROM_FILE: 'db:import-konto-typy-from-file',
  EXPORT_KONTO_TYPY_TO_FILE: 'db:export-konto-typy-to-file',
  GET_CONVERTERS: 'converters:get-all',
  ZOOM_IN: 'app:zoom-in',
  ZOOM_OUT: 'app:zoom-out',
  ZOOM_RESET: 'app:zoom-reset',
  CHECK_FOR_UPDATES: 'check-for-updates',
  DOWNLOAD_UPDATE: 'download-update',
  GET_PENDING_UPDATE: 'get-pending-update',
  RESTART_APP: 'app:restart',
  DOWNLOAD_INSTALLER: 'download-installer',
  OPEN_DOWNLOADS_FOLDER: 'open-downloads-folder',
  OPEN_LOGS_FOLDER: 'open-logs-folder',
  SELECT_FILES: 'files:select',
  SELECT_OUTPUT_FOLDER: 'files:select-output-folder',
  CONVERT_FILE: 'files:convert',
  DETECT_ACCOUNT_NUMBERS: 'files:detect-account-numbers',
  FILE_HASH: 'files:hash',
  STATEMENT_MONTH: 'files:statement-month',
  STATEMENT_DROP_PROBLEM: 'files:statement-drop-problem',
  CONVERT_FILE_WITH_AI: 'files:convert-with-ai',
  CANCEL_CONVERSION: 'files:cancel-conversion',
  FINALIZE_CONVERSION: 'files:finalize-conversion',
  RERUN_EXPENSE_AI: 'files:rerun-expense-ai',
  REFRESH_REVIEW_CONTRACTORS: 'files:refresh-review-contractors',
  TOUCH_CONVERSION: 'files:touch-conversion',
  SELECT_PDF: 'files:select-pdf',
  EXTRACT_PDF_TEXT: 'files:extract-pdf-text',
  OPEN_FILE: 'files:open',
  GET_SETTINGS: 'settings:get',
  SET_OUTPUT_FOLDER: 'settings:set-output-folder',
  SET_IMPEX_FOLDER: 'settings:set-impex-folder',
  SET_SWRK_FOLDER: 'settings:set-swrk-folder',
  SET_STATEMENTS_FOLDER: 'settings:set-statements-folder',
  SET_PODATKI_FOLDER: 'settings:set-podatki-folder',
  SET_DARK_MODE: 'settings:set-dark-mode',
  SET_LANGUAGE: 'settings:set-language',
  SET_SKIP_USER_APPROVAL: 'settings:set-skip-user-approval',
  SET_ALWAYS_USE_AI: 'settings:set-always-use-ai',
  SET_AI_MODEL: 'settings:set-ai-model',
  VERIFY_ADMIN_PASSWORD: 'settings:verify-admin-password',
  SET_E_DEKLARACJE_SRODOWISKO: 'settings:set-e-deklaracje-srodowisko',
  SET_ZUS_SRODOWISKO: 'settings:set-zus-srodowisko',
  SET_CONTRACTOR_SORT_ORDER: 'settings:set-contractor-sort-order',
  SET_SIDEBAR_COLLAPSED: 'settings:set-sidebar-collapsed',
  SET_SIDEBAR_ORDER: 'settings:set-sidebar-order',
  SET_BOOKINGS_TILE_ORDER: 'settings:set-bookings-tile-order',
  SET_BOOKINGS_MONTH: 'settings:set-bookings-month',
  SET_CALENDAR_HOVER_CARD: 'settings:set-calendar-hover-card',
  GET_NOTIFICATION_PREFS: 'notifications:get-prefs',
  SET_NOTIFICATION_PREF: 'notifications:set-pref',
  SEND_TEST_NOTIFICATION: 'notifications:send-test',
  GET_INBOX: 'inbox:get',
  MARK_INBOX_READ: 'inbox:mark-read',
  DELETE_INBOX: 'inbox:delete',
  SET_LAST_SEEN_VERSION: 'settings:set-last-seen-version',
  EXPORT_SETTINGS: 'settings:export',
  IMPORT_SETTINGS: 'settings:import',
  GET_HISTORY: 'history:get-all',
  CLEAR_HISTORY: 'history:clear',
  IMPORT_HISTORY_FROM_FILE: 'history:import-from-file',
  EXPORT_HISTORY_TO_FILE: 'history:export-to-file',
  SET_KS_BOOKED_IN_DOM: 'ksiegowania:set-booked-in-dom',
  GET_KS_KONWERSJE: 'ksiegowania:get-konwersje',
  MARK_KS_PLIK_BOOKED: 'ksiegowania:mark-plik-booked',
  UNDO_KS_MANUAL: 'ksiegowania:undo-manual',
  SET_KS_DISCARDED: 'ksiegowania:set-discarded',
  BACKUP_EXPORT: 'backup:export',
  BACKUP_RESTORE: 'backup:restore',
  BACKUP_GET_STATUS: 'backup:get-status',
  BACKUP_OPEN_FOLDER: 'backup:open-folder',
  GET_APP_VERSION: 'app:get-version',
  GET_SUPABASE_TARGET: 'app:get-supabase-target',
  ZALICZKI_SELECT_PDFS: 'zaliczki:select-pdfs',
  ZALICZKI_EXTRACT_PDF: 'zaliczki:extract-pdf',
  ZALICZKI_GENERATE_XLSX: 'zaliczki:generate-xlsx',
  ZALICZKI_CACHE_STATS: 'zaliczki:cache-stats',
  ZALICZKI_CLEAR_CACHE: 'zaliczki:clear-cache',
  NOTY_SELECT_PDFS: 'noty:select-pdfs',
  NOTY_SELECT_OUTPUT_DIR: 'noty:select-output-dir',
  NOTY_CONVERT: 'noty:convert',
  SCALANIE_SELECT_FILES: 'scalanie:select-files',
  SCALANIE_ANALYZE_FILE: 'scalanie:analyze-file',
  SCALANIE_SELECT_OUTPUT_DIR: 'scalanie:select-output-dir',
  SCALANIE_MERGE: 'scalanie:merge',
  HOMEBANKING_SELECT_FILES: 'homebanking:select-files',
  HOMEBANKING_ANALYZE_FILE: 'homebanking:analyze-file',
  HOMEBANKING_SELECT_OUTPUT_DIR: 'homebanking:select-output-dir',
  HOMEBANKING_MERGE: 'homebanking:merge',
  ODCZYTY_SELECT_FILES: 'odczyty:select-files',
  ODCZYTY_ANALYZE_FILE: 'odczyty:analyze-file',
  ODCZYTY_SELECT_OUTPUT_DIR: 'odczyty:select-output-dir',
  ODCZYTY_CONVERT: 'odczyty:convert',
  ODCZYTY_GET_HISTORY: 'odczyty:get-history',
  ODCZYTY_CLEAR_HISTORY: 'odczyty:clear-history',
  MAILING_GET_ZGN: 'mailing:get-zgn',
  MAILING_ADD_ZGN: 'mailing:add-zgn',
  MAILING_UPDATE_ZGN: 'mailing:update-zgn',
  MAILING_DELETE_ZGN: 'mailing:delete-zgn',
  SET_ZGN_ADRESY: 'mailing:set-zgn-adresy',
  GET_ZGN_PELNOMOCNICY: 'zgn:get-pelnomocnicy',
  ADD_ZGN_PELNOMOCNIK: 'zgn:add-pelnomocnik',
  UPDATE_ZGN_PELNOMOCNIK: 'zgn:update-pelnomocnik',
  DELETE_ZGN_PELNOMOCNIK: 'zgn:delete-pelnomocnik',
  MAILING_GET_POLA: 'mailing:get-pola',
  MAILING_ADD_POLE: 'mailing:add-pole',
  MAILING_UPDATE_POLE: 'mailing:update-pole',
  MAILING_DELETE_POLE: 'mailing:delete-pole',
  MAILING_GET_SZABLONY: 'mailing:get-szablony',
  MAILING_ADD_SZABLON: 'mailing:add-szablon',
  MAILING_UPDATE_SZABLON: 'mailing:update-szablon',
  MAILING_DELETE_SZABLON: 'mailing:delete-szablon',
  MAILING_SELECT_ATTACHMENTS: 'mailing:select-attachments',
  MAILING_SEND: 'mailing:send',
  MAILING_GET_TYPY: 'mailing:get-typy',
  MAILING_ADD_TYP: 'mailing:add-typ',
  MAILING_UPDATE_TYP: 'mailing:update-typ',
  MAILING_DELETE_TYP: 'mailing:delete-typ',
  MAILING_EXPORT: 'mailing:export',
  MAILING_RESOLVE_ODBIORCY: 'mailing:resolve-odbiorcy',
  MAILING_SHOW_IN_FOLDER: 'mailing:show-in-folder',
  GET_ZEBRANIA: 'zebrania:get',
  ZEBRANIE_FROM_SPOTKANIE: 'zebrania:from-spotkanie',
  ZEBRANIE_ENSURE_FOR_SPOTKANIE: 'zebrania:ensure-for-spotkanie',
  ADD_ZEBRANIE: 'zebrania:add',
  UPDATE_ZEBRANIE: 'zebrania:update',
  DELETE_ZEBRANIE: 'zebrania:delete',
  ADD_ZEBRANIE_WERSJA: 'zebrania:add-wersja',
  DELETE_ZEBRANIE_WERSJA: 'zebrania:delete-wersja',
  UPDATE_ZEBRANIE_WERSJA: 'zebrania:update-wersja',
  SET_ZEBRANIE_DOKUMENT_GOTOWE: 'zebrania:set-dokument-gotowe',
  SET_ZEBRANIE_WERSJA_NAZWA: 'zebrania:set-wersja-nazwa',
  ZEBRANIA_SPRAWOZDANIA_LISTA: 'zebrania:sprawozdania-lista',
  ZEBRANIA_SPRAWOZDANIE_GET: 'zebrania:sprawozdanie-get',
  ZEBRANIE_WERSJA_ATTACH_SPRAWOZDANIE: 'zebrania:wersja-attach-sprawozdanie',
  ZEBRANIE_WERSJA_REMOVE_SPRAWOZDANIE: 'zebrania:wersja-remove-sprawozdanie',
  ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_WSTEP: 'zebrania:wersja-set-sprawozdanie-wstep',
  ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_LACZENIA: 'zebrania:wersja-set-sprawozdanie-laczenia',
  ZEBRANIE_SPRAWOZDANIE_LACZENIA_AI: 'zebrania:sprawozdanie-laczenia-ai',
  ZEBRANIE_SPRAWOZDANIE_WSTEP_AI: 'zebrania:sprawozdanie-wstep-ai',
  ZEBRANIA_PLAN_ZALICZKA_AI: 'zebrania:plan-zaliczka-ai',
  ZEBRANIE_WERSJA_SET_PLAN: 'zebrania:wersja-set-plan',
  ZEBRANIA_WSPOLNOTY_GET: 'zebrania:wspolnoty-get',
  ZEBRANIA_WSPOLNOTA_SET: 'zebrania:wspolnota-set',
  ZEBRANIA_USTAWIENIA_GET: 'zebrania:ustawienia-get',
  ZEBRANIA_USTAWIENIA_SET: 'zebrania:ustawienia-set',
  PULPIT_USTAWIENIA_GET: 'pulpit:ustawienia-get',
  PULPIT_USTAWIENIA_SET: 'pulpit:ustawienia-set',
  ZEBRANIA_DOKUMENT_EXPORT: 'zebrania:dokument-export',
  SPRAWOZDANIA_IMPORT: 'sprawozdania:import',
  SPRAWOZDANIE_DELETE: 'sprawozdania:delete',
  SPRAWOZDANIE_EXPORT: 'sprawozdania:export',
  ZEBRANIA_PAKIET_EXPORT: 'zebrania:pakiet-export',
  PLANY_WLASNE_GET: 'plany:get',
  PLAN_WLASNY_ADD: 'plany:add',
  PLAN_WLASNY_SET: 'plany:set',
  PLAN_WLASNY_DELETE: 'plany:delete',
  PLAN_WLASNY_EXPORT: 'plany:export',
  PODATKI_NIER_LISTA: 'podatki:nieruchomosci-lista',
  PODATKI_NIER_ADD: 'podatki:nieruchomosci-add',
  PODATKI_NIER_SET: 'podatki:nieruchomosci-set',
  PODATKI_NIER_DELETE: 'podatki:nieruchomosci-delete',
  PODATKI_NIER_PRZENIES: 'podatki:nieruchomosci-przenies',
  PODATKI_NIER_IMPORT: 'podatki:nieruchomosci-import',
  PODATKI_NIER_PDF: 'podatki:nieruchomosci-pdf',
  PODATKI_NIER_PDF_WSZYSTKIE: 'podatki:nieruchomosci-pdf-wszystkie',
  PODATKI_NIER_SET_DOM: 'podatki:nieruchomosci-set-dom',
  PODATKI_STAWKI_GET: 'podatki:stawki-get',
  PODATKI_STAWKI_SET: 'podatki:stawki-set',
  PODATKI_NIER_PODPISZ: 'podatki:nieruchomosci-podpisz',
  PODATKI_NIER_PODPISZ_WIELE: 'podatki:nieruchomosci-podpisz-wiele',
  PODATKI_NIER_PODPISZ_PRZERWIJ: 'podatki:nieruchomosci-podpisz-przerwij',
  PODATKI_CIT_LISTA: 'podatki:cit-lista',
  PODATKI_CIT_ADD: 'podatki:cit-add',
  PODATKI_CIT_SET: 'podatki:cit-set',
  PODATKI_CIT_DELETE: 'podatki:cit-delete',
  PODATKI_CIT_PRZENIES: 'podatki:cit-przenies',
  PODATKI_CIT_PDF: 'podatki:cit-pdf',
  PODATKI_CIT_XML: 'podatki:cit-xml',
  PODATKI_CIT_PLIKI: 'podatki:cit-pliki',
  PODATKI_CIT_SET_ZLOZONE: 'podatki:cit-set-zlozone',
  PODATKI_CIT_PODPISZ_WIELE: 'podatki:cit-podpisz-wiele',
  PODATKI_CIT_PODPISZ_PRZERWIJ: 'podatki:cit-podpisz-przerwij',
  PODATKI_CIT_UPO: 'podatki:cit-upo',
  PODATKI_CIT_UPO_POBIERZ: 'podatki:cit-upo-pobierz',
  PODATKI_CIT_WYSYLKA_ROZSTRZYGNIJ: 'podatki:cit-wysylka-rozstrzygnij',
  PODATKI_CIT_USTAWIENIA_GET: 'podatki:cit-ustawienia-get',
  PODATKI_CIT_USTAWIENIA_SET: 'podatki:cit-ustawienia-set',
  PODATKI_CIT_KLASYFIKUJ_AI: 'podatki:cit-klasyfikuj-ai',
  PODATKI_CIT_PRZEGLAD: 'podatki:cit-przeglad',
  PODATKI_PIT_LISTA: 'podatki:pit-lista',
  PODATKI_PIT_ADD: 'podatki:pit-add',
  PODATKI_PIT_SET: 'podatki:pit-set',
  PODATKI_PIT_DELETE: 'podatki:pit-delete',
  PODATKI_PIT_PRZENIES: 'podatki:pit-przenies',
  PODATKI_PIT_IMPORT_XML: 'podatki:pit-import-xml',
  PODATKI_PIT_EXCEL_SZABLON: 'podatki:pit-excel-szablon',
  PODATKI_PIT_EXCEL_WCZYTAJ: 'podatki:pit-excel-wczytaj',
  PODATKI_PIT_PLIKI: 'podatki:pit-pliki',
  PODATKI_PIT_SET_ZLOZONE: 'podatki:pit-set-zlozone',
  PODATKI_PIT_PODPISZ_WIELE: 'podatki:pit-podpisz-wiele',
  PODATKI_PIT_PODPISZ_PRZERWIJ: 'podatki:pit-podpisz-przerwij',
  PODATKI_PIT_UPO: 'podatki:pit-upo',
  PODATKI_PIT_UPO_POBIERZ: 'podatki:pit-upo-pobierz',
  PODATKI_PIT_WYSYLKA_ROZSTRZYGNIJ: 'podatki:pit-wysylka-rozstrzygnij',
  PODATKI_ZUS_LISTA: 'podatki:zus-lista',
  PODATKI_ZUS_ADD: 'podatki:zus-add',
  PODATKI_ZUS_SET: 'podatki:zus-set',
  PODATKI_ZUS_DELETE: 'podatki:zus-delete',
  PODATKI_ZUS_ROZL_ADD: 'podatki:zus-rozl-add',
  PODATKI_ZUS_ROZL_SET: 'podatki:zus-rozl-set',
  PODATKI_ZUS_ROZL_DELETE: 'podatki:zus-rozl-delete',
  PODATKI_ZUS_PRZYGOTUJ: 'podatki:zus-przygotuj',
  PODATKI_ZUS_KOREKTA: 'podatki:zus-korekta',
  PODATKI_ZUS_IMPORT: 'podatki:zus-import',
  PODATKI_ZUS_PLIKI: 'podatki:zus-pliki',
  PODATKI_ZUS_SET_WYSLANE: 'podatki:zus-set-wyslane',
  PODATKI_ZUS_WYSLIJ: 'podatki:zus-wyslij',
  PODATKI_ZUS_WYSLIJ_PRZERWIJ: 'podatki:zus-wyslij-przerwij',
  PODATKI_ZUS_POTWIERDZENIA: 'podatki:zus-potwierdzenia',
  PODATKI_ZUS_POTWIERDZENIE_POBIERZ: 'podatki:zus-potwierdzenie-pobierz',
  PODATKI_ZUS_WYSYLKA_ROZSTRZYGNIJ: 'podatki:zus-wysylka-rozstrzygnij',
  PODATKI_ZUS_POLACZENIE: 'podatki:zus-polaczenie',
  MCP_STAN: 'mcp:stan',
  MCP_WLACZ: 'mcp:wlacz',
  MCP_ZAPISY: 'mcp:zapisy',
  MCP_POLACZ: 'mcp:polacz',
  MCP_POKAZ_PLIK: 'mcp:pokaz-plik',
  PODPIS_KARTA_STAN: 'podpis:karta-stan',
  PODPIS_BIBLIOTEKA_WSKAZ: 'podpis:biblioteka-wskaz',
  PODPIS_BIBLIOTEKA_AUTO: 'podpis:biblioteka-auto',
  PODPIS_PDF_WYBIERZ: 'podpis:pdf-wybierz',
  PODPIS_PDF_ANALIZA: 'podpis:pdf-analiza',
  PODPIS_PDF_PODPISZ: 'podpis:pdf-podpisz',
  PODPIS_PDF_PRZERWIJ: 'podpis:pdf-przerwij',
  POZWY_LISTA: 'pozwy:lista',
  POZWY_GET: 'pozwy:get',
  POZWY_DODAJ: 'pozwy:dodaj',
  POZWY_ZAPISZ: 'pozwy:zapisz',
  POZWY_USUN: 'pozwy:usun',
  POZWY_XLS: 'pozwy:xls',
  POZWY_STAWKI_NBP: 'pozwy:stawki-nbp',
  POZWY_STAWKI_ZAPISANE: 'pozwy:stawki-zapisane',
  POZWY_KSIEGOWANIA: 'pozwy:ksiegowania',
  POZWY_DOCX: 'pozwy:docx',
  POZWY_PDF: 'pozwy:pdf',
  POZWY_STATUS: 'pozwy:status',
  POZWY_HISTORIA: 'pozwy:historia',
  POZWY_HISTORIA_POSTEP: 'pozwy:historia-postep',
  PRZEGLADY_STAN: 'przeglady:stan',
  PRZEGLADY_TYP_DODAJ: 'przeglady:typ-dodaj',
  PRZEGLADY_TYP_ZAPISZ: 'przeglady:typ-zapisz',
  PRZEGLADY_TYP_USUN: 'przeglady:typ-usun',
  PRZEGLADY_TYP_KOLEJNOSC: 'przeglady:typ-kolejnosc',
  PRZEGLADY_DODAJ: 'przeglady:dodaj',
  PRZEGLADY_ZAPISZ: 'przeglady:zapisz',
  PRZEGLADY_USUN: 'przeglady:usun',
  PRZEGLADY_WSPOLNOTA: 'przeglady:wspolnota',
  PRZEGLADY_ZALACZNIK_WYBIERZ: 'przeglady:zalacznik-wybierz',
  PRZEGLADY_ZALACZNIK_DODAJ: 'przeglady:zalacznik-dodaj',
  PRZEGLADY_ZALACZNIK_USUN: 'przeglady:zalacznik-usun',
  PRZEGLADY_ZALACZNIK_PODGLAD: 'przeglady:zalacznik-podglad',
  PRZEGLADY_ZALACZNIK_POBIERZ: 'przeglady:zalacznik-pobierz',
  PODPIS_HISTORIA_GET: 'podpis:historia-get',
  PODPIS_HISTORIA_CLEAR: 'podpis:historia-clear',
  KALENDARZ_PDF_EXPORT: 'kalendarz:pdf-export',
  RECORD_ZEBRANIE_POBRANIE: 'zebrania:record-pobranie',
  MAILING_GET_HISTORY: 'mailing:get-history',
  MAILING_CLEAR_HISTORY: 'mailing:clear-history',
  MAILING_GET_FILES_INFO: 'mailing:get-files-info',
  MAILING_CLEANUP_FILES: 'mailing:cleanup-files',
  MAILING_GET_SMTP: 'mailing:get-smtp',
  MAILING_SET_SMTP: 'mailing:set-smtp',
  MAILING_TEST_SMTP: 'mailing:test-smtp',
  GET_APP_USERS: 'kalendarz:get-app-users',
  SET_APP_USER_NAME: 'users:set-name',
  SET_APP_USER_COLOR: 'users:set-color',
  // Poczta (the team's mailbox, read and analysed by the AI)
  POCZTA_GET: 'poczta:get',
  POCZTA_GET_ONE: 'poczta:get-one',
  POCZTA_LICZNIK: 'poczta:licznik',
  POCZTA_ASSIGN: 'poczta:assign',
  POCZTA_CLOSE: 'poczta:close',
  POCZTA_REOPEN: 'poczta:reopen',
  POCZTA_CLOSE_BULK: 'poczta:close-bulk',
  POCZTA_DELETE_SPAM: 'poczta:delete-spam',
  POCZTA_CREATE_TASK: 'poczta:create-task',
  POCZTA_ATTACH_TO_TASK: 'poczta:attach-to-task',
  POCZTA_SET_ADRES: 'poczta:set-adres',
  POCZTA_ORIGINAL: 'poczta:original',
  POCZTA_DOWNLOAD_ATTACHMENT: 'poczta:download-attachment',
  POCZTA_SCAN_NOW: 'poczta:scan-now',
  POCZTA_RETRY_AI: 'poczta:retry-ai',
  POCZTA_GET_SETTINGS: 'poczta:get-settings',
  POCZTA_SET_SETTINGS: 'poczta:set-settings',
  POCZTA_TEST: 'poczta:test',
  POCZTA_MOVE_TO_SHARED: 'poczta:move-to-shared',
  POCZTA_SKRZYNKA_SAVE: 'poczta:skrzynka-save',
  POCZTA_SKRZYNKA_REMOVE: 'poczta:skrzynka-remove',
  POCZTA_SKRZYNKA_TEST: 'poczta:skrzynka-test',
  POCZTA_GET_KOMENTARZE: 'poczta:get-komentarze',
  POCZTA_ADD_KOMENTARZ: 'poczta:add-komentarz',
  POCZTA_DELETE_KOMENTARZ: 'poczta:delete-komentarz',
  POCZTA_CHANGED: 'poczta:changed',
  SET_APP_USER_ZAKRES: 'users:set-zakres',
  SET_APP_USER_POCZTA_WYLACZONA: 'users:set-poczta-wylaczona',
  GET_SPOTKANIA_TYPY: 'kalendarz:get-typy',
  ADD_SPOTKANIE_TYP: 'kalendarz:add-typ',
  UPDATE_SPOTKANIE_TYP: 'kalendarz:update-typ',
  DELETE_SPOTKANIE_TYP: 'kalendarz:delete-typ',
  GET_SPOTKANIA_LOKALIZACJE: 'kalendarz:get-lokalizacje',
  ADD_SPOTKANIE_LOKALIZACJA: 'kalendarz:add-lokalizacja',
  UPDATE_SPOTKANIE_LOKALIZACJA: 'kalendarz:update-lokalizacja',
  DELETE_SPOTKANIE_LOKALIZACJA: 'kalendarz:delete-lokalizacja',
  GET_SPOTKANIA: 'kalendarz:get-spotkania',
  ADD_SPOTKANIE: 'kalendarz:add-spotkanie',
  UPDATE_SPOTKANIE: 'kalendarz:update-spotkanie',
  DELETE_SPOTKANIE: 'kalendarz:delete-spotkanie',
  ACK_SPOTKANIE_TERMIN: 'kalendarz:ack-termin',
  SET_SPOTKANIE_TERMIN_STATUS: 'kalendarz:set-termin-status',
  SET_SPOTKANIE_MATERIALY: 'kalendarz:set-materialy',
  SEND_TEST_MATERIALY_NOTIFICATION: 'notifications:send-test-materialy',
  GET_SPOTKANIA_MAILINGI: 'kalendarz:get-mailingi',
  GET_ZADANIA: 'zadania:get',
  ADD_ZADANIE: 'zadania:add',
  REPORT_RECOGNITION_PROBLEM: 'zadania:report-recognition',
  UPDATE_ZADANIE: 'zadania:update',
  PATCH_ZADANIE: 'zadania:patch',
  MOVE_ZADANIE: 'zadania:move',
  DELETE_ZADANIE: 'zadania:delete',
  ARCHIVE_ZADANIE: 'zadania:archive',
  ZADANIA_PICK_ATTACHMENT: 'zadania:pick-attachment',
  ZADANIA_UPLOAD_ATTACHMENT: 'zadania:upload-attachment',
  ZADANIA_DOWNLOAD_ATTACHMENT: 'zadania:download-attachment',
  ZADANIA_DOWNLOAD_ALL_ATTACHMENTS: 'zadania:download-all-attachments',
  ZADANIA_DISCARD_ATTACHMENTS: 'zadania:discard-attachments',
  ZADANIA_ATTACHMENT_IMAGE: 'zadania:attachment-image',
  ZADANIA_ATTACHMENT_THUMB: 'zadania:attachment-thumb',
  ZADANIA_STORE_ATTACHMENT_THUMB: 'zadania:store-attachment-thumb',
  GET_ZADANIE_KOMENTARZE: 'zadania:get-komentarze',
  GET_ZADANIA_NOTATKI: 'zadania:get-notatki',
  ADD_ZADANIE_NOTATKA: 'zadania:add-notatka',
  DELETE_ZADANIE_NOTATKA: 'zadania:delete-notatka',
  UPDATE_ZADANIE_NOTATKA: 'zadania:update-notatka',
  GET_ZADANIA_KOMENTARZE_PODSUMOWANIE: 'zadania:get-komentarze-podsumowanie',
  ADD_ZADANIE_KOMENTARZ: 'zadania:add-komentarz',
  DELETE_ZADANIE_KOMENTARZ: 'zadania:delete-komentarz',
  CZAT_WIADOMOSCI: 'czat:wiadomosci',
  CZAT_ROZMOWY: 'czat:rozmowy',
  CZAT_PRZECZYTANO: 'czat:przeczytano',
  CZAT_ODCZYTY: 'czat:odczyty',
  CZAT_OBECNI: 'czat:obecni',
  CZAT_Z_OSOBA: 'czat:z-osoba',
  CZAT_GRUPA: 'czat:grupa',
  CZAT_OPUSC: 'czat:opusc',
  CZAT_WYSLIJ: 'czat:wyslij',
  CZAT_USUN: 'czat:usun',
  GET_KS_PRIORYTETY: 'ksiegowania:get-priorytety',
  GET_KS_PRZYPISANIA: 'ksiegowania:get-przypisania',
  SET_KS_PRZYPISANIE: 'ksiegowania:set-przypisanie',
  GET_KS_NIEKSIEGOWALNE: 'ksiegowania:get-nieksiegowalne',
  ADD_KS_NIEKSIEGOWALNE: 'ksiegowania:add-nieksiegowalne',
  REMOVE_KS_NIEKSIEGOWALNE: 'ksiegowania:remove-nieksiegowalne',
  GET_KS_KONTROLE: 'ksiegowania:get-kontrole',
  SET_KS_KONTROLA_DONE: 'ksiegowania:set-kontrola-done',
  SET_KS_KONTROLA_OSOBA: 'ksiegowania:set-kontrola-osoba',
  PREVIEW_KS_KONTROLA: 'ksiegowania:preview-kontrola',
  PREVIEW_KS_SCIAGAWKA: 'ksiegowania:preview-sciagawka',
  ADD_KS_PRIORYTET: 'ksiegowania:add-priorytet',
  SET_KS_PRIORYTET_NOTATKA: 'ksiegowania:set-priorytet-notatka',
  REMOVE_KS_PRIORYTET: 'ksiegowania:remove-priorytet',
  REORDER_KS_PRIORYTETY: 'ksiegowania:reorder-priorytety',
  GET_KS_UWAGI: 'ksiegowania:get-uwagi',
  ADD_KS_UWAGA: 'ksiegowania:add-uwaga',
  UPDATE_KS_UWAGA: 'ksiegowania:update-uwaga',
  SET_KS_UWAGA_RESOLVED: 'ksiegowania:set-uwaga-resolved',
  DELETE_KS_UWAGA: 'ksiegowania:delete-uwaga',
  GET_KS_PLIKI: 'ksiegowania:get-pliki',
  SCAN_KS_PLIKI: 'ksiegowania:scan-pliki',
  RESOLVE_KS_SCAN: 'ksiegowania:resolve-scan',
  DELETE_KS_PLIK: 'ksiegowania:delete-plik',
  PREVIEW_PDF: 'files:preview-pdf',
  AUTH_SIGN_IN: 'auth:sign-in',
  AUTH_SIGN_OUT: 'auth:sign-out',
  AUTH_GET_SESSION: 'auth:get-session',
  AUTH_CONSUME_EXPIRY_NOTICE: 'auth:consume-expiry-notice',
  // E-perf
  GET_SPOTKANIE: 'kalendarz:get-spotkanie',
  GET_ZEBRANIA_STATUS: 'zebrania:get-status',
  GET_ZEBRANIE: 'zebrania:get-one',
  GET_ZADANIE: 'zadania:get-one',
  DATA_CACHE_INVALIDATE: 'data:cache-invalidate',
  // Pliki z historii w chmurze
  ARCHIWUM_STAN: 'archiwum:stan',
  ARCHIWUM_POBIERANIE_ANULUJ: 'archiwum:pobieranie-anuluj',
  // Asystent AI: asking (the answer streams as 'asystent:zdarzenie'), conversations, the limit
  ASYSTENT_ZAPYTAJ: 'asystent:zapytaj',
  ASYSTENT_ZATRZYMAJ: 'asystent:zatrzymaj',
  ASYSTENT_ROZMOWY: 'asystent:rozmowy',
  ASYSTENT_WIADOMOSCI: 'asystent:wiadomosci',
  ASYSTENT_USUN_ROZMOWE: 'asystent:usun-rozmowe',
  ASYSTENT_OCEN: 'asystent:ocen',
  ASYSTENT_LIMIT: 'asystent:limit',
  ASYSTENT_ADMIN_STAN: 'asystent:admin-stan',
  ASYSTENT_USTAW: 'asystent:ustaw',
  ASYSTENT_POPRAWIONE: 'asystent:poprawione',
} as const;

/** True only when both objects have the same keys with the same literal values. */
type SameChannels<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
// A channel added, renamed or removed on one side only fails the main type-check here
// (`false` is not assignable to `true`) instead of failing at run time as an unhandled invoke.
const ipcChannelsInSync: SameChannels<typeof IPC_CHANNELS, typeof SharedTypes.IPC_CHANNELS> = true;
void ipcChannelsInSync;

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Banks
  getBanks: () => ipcRenderer.invoke(IPC_CHANNELS.GET_BANKS),
  addBank: (name: string, converterId: string, accountPrefixes?: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_BANK, name, converterId, accountPrefixes),
  updateBank: (id: number, name: string, converterId: string, accountPrefixes?: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_BANK, id, name, converterId, accountPrefixes),
  deleteBank: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_BANK, id),
  deleteAllBanks: () => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ALL_BANKS),
  importBanksFromFile: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_BANKS_FROM_FILE),
  exportBanksToFile: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_BANKS_TO_FILE),

  // Kontrahenci
  getKontrahenci: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KONTRAHENCI),
  addKontrahent: (nazwa: string, kontoKontrahenta: string, nip?: string, alternativeNames?: string[], typy?: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_KONTRAHENT, nazwa, kontoKontrahenta, nip, alternativeNames, typy),
  updateKontrahent: (id: number, nazwa: string, kontoKontrahenta: string, nip?: string, alternativeNames?: string[], typy?: string[], nieaktywny?: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_KONTRAHENT, id, nazwa, kontoKontrahenta, nip, alternativeNames, typy, nieaktywny),
  setKontrahentNieaktywny: (id: number, nieaktywny: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KONTRAHENT_NIEAKTYWNY, id, nieaktywny),
  deleteKontrahent: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_KONTRAHENT, id),
  deleteAllKontrahenci: () => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ALL_KONTRAHENCI),
  importKontrahenciFromFile: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_KONTRAHENCI_FROM_FILE),
  importKontrahenciFromDOM: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_KONTRAHENCI_FROM_DOM),
  exportKontrahenciToFile: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_KONTRAHENCI_TO_FILE),

  // Adresy
  getAdresy: (fresh?: boolean) => ipcRenderer.invoke(IPC_CHANNELS.GET_ADRESY, fresh),
  addAdres: (
    nazwa: string,
    alternativeNames?: string[],
    swrkIdentifiers?: string[],
    bankId?: number | null,
    accountNumbers?: string[],
    apartmentMappings?: import('../shared/types').ApartmentMapping[],
    accountTypes?: Record<string, number>,
    zgnJednostkaId?: number | null,
    bezZgn?: boolean,
  ) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.ADD_ADRES,
      nazwa,
      alternativeNames,
      swrkIdentifiers,
      bankId,
      accountNumbers,
      apartmentMappings,
      accountTypes,
      zgnJednostkaId,
      bezZgn,
    ),
  updateAdres: (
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
  ) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.UPDATE_ADRES,
      id,
      nazwa,
      alternativeNames,
      swrkIdentifiers,
      bankId,
      accountNumbers,
      apartmentMappings,
      accountTypes,
      zgnJednostkaId,
      bezZgn,
    ),
  deleteAdres: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ADRES, id),
  deleteAllAdresy: () => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ALL_ADRESY),
  importAdresyFromFile: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_ADRESY_FROM_FILE),
  exportAdresyToFile: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_ADRESY_TO_FILE),

  // Konto typy
  getKontoTypy: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KONTO_TYPY),
  addKontoTyp: (name: string, bankAccountSymbol: string, apartmentPrefix: string, isDefault: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_KONTO_TYP, name, bankAccountSymbol, apartmentPrefix, isDefault),
  updateKontoTyp: (id: number, name: string, bankAccountSymbol: string, apartmentPrefix: string, isDefault: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_KONTO_TYP, id, name, bankAccountSymbol, apartmentPrefix, isDefault),
  deleteKontoTyp: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_KONTO_TYP, id),
  importKontoTypyFromFile: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_KONTO_TYPY_FROM_FILE),
  exportKontoTypyToFile: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_KONTO_TYPY_TO_FILE),

  // Converters
  getConverters: () => ipcRenderer.invoke(IPC_CHANNELS.GET_CONVERTERS),

  // Files
  selectFiles: () => ipcRenderer.invoke(IPC_CHANNELS.SELECT_FILES),
  selectPdf: () => ipcRenderer.invoke(IPC_CHANNELS.SELECT_PDF),
  extractPdfText: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.EXTRACT_PDF_TEXT, filePath),
  selectOutputFolder: () => ipcRenderer.invoke(IPC_CHANNELS.SELECT_OUTPUT_FOLDER),
  convertFile: (inputPath: string, bankId: number, fileName: string, adresId?: number | null, accountTypeId?: number | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONVERT_FILE, inputPath, bankId, fileName, adresId, accountTypeId),
  detectAccountNumbers: (inputPath: string, bankId?: number | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.DETECT_ACCOUNT_NUMBERS, inputPath, bankId),
  fileHash: (inputPath: string) => ipcRenderer.invoke(IPC_CHANNELS.FILE_HASH, inputPath),
  statementMonth: (inputPath: string, bankId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.STATEMENT_MONTH, inputPath, bankId),
  statementDropProblem: (inputPath: string, bankId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.STATEMENT_DROP_PROBLEM, inputPath, bankId),
  convertFileWithAI: (inputPath: string, bankId: number, fileName: string, adresId?: number | null, accountTypeId?: number | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONVERT_FILE_WITH_AI, inputPath, bankId, fileName, adresId, accountTypeId),
  cancelConversion: (inputPath: string) => ipcRenderer.invoke(IPC_CHANNELS.CANCEL_CONVERSION, inputPath),
  finalizeConversion: (tempConversionId: string, decisions: any[], unattended?: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.FINALIZE_CONVERSION, tempConversionId, decisions, unattended),
  rerunExpenseAI: (tempConversionId: string, indices: number[], fileName: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.RERUN_EXPENSE_AI, tempConversionId, indices, fileName),
  refreshReviewContractors: (tempConversionId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.REFRESH_REVIEW_CONTRACTORS, tempConversionId),
  touchConversion: (tempConversionId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.TOUCH_CONVERSION, tempConversionId),
  openFile: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.OPEN_FILE, filePath),
  // The path of a dropped file — `File.path` is gone since Electron 32. Empty when
  // the File has no file on disk behind it (e.g. one built in the page).
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },

  // Settings
  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.GET_SETTINGS),
  setOutputFolder: (folderPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_OUTPUT_FOLDER, folderPath),
  setImpexFolder: (folderPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_IMPEX_FOLDER, folderPath),
  setStatementsFolder: (folderPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_STATEMENTS_FOLDER, folderPath),
  setPodatkiFolder: (folderPath: string) => ipcRenderer.invoke(IPC_CHANNELS.SET_PODATKI_FOLDER, folderPath),
  setSwrkFolder: (folderPath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_SWRK_FOLDER, folderPath),
  setDarkMode: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_DARK_MODE, enabled),
  setLanguage: (language: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_LANGUAGE, language),
  setSkipUserApproval: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_SKIP_USER_APPROVAL, enabled),
  setAlwaysUseAI: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_ALWAYS_USE_AI, enabled),
  setAiModel: (model: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_AI_MODEL, model),
  verifyAdminPassword: (password: string) => ipcRenderer.invoke(IPC_CHANNELS.VERIFY_ADMIN_PASSWORD, password),
  setEDeklaracjeSrodowisko: (srodowisko: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_E_DEKLARACJE_SRODOWISKO, srodowisko),
  setZusSrodowisko: (srodowisko: string) => ipcRenderer.invoke(IPC_CHANNELS.SET_ZUS_SRODOWISKO, srodowisko),
  setContractorSortOrder: (sortOrder: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_CONTRACTOR_SORT_ORDER, sortOrder),
  setSidebarCollapsed: (collapsed: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_SIDEBAR_COLLAPSED, collapsed),
  setSidebarOrder: (order: string[] | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_SIDEBAR_ORDER, order),
  setBookingsTileOrder: (order: string[] | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_BOOKINGS_TILE_ORDER, order),
  setBookingsMonth: (monthKey: string) => ipcRenderer.invoke(IPC_CHANNELS.SET_BOOKINGS_MONTH, monthKey),
  setCalendarHoverCard: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_CALENDAR_HOVER_CARD, enabled),
  getInbox: () => ipcRenderer.invoke(IPC_CHANNELS.GET_INBOX),
  /** ids null = all. */
  markInboxRead: (ids: string[] | null) => ipcRenderer.invoke(IPC_CHANNELS.MARK_INBOX_READ, ids),
  deleteInbox: (ids: string[] | null) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_INBOX, ids),
  onInboxChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('inbox:changed', listener);
    return () => ipcRenderer.off('inbox:changed', listener);
  },
  sendTestNotification: () => ipcRenderer.invoke(IPC_CHANNELS.SEND_TEST_NOTIFICATION),
  sendTestMaterialyNotification: (krok: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SEND_TEST_MATERIALY_NOTIFICATION, krok),
  getNotificationPrefs: () => ipcRenderer.invoke(IPC_CHANNELS.GET_NOTIFICATION_PREFS),
  setNotificationPref: (id: string, enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_NOTIFICATION_PREF, id, enabled),
  setLastSeenVersion: (version: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_LAST_SEEN_VERSION, version),
  exportSettings: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_SETTINGS),
  importSettings: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_SETTINGS),

  // History
  getHistory: () => ipcRenderer.invoke(IPC_CHANNELS.GET_HISTORY),
  clearHistory: () => ipcRenderer.invoke(IPC_CHANNELS.CLEAR_HISTORY),
  importHistoryFromFile: () => ipcRenderer.invoke(IPC_CHANNELS.IMPORT_HISTORY_FROM_FILE),
  exportHistoryToFile: () => ipcRenderer.invoke(IPC_CHANNELS.EXPORT_HISTORY_TO_FILE),
  getKsiegowaniaKonwersje: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KS_KONWERSJE),
  setKsiegowanieBookedInDom: (ids: number[], booked: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KS_BOOKED_IN_DOM, ids, booked),
  markKsiegowaniePlikBooked: (plikId: number) => ipcRenderer.invoke(IPC_CHANNELS.MARK_KS_PLIK_BOOKED, plikId),
  undoKsiegowanieManual: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.UNDO_KS_MANUAL, id),
  setKsiegowanieDiscarded: (id: number, discarded: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KS_DISCARDED, id, discarded),

  // Backup
  backupExport: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_EXPORT),
  backupRestore: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE),
  backupGetStatus: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_GET_STATUS),
  backupOpenFolder: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_OPEN_FOLDER),
  archiwumStan: () => ipcRenderer.invoke(IPC_CHANNELS.ARCHIWUM_STAN),
  archiwumAnulujPobieranie: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.ARCHIWUM_POBIERANIE_ANULUJ, id),
  // "Otwórz" downloading a file's cloud copy: its progress, for the download window.
  onArchiwumPobieranie: (callback: (zdarzenie: unknown) => void) => {
    const listener = (_event: unknown, zdarzenie: unknown) => callback(zdarzenie);
    ipcRenderer.on('archiwum:pobieranie', listener);
    return () => ipcRenderer.off('archiwum:pobieranie', listener);
  },

  // Asystent AI
  asystentZapytaj: (pytanie: unknown) => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_ZAPYTAJ, pytanie),
  asystentZatrzymaj: (requestId: string) => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_ZATRZYMAJ, requestId),
  asystentRozmowy: () => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_ROZMOWY),
  asystentWiadomosci: (rozmowaId: number) => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_WIADOMOSCI, rozmowaId),
  asystentUsunRozmowe: (rozmowaId: number) => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_USUN_ROZMOWE, rozmowaId),
  asystentOcen: (wiadomoscId: number, ocena: 1 | -1 | null, komentarz?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_OCEN, wiadomoscId, ocena, komentarz ?? ''),
  asystentLimit: () => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_LIMIT),
  asystentAdminStan: () => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_ADMIN_STAN),
  asystentUstaw: (zmiana: { limitUsd?: number; model?: string }) => ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_USTAW, zmiana),
  asystentPoprawione: (wiadomoscId: number, poprawione: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASYSTENT_POPRAWIONE, wiadomoscId, poprawione),
  onAsystentZdarzenie: (callback: (zdarzenie: unknown) => void) => {
    const listener = (_event: unknown, zdarzenie: unknown) => callback(zdarzenie);
    ipcRenderer.on('asystent:zdarzenie', listener);
    return () => ipcRenderer.off('asystent:zdarzenie', listener);
  },

  // Zaliczki
  zaliczkiSelectPdfs: () => ipcRenderer.invoke(IPC_CHANNELS.ZALICZKI_SELECT_PDFS),
  zaliczkiExtractPdf: (filePath: string, force?: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZALICZKI_EXTRACT_PDF, filePath, force),
  zaliczkiGenerateXlsx: (files: unknown[], year: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZALICZKI_GENERATE_XLSX, files, year),
  zaliczkiCacheStats: () => ipcRenderer.invoke(IPC_CHANNELS.ZALICZKI_CACHE_STATS),
  zaliczkiClearCache: () => ipcRenderer.invoke(IPC_CHANNELS.ZALICZKI_CLEAR_CACHE),
  onZaliczkiProgress: (callback: (progress: unknown) => void) => {
    const listener = (_event: unknown, progress: unknown) => callback(progress);
    ipcRenderer.on('zaliczki:progress', listener);
    return () => ipcRenderer.off('zaliczki:progress', listener);
  },

  // Noty Świadczenia
  notySelectPdfs: () => ipcRenderer.invoke(IPC_CHANNELS.NOTY_SELECT_PDFS),
  notySelectOutputDir: () => ipcRenderer.invoke(IPC_CHANNELS.NOTY_SELECT_OUTPUT_DIR),
  notyConvert: (filePath: string, outputDir: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.NOTY_CONVERT, filePath, outputDir),

  // Scalanie wpłat
  scalanieSelectFiles: () => ipcRenderer.invoke(IPC_CHANNELS.SCALANIE_SELECT_FILES),
  scalanieAnalyzeFile: (filePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SCALANIE_ANALYZE_FILE, filePath),
  scalanieSelectOutputDir: () =>
    ipcRenderer.invoke(IPC_CHANNELS.SCALANIE_SELECT_OUTPUT_DIR),
  scalanieMerge: (files: unknown[], outputDir: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SCALANIE_MERGE, files, outputDir),

  // Homebanking
  homebankingSelectFiles: () => ipcRenderer.invoke(IPC_CHANNELS.HOMEBANKING_SELECT_FILES),
  homebankingAnalyzeFile: (filePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.HOMEBANKING_ANALYZE_FILE, filePath),
  homebankingSelectOutputDir: () =>
    ipcRenderer.invoke(IPC_CHANNELS.HOMEBANKING_SELECT_OUTPUT_DIR),
  homebankingMerge: (files: unknown[], outputDir: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.HOMEBANKING_MERGE, files, outputDir),

  // Odczyty liczników
  odczytySelectFiles: () => ipcRenderer.invoke(IPC_CHANNELS.ODCZYTY_SELECT_FILES),
  odczytyAnalyzeFile: (filePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ODCZYTY_ANALYZE_FILE, filePath),
  odczytySelectOutputDir: () =>
    ipcRenderer.invoke(IPC_CHANNELS.ODCZYTY_SELECT_OUTPUT_DIR),
  odczytyConvert: (filePaths: string[], outputDir: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.ODCZYTY_CONVERT, filePaths, outputDir),
  odczytyGetHistory: () => ipcRenderer.invoke(IPC_CHANNELS.ODCZYTY_GET_HISTORY),
  odczytyClearHistory: () => ipcRenderer.invoke(IPC_CHANNELS.ODCZYTY_CLEAR_HISTORY),

  // Mailing
  mailingGetZgn: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_GET_ZGN),
  mailingAddZgn: (nazwa: string, email: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_ADD_ZGN, nazwa, email),
  mailingUpdateZgn: (id: number, nazwa: string, email: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_UPDATE_ZGN, id, nazwa, email),
  mailingDeleteZgn: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.MAILING_DELETE_ZGN, id),
  setZgnAdresy: (jednostkaId: number, adresIds: number[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_ZGN_ADRESY, jednostkaId, adresIds),
  getZgnPelnomocnicy: () => ipcRenderer.invoke(IPC_CHANNELS.GET_ZGN_PELNOMOCNICY),
  setAdresZarzad: (id: number, zarzad: unknown[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_ADRES_ZARZAD, id, zarzad),
  setRuleCertain: (adresId: number, ruleId: string, certain: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_RULE_CERTAIN, adresId, ruleId, certain),
  rulePastBookings: (adresNazwa: string) => ipcRenderer.invoke(IPC_CHANNELS.RULE_PAST_BOOKINGS, adresNazwa),
  rulePhraseAi: (question: unknown) => ipcRenderer.invoke(IPC_CHANNELS.RULE_PHRASE_AI, question),
  ruleOwnerAi: (question: unknown) => ipcRenderer.invoke(IPC_CHANNELS.RULE_OWNER_AI, question),
  adresyDokumenty: () => ipcRenderer.invoke(IPC_CHANNELS.ADRESY_DOKUMENTY_GET),
  adresDokumentPick: () => ipcRenderer.invoke(IPC_CHANNELS.ADRESY_DOKUMENT_PICK),
  adresDokumentAdd: (token: string, adresId: number, opis: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADRESY_DOKUMENT_ADD, token, adresId, opis),
  adresDokumentUpdate: (id: number, opis: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADRESY_DOKUMENT_UPDATE, id, opis),
  adresDokumentDelete: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.ADRESY_DOKUMENT_DELETE, id),
  adresDokumentPreview: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.ADRESY_DOKUMENT_PREVIEW, id),
  adresDokumentDownload: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.ADRESY_DOKUMENT_DOWNLOAD, id),
  setAdresIdentyfikacja: (id: number, identyfikacja: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_ADRES_IDENTYFIKACJA, id, identyfikacja),
  setAdresPowierzchnie: (id: number, powierzchnie: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_ADRES_POWIERZCHNIE, id, powierzchnie),
  zasilAdresyZDn1: () => ipcRenderer.invoke(IPC_CHANNELS.ADRESY_ZASIL_Z_DN1),
  addZgnPelnomocnik: (jednostkaId: number, imieNazwisko: string, email: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_ZGN_PELNOMOCNIK, jednostkaId, imieNazwisko, email),
  updateZgnPelnomocnik: (id: number, imieNazwisko: string, email: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_ZGN_PELNOMOCNIK, id, imieNazwisko, email),
  deleteZgnPelnomocnik: (id: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.DELETE_ZGN_PELNOMOCNIK, id),
  mailingGetPola: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_GET_POLA),
  mailingAddPole: (
    nazwa: string,
    tekst: string,
    jednostka: string,
    typWartosci: string,
    typ: string | null,
  ) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_ADD_POLE, nazwa, tekst, jednostka, typWartosci, typ),
  mailingUpdatePole: (
    id: number,
    nazwa: string,
    tekst: string,
    jednostka: string,
    typWartosci: string,
    typ: string | null,
  ) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.MAILING_UPDATE_POLE,
      id,
      nazwa,
      tekst,
      jednostka,
      typWartosci,
      typ,
    ),
  mailingDeletePole: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.MAILING_DELETE_POLE, id),
  mailingGetSzablony: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_GET_SZABLONY),
  mailingAddSzablon: (data: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_ADD_SZABLON, data),
  mailingUpdateSzablon: (id: number, data: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_UPDATE_SZABLON, id, data),
  mailingDeleteSzablon: (id: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_DELETE_SZABLON, id),
  mailingSelectAttachments: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_SELECT_ATTACHMENTS),
  mailingSend: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.MAILING_SEND, request),
  mailingGetHistory: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_GET_HISTORY),
  mailingClearHistory: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_CLEAR_HISTORY),
  mailingGetFilesInfo: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_GET_FILES_INFO),
  mailingCleanupFiles: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_CLEANUP_FILES),
  mailingGetSmtp: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_GET_SMTP),
  mailingSetSmtp: (config: unknown) => ipcRenderer.invoke(IPC_CHANNELS.MAILING_SET_SMTP, config),
  mailingTestSmtp: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_TEST_SMTP),
  mailingGetTypy: () => ipcRenderer.invoke(IPC_CHANNELS.MAILING_GET_TYPY),
  mailingAddTyp: (nazwa: string, opis: string, adresaci: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_ADD_TYP, nazwa, opis, adresaci),
  mailingUpdateTyp: (id: number, nazwa: string, opis: string, adresaci: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_UPDATE_TYP, id, nazwa, opis, adresaci),
  mailingDeleteTyp: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.MAILING_DELETE_TYP, id),
  mailingExport: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.MAILING_EXPORT, request),
  mailingShowInFolder: (filePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAILING_SHOW_IN_FOLDER, filePath),
  // The same handler, for any file: nothing about it is specific to mailing.
  showInFolder: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.MAILING_SHOW_IN_FOLDER, filePath),

  // Zebrania
  getZebrania: () => ipcRenderer.invoke(IPC_CHANNELS.GET_ZEBRANIA),
  zebranieFromSpotkanie: (spotkanieId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_FROM_SPOTKANIE, spotkanieId),
  ensureZebranieForSpotkanie: (spotkanieId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_ENSURE_FOR_SPOTKANIE, spotkanieId),
  addZebranie: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.ADD_ZEBRANIE, input),
  updateZebranie: (id: number, input: unknown, expected?: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_ZEBRANIE, id, input, expected ?? null),
  deleteZebranie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ZEBRANIE, id),
  deleteZebranieWersja: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ZEBRANIE_WERSJA, id),
  addZebranieWersja: (zebranieId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_ZEBRANIE_WERSJA, zebranieId),
  updateZebranieWersja: (id: number, input: unknown, expectedUpdatedAt?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_ZEBRANIE_WERSJA, id, input, expectedUpdatedAt ?? null),
  setZebranieDokumentGotowe: (id: number, dokument: string, gotowe: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_ZEBRANIE_DOKUMENT_GOTOWE, id, dokument, gotowe),
  getSprawozdaniaLista: () => ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_SPRAWOZDANIA_LISTA),
  getSprawozdanie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_SPRAWOZDANIE_GET, id),
  attachZebranieSprawozdanie: (wersjaId: number, sprawozdanieId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_WERSJA_ATTACH_SPRAWOZDANIE, wersjaId, sprawozdanieId),
  removeZebranieSprawozdanie: (wersjaId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_WERSJA_REMOVE_SPRAWOZDANIE, wersjaId),
  setSprawozdanieWstep: (cel: unknown, wstep: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_WSTEP, cel, wstep),
  setSprawozdanieLaczenia: (cel: unknown, rodzaj: string, lista: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_WERSJA_SET_SPRAWOZDANIE_LACZENIA, cel, rodzaj, lista),
  proponujLaczeniaSprawozdaniaAi: (cel: unknown, rodzaj: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_SPRAWOZDANIE_LACZENIA_AI, cel, rodzaj),
  napiszWstepSprawozdaniaAi: (cel: unknown, wskazowki: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_SPRAWOZDANIE_WSTEP_AI, cel, wskazowki),
  proponujZaliczkeAi: (plan: unknown, rodzaj: string, wskazowki: string, dataZebrania: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_PLAN_ZALICZKA_AI, plan, rodzaj, wskazowki, dataZebrania),
  setZebranieWersjaPlan: (wersjaId: number, plan: unknown, expected?: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIE_WERSJA_SET_PLAN, wersjaId, plan, expected ?? null),
  getZebraniaWspolnoty: () => ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_WSPOLNOTY_GET),
  setZebraniaWspolnota: (adresNazwa: string, patch: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_WSPOLNOTA_SET, adresNazwa, patch),
  getZebraniaUstawienia: () => ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_USTAWIENIA_GET),
  setZebraniaUstawienia: (value: unknown) => ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_USTAWIENIA_SET, value),
  getPulpitUstawienia: () => ipcRenderer.invoke(IPC_CHANNELS.PULPIT_USTAWIENIA_GET),
  setPulpitUstawienia: (zmiana: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PULPIT_USTAWIENIA_SET, zmiana),
  exportZebranieDokument: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_DOKUMENT_EXPORT, request),
  // Sprawozdania
  importSprawozdania: () => ipcRenderer.invoke(IPC_CHANNELS.SPRAWOZDANIA_IMPORT),
  deleteSprawozdanie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.SPRAWOZDANIE_DELETE, id),
  exportSprawozdanie: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.SPRAWOZDANIE_EXPORT, request),
  exportZebraniePakiet: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.ZEBRANIA_PAKIET_EXPORT, request),
  // Plany gospodarcze
  getPlanyWlasne: () => ipcRenderer.invoke(IPC_CHANNELS.PLANY_WLASNE_GET),
  addPlanWlasny: (nrWsp: number, nazwa: string, plan: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PLAN_WLASNY_ADD, nrWsp, nazwa, plan),
  setPlanWlasny: (id: number, plan: unknown, expected?: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PLAN_WLASNY_SET, id, plan, expected ?? null),
  deletePlanWlasny: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PLAN_WLASNY_DELETE, id),
  exportPlanWlasny: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PLAN_WLASNY_EXPORT, request),
  // Podatki — nieruchomości (DN-1)
  getPodatkiNieruchomosci: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_LISTA),
  addPodatekNieruchomosci: (nip: string, rok: number, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_ADD, nip, rok, dane),
  setPodatekNieruchomosci: (id: number, nip: string, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_SET, id, nip, dane),
  deletePodatekNieruchomosci: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_DELETE, id),
  przeniesPodatkiNaRok: (zRoku: number, naRok: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_PRZENIES, zRoku, naRok),
  importPodatkiXlsx: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_IMPORT),
  exportPodatekPdf: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_PDF, id),
  exportPodatkiPdfWszystkie: (rok: number, ids?: number[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_PDF_WSZYSTKIE, rok, ids),
  setPodatkiDom: (ids: number[], booked: boolean) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_SET_DOM, ids, booked),
  getPodatkiStawki: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_STAWKI_GET),
  setPodatkiStawki: (rok: number, stawki: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_STAWKI_SET, rok, stawki),
  podpiszPodatekPdf: (id: number, wybor: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_PODPISZ, id, wybor),
  podpiszPodatkiPdf: (rok: number, ids: number[], wybor: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_PODPISZ_WIELE, rok, ids, wybor),
  przerwijPodpisPodatkow: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_NIER_PODPISZ_PRZERWIJ),
  onPodatkiPodpisPostep: (callback: (postep: any) => void) => {
    const listener = (_event: unknown, postep: any) => callback(postep);
    ipcRenderer.on('podatki:podpis-postep', listener);
    return () => ipcRenderer.off('podatki:podpis-postep', listener);
  },

  // Podatki — CIT-8
  getPodatkiCit: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_LISTA),
  addPodatekCit: (adresNazwa: string, rok: number, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_ADD, adresNazwa, rok, dane),
  setPodatekCit: (id: number, dane: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_SET, id, dane),
  deletePodatekCit: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_DELETE, id),
  przeniesCitNaRok: (zRoku: number, naRok: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_PRZENIES, zRoku, naRok),
  exportPodatekCitPdf: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_PDF, id),
  exportPodatekCitXml: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_XML, id),
  zapiszPodatkiCitPliki: (rok: number, ids: number[] | undefined, tryb: 'xml' | 'pdf' | 'oba') =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_PLIKI, rok, ids, tryb),
  setPodatkiCitZlozone: (ids: number[], filed: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_SET_ZLOZONE, ids, filed),
  podpiszPodatkiCit: (
    rok: number,
    ids: number[],
    wybor: unknown,
    opcje: { pdfPodpisany: boolean; wyslij: boolean; potwierdzoneKorekty?: number[] },
  ) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_PODPISZ_WIELE, rok, ids, wybor, opcje),
  sprawdzUpoCit: (rok: number, ids?: number[]) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_UPO, rok, ids),
  pobierzUpoCit: (id: number, refId: string) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_UPO_POBIERZ, id, refId),
  rozstrzygnijWysylkeCit: (id: number, at: string, jak: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_WYSYLKA_ROZSTRZYGNIJ, id, at, jak),
  onCitUpo: (callback: (wynik: any) => void) => {
    const listener = (_event: unknown, wynik: any) => callback(wynik);
    ipcRenderer.on('podatki:cit-upo-zmiana', listener);
    return () => ipcRenderer.off('podatki:cit-upo-zmiana', listener);
  },
  przerwijPodpisCit: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_PODPISZ_PRZERWIJ),
  onPodatkiCitPodpisPostep: (callback: (postep: any) => void) => {
    const listener = (_event: unknown, postep: any) => callback(postep);
    ipcRenderer.on('podatki:cit-podpis-postep', listener);
    return () => ipcRenderer.off('podatki:cit-podpis-postep', listener);
  },
  getPodatkiCitUstawienia: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_USTAWIENIA_GET),
  setPodatkiCitUstawienia: (ustawienia: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_USTAWIENIA_SET, ustawienia),
  klasyfikujCitAi: (pozycje: unknown, przyklady?: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_KLASYFIKUJ_AI, pozycje, przyklady),
  przegladPozycjiCit: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_CIT_PRZEGLAD),

  // Podatki — PIT (PIT-11, PIT-4R)
  getPodatkiPit: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_LISTA),
  addPodatekPit: (nip: string, rok: number, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_ADD, nip, rok, dane),
  setPodatekPit: (id: number, nip: string, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_SET, id, nip, dane),
  deletePodatekPit: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_DELETE, id),
  przeniesPitNaRok: (zRoku: number, naRok: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_PRZENIES, zRoku, naRok),
  importPitXml: (rok: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_IMPORT_XML, rok),
  pitExcelSzablon: (rok: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_EXCEL_SZABLON, rok),
  pitExcelWczytaj: (rok: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_EXCEL_WCZYTAJ, rok),
  pitPliki: (rok: number, ids: string[], tryb: 'xml' | 'pdf' | 'oba') =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_PLIKI, rok, ids, tryb),
  setPitZlozone: (ids: string[], zlozone: boolean, numerRef: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_SET_ZLOZONE, ids, zlozone, numerRef),
  podpiszPit: (rok: number, ids: string[], wybor: unknown, opcje: { pdfPodpisany: boolean; wyslij?: boolean; potwierdzoneKorekty?: string[] }) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_PODPISZ_WIELE, rok, ids, wybor, opcje),
  sprawdzUpoPit: (rok: number, ids?: string[]) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_UPO, rok, ids),
  pobierzUpoPit: (dokumentId: string, refId: string) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_UPO_POBIERZ, dokumentId, refId),
  rozstrzygnijWysylkePit: (dokumentId: string, at: string, jak: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_WYSYLKA_ROZSTRZYGNIJ, dokumentId, at, jak),
  onPitUpo: (callback: (wynik: any) => void) => {
    const listener = (_event: unknown, wynik: any) => callback(wynik);
    ipcRenderer.on('podatki:pit-upo-zmiana', listener);
    return () => ipcRenderer.off('podatki:pit-upo-zmiana', listener);
  },
  przerwijPodpisPit: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_PIT_PODPISZ_PRZERWIJ),
  onPodatkiPitPostep: (callback: (postep: any) => void) => {
    const listener = (_event: unknown, postep: any) => callback(postep);
    ipcRenderer.on('podatki:pit-podpis-postep', listener);
    return () => ipcRenderer.off('podatki:pit-podpis-postep', listener);
  },

  // Podatki — ZUS (register, registrations, DRA + RCA + RSA)
  getPodatkiZus: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_LISTA),
  addPodatekZus: (nip: string, dane: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_ADD, nip, dane),
  setPodatekZus: (id: number, dane: unknown, expectedUpdatedAt?: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_SET, id, dane, expectedUpdatedAt),
  deletePodatekZus: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_DELETE, id),
  addZusRozliczenie: (nip: string, okres: string, identyfikator: number, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_ROZL_ADD, nip, okres, identyfikator, dane),
  setZusRozliczenie: (id: number, dane: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_ROZL_SET, id, dane),
  deleteZusRozliczenie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_ROZL_DELETE, id),
  przygotujZus: (okres: string, nips?: string[]) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_PRZYGOTUJ, okres, nips),
  korektaZus: (rozliczenieId: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_KOREKTA, rozliczenieId),
  importZusKedu: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_IMPORT),
  zusPliki: (okres: string, ids: string[], opcje: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_PLIKI, okres, ids, opcje),
  setZusWyslane: (ids: string[], wyslane: boolean) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_SET_WYSLANE, ids, wyslane),
  wyslijZus: (okres: string, ids: string[], wybor: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_WYSLIJ, okres, ids, wybor),
  przerwijWysylkeZus: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_WYSLIJ_PRZERWIJ),
  onZusPostep: (callback: (postep: any) => void) => {
    const listener = (_event: unknown, postep: any) => callback(postep);
    ipcRenderer.on('podatki:zus-postep', listener);
    return () => ipcRenderer.off('podatki:zus-postep', listener);
  },
  sprawdzPotwierdzeniaZus: (wysylkaIds?: number[]) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_POTWIERDZENIA, wysylkaIds),
  pobierzPotwierdzenieZus: (wysylkaId: number) => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_POTWIERDZENIE_POBIERZ, wysylkaId),
  rozstrzygnijWysylkeZus: (wysylkaId: number, jak: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_WYSYLKA_ROZSTRZYGNIJ, wysylkaId, jak),
  onZusPotwierdzenie: (callback: (wynik: any) => void) => {
    const listener = (_event: unknown, wynik: any) => callback(wynik);
    ipcRenderer.on('podatki:zus-potwierdzenie', listener);
    return () => ipcRenderer.off('podatki:zus-potwierdzenie', listener);
  },
  sprawdzPolaczenieZus: () => ipcRenderer.invoke(IPC_CHANNELS.PODATKI_ZUS_POLACZENIE),

  // Claude (MCP)
  getMcpStan: () => ipcRenderer.invoke(IPC_CHANNELS.MCP_STAN),
  setMcpWlaczony: (wlacz: boolean) => ipcRenderer.invoke(IPC_CHANNELS.MCP_WLACZ, wlacz),
  setMcpZapisy: (wlacz: boolean) => ipcRenderer.invoke(IPC_CHANNELS.MCP_ZAPISY, wlacz),
  polaczZClaude: () => ipcRenderer.invoke(IPC_CHANNELS.MCP_POLACZ),
  pokazRozszerzenieClaude: () => ipcRenderer.invoke(IPC_CHANNELS.MCP_POKAZ_PLIK),

  // Podpis kwalifikowany (karta Szafir)
  getPodpisKarta: () => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_KARTA_STAN),
  wskazPodpisBiblioteke: () => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_BIBLIOTEKA_WSKAZ),
  resetPodpisBiblioteke: () => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_BIBLIOTEKA_AUTO),
  // Podpis kwalifikowany — any PDF
  podpisWybierzPdf: () => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_PDF_WYBIERZ),
  podpisAnalizujPdf: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_PDF_ANALIZA, filePath),
  podpisPodpiszPdf: (filePaths: string[], wybor: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PODPIS_PDF_PODPISZ, filePaths, wybor),
  podpisPrzerwijPdf: () => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_PDF_PRZERWIJ),
  onPodpisPdfPostep: (callback: (postep: any) => void) => {
    const listener = (_event: unknown, postep: any) => callback(postep);
    ipcRenderer.on('podpis:pdf-postep', listener);
    return () => ipcRenderer.off('podpis:pdf-postep', listener);
  },
  // Pozwy sądowe
  pozwyLista: () => ipcRenderer.invoke(IPC_CHANNELS.POZWY_LISTA),
  pozwyGet: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_GET, id),
  // Poczta
  pocztaGet: () => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_GET),
  pocztaGetOne: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_GET_ONE, id),
  pocztaGetKomentarze: (wiadomoscId: number) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_GET_KOMENTARZE, wiadomoscId),
  pocztaAddKomentarz: (input: import('../shared/types').PocztaKomentarzInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_ADD_KOMENTARZ, input),
  pocztaDeleteKomentarz: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_DELETE_KOMENTARZ, id),
  pocztaLicznik: () => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_LICZNIK),
  pocztaAssign: (id: number, email: string | null, expectedUpdatedAt: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_ASSIGN, id, email, expectedUpdatedAt),
  pocztaClose: (id: number, status: 'zalatwiona' | 'bez_akcji', expectedUpdatedAt: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_CLOSE, id, status, expectedUpdatedAt),
  pocztaReopen: (id: number, expectedUpdatedAt: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_REOPEN, id, expectedUpdatedAt),
  pocztaCloseBulk: (ids: number[]) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_CLOSE_BULK, ids),
  pocztaDeleteSpam: (ids: number[]) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_DELETE_SPAM, ids),
  pocztaCreateTask: (id: number, input: unknown, expectedUpdatedAt: string, zalaczniki: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_CREATE_TASK, id, input, expectedUpdatedAt, zalaczniki),
  pocztaAttachToTask: (id: number, zadanieId: number, expectedUpdatedAt: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_ATTACH_TO_TASK, id, zadanieId, expectedUpdatedAt),
  pocztaSetAdres: (id: number, adresId: number | null) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_SET_ADRES, id, adresId),
  pocztaOriginal: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_ORIGINAL, id),
  pocztaDownloadAttachment: (id: number, nazwa: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_DOWNLOAD_ATTACHMENT, id, nazwa),
  pocztaScanNow: (klucz?: string) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_SCAN_NOW, klucz),
  pocztaMoveToShared: (id: number, expectedUpdatedAt: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_MOVE_TO_SHARED, id, expectedUpdatedAt),
  pocztaSkrzynkaSave: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_SKRZYNKA_SAVE, input),
  pocztaSkrzynkaRemove: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_SKRZYNKA_REMOVE, id),
  pocztaSkrzynkaTest: (input: unknown) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_SKRZYNKA_TEST, input),
  pocztaRetryAi: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_RETRY_AI, id),
  pocztaGetSettings: () => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_GET_SETTINGS),
  pocztaSetSettings: (patch: { wlaczone: boolean; host: string; port: number }) =>
    ipcRenderer.invoke(IPC_CHANNELS.POCZTA_SET_SETTINGS, patch),
  pocztaTest: () => ipcRenderer.invoke(IPC_CHANNELS.POCZTA_TEST),
  onPocztaChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on(IPC_CHANNELS.POCZTA_CHANGED, listener);
    return () => ipcRenderer.off(IPC_CHANNELS.POCZTA_CHANGED, listener);
  },
  setAppUserZakres: (id: string, zakres: string) => ipcRenderer.invoke(IPC_CHANNELS.SET_APP_USER_ZAKRES, id, zakres),
  setAppUserPocztaWylaczona: (id: string, wylaczona: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_APP_USER_POCZTA_WYLACZONA, id, wylaczona),
  pozwyDodaj: (adresNazwa: string, dane: unknown) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_DODAJ, adresNazwa, dane),
  pozwyZapisz: (id: number, adresNazwa: string, dane: unknown, wczytano: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.POZWY_ZAPISZ, id, adresNazwa, dane, wczytano),
  pozwyUsun: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_USUN, id),
  pozwyXls: (sciezki?: string[]) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_XLS, sciezki),
  pozwyHistoria: (sciezki?: string[]) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_HISTORIA, sciezki),
  onPozwyHistoriaPostep: (callback: (postep: unknown) => void) => {
    const listener = (_event: unknown, postep: unknown) => callback(postep);
    ipcRenderer.on(IPC_CHANNELS.POZWY_HISTORIA_POSTEP, listener);
    return () => ipcRenderer.off(IPC_CHANNELS.POZWY_HISTORIA_POSTEP, listener);
  },
  pozwyStawkiNbp: () => ipcRenderer.invoke(IPC_CHANNELS.POZWY_STAWKI_NBP),
  pozwyStawkiZapisane: () => ipcRenderer.invoke(IPC_CHANNELS.POZWY_STAWKI_ZAPISANE),
  pozwyKsiegowania: (adresNazwa: string, lokal: string, lata: number[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.POZWY_KSIEGOWANIA, adresNazwa, lokal, lata),
  pozwyDocx: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_DOCX, id),
  pozwyPdf: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_PDF, id),
  pozwyStatus: (id: number, status: string) => ipcRenderer.invoke(IPC_CHANNELS.POZWY_STATUS, id, status),
  przegladyStan: () => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_STAN),
  przegladyTypDodaj: (dane: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_TYP_DODAJ, dane),
  przegladyTypZapisz: (id: number, dane: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_TYP_ZAPISZ, id, dane),
  przegladyTypUsun: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_TYP_USUN, id),
  przegladyTypKolejnosc: (ids: number[]) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_TYP_KOLEJNOSC, ids),
  przegladyDodaj: (typId: number, adresId: number, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_DODAJ, typId, adresId, dane),
  przegladyZapisz: (id: number, dane: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_ZAPISZ, id, dane),
  przegladyUsun: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_USUN, id),
  przegladyWspolnota: (typId: number, adresId: number, dane: unknown) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_WSPOLNOTA, typId, adresId, dane),
  przegladyZalacznikWybierz: () => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_WYBIERZ),
  przegladyZalacznikDodaj: (token: string, przegladId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_DODAJ, token, przegladId),
  przegladyZalacznikUsun: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_USUN, id),
  przegladyZalacznikPodglad: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_PODGLAD, id),
  przegladyZalacznikPobierz: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PRZEGLADY_ZALACZNIK_POBIERZ, id),
  podpisGetHistoria: () => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_HISTORIA_GET),
  podpisClearHistoria: () => ipcRenderer.invoke(IPC_CHANNELS.PODPIS_HISTORIA_CLEAR),
  recordZebraniePobranie: (wersjaId: number, materialId: string, pliki: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.RECORD_ZEBRANIE_POBRANIE, wersjaId, materialId, pliki),
  onMailingProgress: (callback: (progress: any) => void) => {
    const listener = (_event: unknown, progress: any) => callback(progress);
    ipcRenderer.on('mailing:progress', listener);
    return () => ipcRenderer.off('mailing:progress', listener);
  },

  // Kalendarz
  getAppUsers: () => ipcRenderer.invoke(IPC_CHANNELS.GET_APP_USERS),
  setAppUserName: (id: string, firstName: string, lastName: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_APP_USER_NAME, id, firstName, lastName),
  setAppUserColor: (id: string, color: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_APP_USER_COLOR, id, color),
  getSpotkaniaTypy: () => ipcRenderer.invoke(IPC_CHANNELS.GET_SPOTKANIA_TYPY),
  addSpotkanieTyp: (
    nazwa: string,
    kolor: string,
    opis: string,
    dniNaDokumenty?: number | null,
  ) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_SPOTKANIE_TYP, nazwa, kolor, opis, dniNaDokumenty ?? null),
  updateSpotkanieTyp: (
    id: number,
    nazwa: string,
    kolor: string,
    opis: string,
    dniNaDokumenty?: number | null,
  ) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.UPDATE_SPOTKANIE_TYP,
      id,
      nazwa,
      kolor,
      opis,
      dniNaDokumenty ?? null,
    ),
  deleteSpotkanieTyp: (id: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.DELETE_SPOTKANIE_TYP, id),
  getSpotkania: () => ipcRenderer.invoke(IPC_CHANNELS.GET_SPOTKANIA),
  exportKalendarzPdf: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.KALENDARZ_PDF_EXPORT, request),
  addSpotkanie: (input: import('../shared/types').SpotkanieInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_SPOTKANIE, input),
  updateSpotkanie: (
    id: number,
    input: import('../shared/types').SpotkanieInput,
    expectedUpdatedAt?: string | null,
  ) => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_SPOTKANIE, id, input, expectedUpdatedAt ?? null),
  deleteSpotkanie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_SPOTKANIE, id),
  ackSpotkanieTermin: (id: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.ACK_SPOTKANIE_TERMIN, id),
  setSpotkanieTerminStatus: (id: number, status: 'potwierdzony' | 'wstepny') =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_SPOTKANIE_TERMIN_STATUS, id, status),
  setSpotkanieMaterialy: (id: number, status: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_SPOTKANIE_MATERIALY, id, status),
  getSpotkaniaMailingi: () => ipcRenderer.invoke(IPC_CHANNELS.GET_SPOTKANIA_MAILINGI),
  getZadania: () => ipcRenderer.invoke(IPC_CHANNELS.GET_ZADANIA),
  reportRecognitionProblem: (request: import('../shared/recognition-report').RecognitionReportRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.REPORT_RECOGNITION_PROBLEM, request),
  addZadanie: (input: import('../shared/types').ZadanieInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_ZADANIE, input),
  updateZadanie: (id: number, input: import('../shared/types').ZadanieInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_ZADANIE, id, input),
  patchZadanie: (id: number, patch: import('../shared/types').ZadaniePatch) =>
    ipcRenderer.invoke(IPC_CHANNELS.PATCH_ZADANIE, id, patch),
  moveZadanie: (
    id: number,
    status: import('../shared/types').ZadanieStatus,
    orderedIds: number[],
  ) => ipcRenderer.invoke(IPC_CHANNELS.MOVE_ZADANIE, id, status, orderedIds),
  deleteZadanie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ZADANIE, id),
  archiveZadanie: (id: number, archived: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.ARCHIVE_ZADANIE, id, archived),
  zadaniaPickAttachment: () => ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_PICK_ATTACHMENT),
  zadaniaUploadAttachment: (token: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_UPLOAD_ATTACHMENT, token),
  zadaniaDownloadAttachment: (zalacznik: { sciezka: string; nazwa: string }) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_DOWNLOAD_ATTACHMENT, zalacznik),
  zadaniaDownloadAllAttachments: (zalaczniki: { sciezka: string; nazwa: string }[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_DOWNLOAD_ALL_ATTACHMENTS, zalaczniki),
  zadaniaDiscardAttachments: (paths: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_DISCARD_ATTACHMENTS, paths),
  zadaniaAttachmentImage: (sciezka: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_ATTACHMENT_IMAGE, sciezka),
  zadaniaAttachmentThumb: (sciezka: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_ATTACHMENT_THUMB, sciezka),
  zadaniaStoreAttachmentThumb: (sciezka: string, bytes: Uint8Array) =>
    ipcRenderer.invoke(IPC_CHANNELS.ZADANIA_STORE_ATTACHMENT_THUMB, sciezka, bytes),
  /** A notification about Księgowania (priority, note) was clicked — open the dashboard. */
  onOpenKsiegowania: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('ksiegowania:open', listener);
    return () => ipcRenderer.off('ksiegowania:open', listener);
  },
  /** A notification about a mail assigned to me was clicked — open Poczta. */
  onOpenPoczta: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('poczta:open', listener);
    return () => ipcRenderer.off('poczta:open', listener);
  },
  /** A chat notification was clicked — open that conversation (null: the list). */
  onOpenCzat: (callback: (rozmowaId: number | null) => void) => {
    const listener = (_: unknown, rozmowaId: number | null) => callback(rozmowaId);
    ipcRenderer.on('czat:open', listener);
    return () => ipcRenderer.off('czat:open', listener);
  },
  /** A notification about a meeting (its materials) was clicked — open it in Kalendarz. */
  onOpenSpotkanie: (callback: (spotkanieId: number) => void) => {
    const listener = (_: unknown, spotkanieId: number) => callback(spotkanieId);
    ipcRenderer.on('kalendarz:open', listener);
    return () => ipcRenderer.off('kalendarz:open', listener);
  },
  getZadaniaKomentarzePodsumowanie: () =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_ZADANIA_KOMENTARZE_PODSUMOWANIE),
  getZadaniaNotatki: () => ipcRenderer.invoke(IPC_CHANNELS.GET_ZADANIA_NOTATKI),
  addZadanieNotatka: (tresc: string) => ipcRenderer.invoke(IPC_CHANNELS.ADD_ZADANIE_NOTATKA, tresc),
  updateZadanieNotatka: (id: number, tresc: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_ZADANIE_NOTATKA, id, tresc),
  deleteZadanieNotatka: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_ZADANIE_NOTATKA, id),
  getZadanieKomentarze: (zadanieId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_ZADANIE_KOMENTARZE, zadanieId),
  addZadanieKomentarz: (input: import('../shared/types').ZadanieKomentarzInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_ZADANIE_KOMENTARZ, input),
  deleteZadanieKomentarz: (id: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.DELETE_ZADANIE_KOMENTARZ, id),
  // Czat
  czatWiadomosci: (zakres: import('../shared/types').CzatZakres) =>
    ipcRenderer.invoke(IPC_CHANNELS.CZAT_WIADOMOSCI, zakres),
  czatRozmowy: () => ipcRenderer.invoke(IPC_CHANNELS.CZAT_ROZMOWY),
  czatPrzeczytano: (rozmowaId: number, id: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.CZAT_PRZECZYTANO, rozmowaId, id),
  czatOdczyty: (rozmowaId: number) => ipcRenderer.invoke(IPC_CHANNELS.CZAT_ODCZYTY, rozmowaId),
  czatObecni: () => ipcRenderer.invoke(IPC_CHANNELS.CZAT_OBECNI),
  czatZOsoba: (email: string) => ipcRenderer.invoke(IPC_CHANNELS.CZAT_Z_OSOBA, email),
  czatGrupa: (input: import('../shared/types').CzatGrupaInput) => ipcRenderer.invoke(IPC_CHANNELS.CZAT_GRUPA, input),
  czatOpusc: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.CZAT_OPUSC, id),
  czatWyslij: (rozmowaId: number, tresc: string, mentions: string[], pliki: import('../shared/types').CzatPlik[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.CZAT_WYSLIJ, rozmowaId, tresc, mentions, pliki),
  czatUsun: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.CZAT_USUN, id),
  /**
   * A system notification about a task was clicked — open the board, on that
   * task when the notification was about one.
   */
  onOpenZadania: (callback: (zadanieId?: number) => void) => {
    const listener = (_event: unknown, zadanieId?: number) =>
      callback(typeof zadanieId === 'number' ? zadanieId : undefined);
    ipcRenderer.on('zadania:open', listener);
    return () => ipcRenderer.off('zadania:open', listener);
  },

  // Księgowania: priorities with a note, and notes on a community
  getKsiegowaniaPriorytety: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KS_PRIORYTETY),
  getKsiegowaniaPrzypisania: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KS_PRZYPISANIA),
  setKsiegowaniePrzypisanie: (monthKey: string, adresId: number | null, adresNazwa: string, email: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KS_PRZYPISANIE, monthKey, adresId, adresNazwa, email),
  getKsiegowaniaNieksiegowalne: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KS_NIEKSIEGOWALNE),
  addKsiegowanieNieksiegowalne: (monthKey: string, adresId: number | null, adresNazwa: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_KS_NIEKSIEGOWALNE, monthKey, adresId, adresNazwa),
  removeKsiegowanieNieksiegowalne: (monthKey: string, adresNazwa: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.REMOVE_KS_NIEKSIEGOWALNE, monthKey, adresNazwa),
  getKsiegowaniaKontrole: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KS_KONTROLE),
  setKsiegowanieKontrolaDone: (id: number, done: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KS_KONTROLA_DONE, id, done),
  setKsiegowanieKontrolaOsoba: (id: number, email: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KS_KONTROLA_OSOBA, id, email),
  previewKsiegowanieKontrola: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.PREVIEW_KS_KONTROLA, id),
  previewKsiegowaniaSciagawka: () => ipcRenderer.invoke(IPC_CHANNELS.PREVIEW_KS_SCIAGAWKA),
  addKsiegowaniePriorytet: (monthKey: string, adresId: number | null, adresNazwa: string, notatka: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_KS_PRIORYTET, monthKey, adresId, adresNazwa, notatka),
  setKsiegowaniePriorytetNotatka: (id: number, notatka: string, mentions: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KS_PRIORYTET_NOTATKA, id, notatka, mentions),
  removeKsiegowaniePriorytet: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.REMOVE_KS_PRIORYTET, id),
  reorderKsiegowaniaPriorytety: (monthKey: string, orderedIds: number[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.REORDER_KS_PRIORYTETY, monthKey, orderedIds),
  getKsiegowaniaUwagi: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KS_UWAGI),
  addKsiegowanieUwaga: (adresId: number | null, adresNazwa: string, tresc: string, mentions: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_KS_UWAGA, adresId, adresNazwa, tresc, mentions),
  updateKsiegowanieUwaga: (id: number, tresc: string, mentions: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_KS_UWAGA, id, tresc, mentions),
  setKsiegowanieUwagaResolved: (id: number, resolved: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_KS_UWAGA_RESOLVED, id, resolved),
  deleteKsiegowanieUwaga: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_KS_UWAGA, id),
  getKsiegowaniaPliki: () => ipcRenderer.invoke(IPC_CHANNELS.GET_KS_PLIKI),
  scanKsiegowaniaPliki: (monthKey: string) => ipcRenderer.invoke(IPC_CHANNELS.SCAN_KS_PLIKI, monthKey),
  resolveKsiegowaniaScan: (decisions: { id: string; decision: string }[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.RESOLVE_KS_SCAN, decisions),
  deleteKsiegowaniePlik: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.DELETE_KS_PLIK, id),
  previewPdf: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.PREVIEW_PDF, filePath),
  getSpotkaniaLokalizacje: () => ipcRenderer.invoke(IPC_CHANNELS.GET_SPOTKANIA_LOKALIZACJE),
  addSpotkanieLokalizacja: (nazwa: string, adres: string, opis: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADD_SPOTKANIE_LOKALIZACJA, nazwa, adres, opis),
  updateSpotkanieLokalizacja: (id: number, nazwa: string, adres: string, opis: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_SPOTKANIE_LOKALIZACJA, id, nazwa, adres, opis),
  deleteSpotkanieLokalizacja: (id: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.DELETE_SPOTKANIE_LOKALIZACJA, id),

  // App info
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.GET_APP_VERSION),
  getSupabaseTarget: (): Promise<SharedTypes.SupabaseTargetInfo> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_SUPABASE_TARGET),

  // Zoom controls
  zoomIn: () => ipcRenderer.invoke(IPC_CHANNELS.ZOOM_IN),
  zoomOut: () => ipcRenderer.invoke(IPC_CHANNELS.ZOOM_OUT),
  zoomReset: () => ipcRenderer.invoke(IPC_CHANNELS.ZOOM_RESET),

  // Auth (Supabase)
  authSignIn: (email: string, password: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_IN, email, password),
  authSignOut: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_SIGN_OUT),
  authGetSession: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_GET_SESSION),
  authConsumeExpiryNotice: () =>
    ipcRenderer.invoke(IPC_CHANNELS.AUTH_CONSUME_EXPIRY_NOTICE),
  onSessionExpired: (callback: (info: { message: string }) => void) => {
    const listener = (_event: unknown, info: { message: string }) => callback(info);
    ipcRenderer.on('auth:session-expired', listener);
    return () => ipcRenderer.off('auth:session-expired', listener);
  },

  platform: process.platform,

  // Auto-updater
  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.CHECK_FOR_UPDATES),
  downloadUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_UPDATE),
  getPendingUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.GET_PENDING_UPDATE),
  openDownloadsFolder: () => ipcRenderer.invoke(IPC_CHANNELS.OPEN_DOWNLOADS_FOLDER),
  downloadInstaller: () => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD_INSTALLER),
  onInstallerDownloadProgress: (callback: (percent: number) => void) => {
    const listener = (_event: unknown, percent: number) => callback(percent);
    ipcRenderer.on('installer-download-progress', listener);
    return () => ipcRenderer.off('installer-download-progress', listener);
  },
  openLogsFolder: () => ipcRenderer.invoke(IPC_CHANNELS.OPEN_LOGS_FOLDER),
  onUpdateAvailable: (callback: (info: any) => void) => {
    const listener = (_event: unknown, info: any) => callback(info);
    ipcRenderer.on('update-available', listener);
    return () => ipcRenderer.off('update-available', listener);
  },
  onUpdateDownloaded: (callback: (info: any) => void) => {
    const listener = (_event: unknown, info: any) => callback(info);
    ipcRenderer.on('update-downloaded', listener);
    return () => ipcRenderer.off('update-downloaded', listener);
  },
  onUpdateNotAvailable: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('update-not-available', listener);
    return () => ipcRenderer.off('update-not-available', listener);
  },
  onUpdateError: (callback: (error: UpdateErrorEvent) => void) => {
    const listener = (_event: unknown, error: UpdateErrorEvent) => callback(error);
    ipcRenderer.on('update-error', listener);
    return () => ipcRenderer.off('update-error', listener);
  },
  restartApp: () => ipcRenderer.invoke(IPC_CHANNELS.RESTART_APP),
  onDownloadProgress: (callback: (progress: any) => void) => {
    const listener = (_event: unknown, progress: any) => callback(progress);
    ipcRenderer.on('download-progress', listener);
    return () => ipcRenderer.off('download-progress', listener);
  },
  onConversionProgress: (callback: (progress: any) => void) => {
    const listener = (_event: unknown, progress: any) => callback(progress);
    ipcRenderer.on('conversion:progress', listener);
    return () => ipcRenderer.off('conversion:progress', listener);
  },
  onScanProgress: (callback: (progress: any) => void) => {
    const listener = (_event: unknown, progress: any) => callback(progress);
    ipcRenderer.on('ksiegowania:scan-progress', listener);
    return () => ipcRenderer.off('ksiegowania:scan-progress', listener);
  },
  onBackupCreated: (callback: (info: any) => void) => {
    const listener = (_event: unknown, info: any) => callback(info);
    ipcRenderer.on('backup:auto-created', listener);
    return () => ipcRenderer.off('backup:auto-created', listener);
  },
  // E-perf: one meeting by id, and the Zebrania entries' newest-version status only.
  getSpotkanie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.GET_SPOTKANIE, id),
  getZebraniaStatus: () => ipcRenderer.invoke(IPC_CHANNELS.GET_ZEBRANIA_STATUS),
  getZebranie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.GET_ZEBRANIE, id),
  getZadanie: (id: number) => ipcRenderer.invoke(IPC_CHANNELS.GET_ZADANIE, id),
  invalidateDataCache: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_CACHE_INVALIDATE),
});
