/**
 * The "Księgowanie" card of a mail (variant A): what the Pulpit holds for the
 * mail's community in one month — the pinned statement and PDF, whether the
 * statement is converted and posted, who posts, the open notes. Read only: it
 * shows the Pulpit's own data (see `shared/poczta-ksiegowanie`) and opens its
 * files; it reads no transaction.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { monthLabel, shiftMonthKey } from '../../shared/bookings';
import {
  chipStan,
  ksiegowanieNaMiesiac,
  type KsiegowanieDane,
  type KsiegowanieKarta,
} from '../../shared/poczta-ksiegowanie';
import { joinScanPath } from '../../shared/statement-scan';
import type {
  Bank,
  ConversionHistory,
  KsiegowanieNieksiegowalne,
  KsiegowaniePlik,
  KsiegowaniePriorytet,
  KsiegowaniePrzypisanie,
  KsiegowanieUwaga,
} from '../../shared/types';
import { translations } from '../translations';
import Icon from './Icon';
import Loader from './Loader';
import { useNotify } from './Notifications';

type T = (typeof translations)['pl'];

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/* --------------------------------- Data --------------------------------- */

/**
 * The Pulpit's lists, loaded once when something on screen needs them (`enabled`)
 * and again on `reload`. The extras (priorities, notes, assignments…) fail soft,
 * like on the Pulpit itself — a table not yet migrated must not hide the card.
 */
export function usePulpitKsiegowania(enabled: boolean) {
  const [dane, setDane] = useState<KsiegowanieDane | null>(null);
  const [folder, setFolder] = useState('');
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    const ticket = ++seq.current;
    setLoading(true);
    try {
      const [history, adresy, priorytety, uwagi, pliki, settings, przypisania, banki, nieksiegowalne] =
        await Promise.all([
          window.electronAPI.getKsiegowaniaKonwersje().catch(() => [] as ConversionHistory[]),
          window.electronAPI.getAdresy(),
          window.electronAPI.getKsiegowaniaPriorytety().catch(() => [] as KsiegowaniePriorytet[]),
          window.electronAPI.getKsiegowaniaUwagi().catch(() => [] as KsiegowanieUwaga[]),
          window.electronAPI.getKsiegowaniaPliki().catch(() => [] as KsiegowaniePlik[]),
          window.electronAPI.getSettings().catch(() => null),
          window.electronAPI.getKsiegowaniaPrzypisania().catch(() => [] as KsiegowaniePrzypisanie[]),
          window.electronAPI.getBanks().catch(() => [] as Bank[]),
          window.electronAPI.getKsiegowaniaNieksiegowalne().catch(() => [] as KsiegowanieNieksiegowalne[]),
        ]);
      if (seq.current !== ticket) return;
      setDane({ history, adresy, priorytety, uwagi, pliki, banki, przypisania, nieksiegowalne });
      setFolder(settings?.statementsFolder ?? '');
    } catch {
      // The card then stays empty; the Pulpit itself reports a broken connection.
    } finally {
      if (seq.current === ticket) setLoading(false);
    }
  }, []);

  const requested = useRef(false);
  useEffect(() => {
    if (!enabled || requested.current) return;
    requested.current = true;
    void reload();
  }, [enabled, reload]);

  const karta = useMemo(() => (dane ? ksiegowanieNaMiesiac(dane) : null), [dane]);
  return { karta, folder, loading, loaded: dane != null, reload };
}

/* --------------------------------- Chip --------------------------------- */

interface ChipProps {
  t: T;
  locale: string;
  monthKey: string;
  karta: KsiegowanieKarta | null;
}

/** The row's one-glance verdict: "Księgowanie: listopad 2026 · wyciąg ✔ / brak wyciągu". Nothing until the Pulpit's data arrives. */
export const KsiegowanieChip: React.FC<ChipProps> = ({ t, locale, monthKey, karta }) => {
  if (!karta) return null;
  const stan = chipStan(karta);
  const month = monthLabel(monthKey, locale);
  const text =
    stan === 'wyciag' ? t.pocztaKsChipOk : stan === 'nieksiegowalna' ? t.pocztaKsChipNone : t.pocztaKsChipMissing;
  const tip =
    stan === 'wyciag' ? t.pocztaKsChipTipOk : stan === 'nieksiegowalna' ? t.pocztaKsChipTipNone : t.pocztaKsChipTipMissing;
  return (
    <span className={`ksieg-files-badge poczta-ks-chip poczta-ks-chip--${stan}`} data-tip={tip}>
      <Icon name="book" size={11} />
      <span className="poczta-ks-chip__text">{fill(text, { month })}</span>
    </span>
  );
};

/* --------------------------------- Box ---------------------------------- */

interface BoxProps {
  t: T;
  locale: string;
  monthKey: string;
  /** Where the month came from: the mail itself, the "month before the mail" guess, or the viewer's own pick. */
  zrodlo: 'mail' | 'domyslny' | 'reczny';
  karta: KsiegowanieKarta | null;
  loading: boolean;
  /** The statements folder (empty = not set), for opening the files. */
  folder: string;
  adresNazwa: string;
  whoLabel: (email: string | null) => string;
  onMonth: (monthKey: string) => void;
  onResetMonth: () => void;
  onReload: () => void;
  onOpenPulpit?: (monthKey: string, adresNazwa: string) => void;
  /** Hides a card that was pinned by hand (the automatic one stays). */
  onHide?: () => void;
}

export const KsiegowanieBox: React.FC<BoxProps> = ({
  t,
  locale,
  monthKey,
  zrodlo,
  karta,
  loading,
  folder,
  adresNazwa,
  whoLabel,
  onMonth,
  onResetMonth,
  onReload,
  onOpenPulpit,
  onHide,
}) => {
  const notify = useNotify();

  const open = async (relPath: string, pdf: boolean) => {
    if (!folder) {
      notify.warning(t.ksConvertNoFolder);
      return;
    }
    const path = joinScanPath(folder, relPath);
    const ok = pdf ? await window.electronAPI.previewPdf(path) : await window.electronAPI.openFile(path);
    if (!ok) notify.error(t.fileNotFound);
  };

  const sourceLabel =
    zrodlo === 'mail' ? t.pocztaKsMonthFromMail : zrodlo === 'domyslny' ? t.pocztaKsMonthDefault : t.pocztaKsMonthChanged;

  const stanLabel = (stan: KsiegowanieKarta['stan']) =>
    stan === 'done' ? t.ksStateDone : stan === 'partial' ? t.ksStatePartial : stan === 'todo' ? t.ksStateTodo : t.ksStateMissing;

  return (
    <section className="poczta-ks" aria-label={t.pocztaKsTitle}>
      <header className="poczta-ks__head">
        <span className="poczta-section-label">
          <Icon name="book" size={13} /> {t.pocztaKsTitle}
        </span>
        <div className="poczta-ks__month">
          <button
            type="button"
            className="poczta-ks__nav"
            onClick={() => onMonth(shiftMonthKey(monthKey, -1))}
            data-tip={t.pocztaKsMonthPrev}
            aria-label={t.pocztaKsMonthPrev}
          >
            <Icon name="chevron-left" size={14} />
          </button>
          <strong className="poczta-ks__month-name">{monthLabel(monthKey, locale)}</strong>
          <button
            type="button"
            className="poczta-ks__nav"
            onClick={() => onMonth(shiftMonthKey(monthKey, 1))}
            data-tip={t.pocztaKsMonthNext}
            aria-label={t.pocztaKsMonthNext}
          >
            <Icon name="chevron-right" size={14} />
          </button>
          <span className={`poczta-ks__source${zrodlo === 'mail' ? '' : ' is-guess'}`}>{sourceLabel}</span>
          {zrodlo !== 'mail' && (
            <button type="button" className="poczta-link" onClick={onResetMonth}>
              {t.pocztaKsMonthReset}
            </button>
          )}
        </div>
        <div className="poczta-ks__tools">
          <button
            type="button"
            className="poczta-ks__nav"
            onClick={onReload}
            disabled={loading}
            data-tip={t.pocztaKsRefresh}
            aria-label={t.pocztaKsRefresh}
          >
            <Icon name="refresh" size={14} />
          </button>
          {onHide && (
            <button type="button" className="poczta-link" onClick={onHide}>
              {t.pocztaKsHide}
            </button>
          )}
        </div>
      </header>

      {!karta ? (
        loading ? (
          <Loader label={t.pocztaKsLoading} />
        ) : (
          <p className="poczta-ks__empty">{t.pocztaKsNoCard}</p>
        )
      ) : (
        <div className="poczta-ks__body">
          <div className="poczta-ks__facts">
            <span className="poczta-ks__fact">
              {t.pocztaKsState}: <strong>{stanLabel(karta.stan)}</strong>
            </span>
            <span className="poczta-ks__fact">
              {t.pocztaKsWho}: <strong>{karta.kto ? whoLabel(karta.kto) : t.pocztaKsWhoNone}</strong>
            </span>
            {karta.plikiKsiegowe > 0 && (
              <span className="poczta-ks__fact">
                {fill(t.pocztaKsFiles, { booked: karta.zaksiegowane, total: karta.plikiKsiegowe })}
              </span>
            )}
          </div>

          {karta.nieksiegowalna && <p className="poczta-ks__note">{t.pocztaKsNonbookable}</p>}

          <div className="poczta-ks__group">
            <span className="poczta-ks__label">{t.pocztaKsStatements}</span>
            {karta.wyciagi.length === 0 ? (
              <p className="poczta-ks__empty">{t.pocztaKsNoStatement}</p>
            ) : (
              <ul className="poczta-ks__files">
                {karta.wyciagi.map((w) => (
                  <li key={w.plikId} className="poczta-ks__file">
                    <button
                      type="button"
                      className="poczta-link poczta-ks__file-name"
                      onClick={() => void open(w.relPath, false)}
                      data-tip={t.pocztaKsOpenFile}
                    >
                      <Icon name="file-text" size={13} /> {w.fileName}
                    </button>
                    <span className="poczta-ks__file-meta">
                      {[w.bankName, w.accountTypeName].filter(Boolean).join(' · ')}
                    </span>
                    <span className="poczta-ks__marks">
                      <span className={`poczta-tag${w.skonwertowany ? ' poczta-tag--ok' : ''}`}>
                        {w.skonwertowany ? t.pocztaKsConverted : t.pocztaKsNotConverted}
                      </span>
                      {w.zaksiegowany && <span className="poczta-tag poczta-tag--ok">{t.pocztaKsPosted}</span>}
                      {w.maPdf && <span className="poczta-tag">{t.pocztaKsHasPdf}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {karta.pdfy.length > 0 && (
            <div className="poczta-ks__group">
              <span className="poczta-ks__label">{t.pocztaKsPdfs}</span>
              <ul className="poczta-ks__files">
                {karta.pdfy.map((p) => (
                  <li key={p.plikId} className="poczta-ks__file">
                    <button
                      type="button"
                      className="poczta-link poczta-ks__file-name"
                      onClick={() => void open(p.relPath, true)}
                      data-tip={t.pocztaKsPreviewPdf}
                    >
                      <Icon name="file-text" size={13} /> {p.fileName}
                    </button>
                    <span className="poczta-ks__file-meta">{p.accountTypeName ?? ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {karta.uwagi.length > 0 && (
            <div className="poczta-ks__group">
              <span className="poczta-ks__label">
                {t.pocztaKsNotes} ({karta.uwagi.length})
              </span>
              <ul className="poczta-ks__notes">
                {karta.uwagi.map((u) => (
                  <li key={u.id}>
                    {u.tresc} <span className="poczta-ks__file-meta">— {whoLabel(u.createdBy)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {onOpenPulpit && (
        <div className="poczta-ks__foot">
          <button
            type="button"
            className="button"
            onClick={() => onOpenPulpit(monthKey, karta?.nazwa ?? adresNazwa)}
            data-tip={t.pocztaKsOpenPulpitHint}
          >
            {t.pocztaKsOpenPulpit} <Icon name="arrow-right" size={14} />
          </button>
        </div>
      )}
    </section>
  );
};
