import React, { useCallback, useEffect, useState } from 'react';
import { ArchiwumStan } from '../../shared/types';
import { formatBytes } from '../../shared/zadania';
import { translations, Language } from '../translations';
import { FormSection } from './FormSection';
import Icon from './Icon';
import Loader from './Loader';

interface Props {
  language: Language;
}

/**
 * Settings → Administration: the cloud copies of the files history points at.
 * Read-only. The copies are made in the background by the main process
 * (`src/main/archiwum.ts`); this card only shows how full the project's storage
 * is, how far the clean-up keeps it from the limit, and what waits here.
 */
const ArchiwumCard: React.FC<Props> = ({ language }) => {
  const t = translations[language];
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const [stan, setStan] = useState<ArchiwumStan | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      setStan(await window.electronAPI.archiwumStan());
    } catch {
      // The state is a courtesy: when it cannot be read, the card says so.
      setStan(null);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const date = (iso: string | null | undefined): string =>
    iso ? new Date(iso).toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' }) : '—';
  const percent = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

  const paused: string | null = !stan
    ? null
    : stan.wstrzymane === 'brak-sql'
      ? t.archNoSql
      : stan.wstrzymane === 'wylaczone'
        ? t.archOff
        : stan.wstrzymane === 'brak-sesji'
          ? t.archNoSession
          : stan.wstrzymane === 'pelne'
            ? t.archFull
            : null;

  const used = stan?.zajete ?? null;
  const usedPercent = stan && used !== null ? percent(used, stan.limit) : null;

  return (
    <FormSection
      collapsible
      defaultCollapsed
      icon="archive"
      title={t.archTitle}
      description={t.archDesc}
      aside={
        <div className="form-section__actions">
          <button type="button" className="button button-small button-subtle" onClick={() => void refresh()} disabled={busy}>
            <Icon name="refresh" size={13} className={busy ? 'icon-spin' : undefined} /> {t.archRefresh}
          </button>
        </div>
      }
    >
      {!stan && busy ? (
        <Loader inline label={t.archTitle} />
      ) : !stan ? (
        <div className="callout callout--muted">
          <Icon name="alert-circle" size={16} />
          <div className="callout__body">{t.archUnreadable}</div>
        </div>
      ) : (
        <>
          {paused && (
            <div className="callout callout--warning">
              <Icon name="alert-triangle" size={16} />
              <div className="callout__body">{paused}</div>
            </div>
          )}
          {used !== null && usedPercent !== null && (
            <div className="archiwum-usage">
              <div className="archiwum-usage__label">
                {t.archUsage
                  .replace('{used}', formatBytes(used))
                  .replace('{limit}', formatBytes(stan.limit))
                  .replace('{percent}', String(usedPercent))}
              </div>
              <div
                className={`archiwum-usage__bar${used >= stan.progPorzadkow ? ' archiwum-usage__bar--high' : ''}`}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(usedPercent, 100)}
              >
                <span style={{ width: `${Math.min(usedPercent, 100)}%` }} />
              </div>
            </div>
          )}
          <dl className="facts">
            <dt>{t.archFiles}</dt>
            <dd>
              {stan.plikow ?? '—'}
              {stan.archiwum !== null && ` (${formatBytes(stan.archiwum)})`}
            </dd>
            <dt>{t.archOldest}</dt>
            <dd>{date(stan.najstarszyWpis)}</dd>
            <dt>{t.archQueue}</dt>
            <dd>{stan.kolejka}</dd>
            <dt>{t.archLastCleanup}</dt>
            <dd>
              {stan.ostatniePorzadki
                ? t.archCleanupDone
                    .replace('{date}', date(stan.ostatniePorzadki.at))
                    .replace('{files}', String(stan.ostatniePorzadki.plikow))
                    .replace('{freed}', formatBytes(stan.ostatniePorzadki.zwolnione))
                : t.archCleanupNever}
            </dd>
          </dl>
          <div className="callout callout--muted">
            <Icon name="info" size={16} />
            <div className="callout__body">
              {t.archRule
                .replace('{start}', String(percent(stan.progPorzadkow, stan.limit)))
                .replace('{target}', String(percent(stan.progDocelowy, stan.limit)))}
            </div>
          </div>
        </>
      )}
    </FormSection>
  );
};

export default ArchiwumCard;
