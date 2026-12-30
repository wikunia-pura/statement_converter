import React, { useCallback, useEffect, useState } from 'react';
import type { McpStan } from '../../shared/types';
import { translations, Language } from '../translations';
import { FormSection } from './FormSection';
import { useNotify } from './Notifications';
import Icon from './Icon';
import { ipcErrorMessage } from '../ipcError';
import { localeOf } from '../../shared/format';
import './mcp-ustawienia.css';

/** How often the open section looks whether Claude has called meanwhile. */
const ODSWIEZANIE_MS = 5000;

/**
 * Settings → Claude: connects the Claude Desktop of this computer with the
 * running app, says whether it works, and holds the switch that lets Claude
 * change data. What Claude changed last is listed below it.
 */
const McpUstawienia: React.FC<{ language: Language }> = ({ language }) => {
  const t = translations[language];
  const locale = localeOf(language);
  const notify = useNotify();
  const [stan, setStan] = useState<McpStan | null>(null);
  const [busy, setBusy] = useState(false);
  const [otwarte, setOtwarte] = useState(false);

  // In the background: a failed look is simply repeated by the next one.
  const odswiez = useCallback(() => {
    window.electronAPI.getMcpStan().then(setStan, () => undefined);
  }, []);

  useEffect(() => {
    odswiez();
    const timer = window.setInterval(odswiez, ODSWIEZANIE_MS);
    return () => window.clearInterval(timer);
  }, [odswiez]);

  const run = async (call: () => Promise<McpStan>, poPolaczeniu = false) => {
    setBusy(true);
    try {
      setStan(await call());
      if (poPolaczeniu) setOtwarte(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.errorUnexpected), t.mcpTitle);
      odswiez();
    } finally {
      setBusy(false);
    }
  };

  const czas = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });

  const status = !stan
    ? null
    : !stan.wlaczony
      ? { ton: 'muted', ikona: 'info', tekst: t.mcpStatusOff } as const
      : stan.blad || !stan.dziala
        ? { ton: 'danger', ikona: 'alert-circle', tekst: t.mcpStatusError.replace('{reason}', stan.blad ?? '') } as const
        : stan.kontakt
          ? { ton: 'muted', ikona: 'check-circle', tekst: t.mcpStatusConnected.replace('{time}', czas(stan.kontakt)) } as const
          : { ton: 'muted', ikona: 'clock', tekst: t.mcpStatusWaiting } as const;

  return (
    <FormSection
      collapsible
      defaultCollapsed
      icon="messages"
      title={t.mcpTitle}
      description={t.mcpDesc}
      badge={stan?.wlaczony && stan.dziala ? t.mcpBadgeOn : undefined}
    >
      {status && (
        <div className={`callout callout--${status.ton}`} role={status.ton === 'danger' ? 'alert' : 'status'}>
          <Icon name={status.ikona} size={16} />
          <div className="callout__body">{status.tekst}</div>
        </div>
      )}
      {stan && !stan.claudeDesktop && (
        <div className="callout callout--warning">
          <Icon name="alert-triangle" size={16} />
          <div className="callout__body">{t.mcpNoClaude}</div>
        </div>
      )}
      {otwarte && (
        <div className="callout">
          <Icon name="info" size={16} />
          <div className="callout__body">{stan?.recznie ? t.mcpOpenedRecznie : t.mcpOpened}</div>
        </div>
      )}

      <ol className="mcp-kroki">
        <li>{t.mcpStep1}</li>
        <li>{stan?.recznie ? t.mcpStep2Recznie : t.mcpStep2}</li>
        <li>{t.mcpStep3}</li>
      </ol>
      <p className="mcp-uwaga">{t.mcpLimits}</p>

      <div className="section-actions section-actions--start">
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={() => void run(window.electronAPI.polaczZClaude, true)}
        >
          <Icon name={busy ? 'loader' : 'zap'} size={14} className={busy ? 'icon-spin' : undefined} /> {t.mcpConnect}
        </button>
        <button type="button" className="button button-subtle" disabled={busy} onClick={() => void run(window.electronAPI.pokazRozszerzenieClaude)}>
          <Icon name="folder" size={14} /> {t.mcpShowFile}
        </button>
      </div>

      <label className="podpis-pdf-opcja">
        <input
          type="checkbox"
          checked={stan?.wlaczony ?? false}
          disabled={busy || !stan}
          onChange={(e) => {
            const wlacz = e.target.checked;
            void run(() => window.electronAPI.setMcpWlaczony(wlacz));
          }}
        />
        <span>
          {t.mcpEnable}
          <br />
          <small>{t.mcpEnableHint}</small>
        </span>
      </label>
      <label className="podpis-pdf-opcja">
        <input
          type="checkbox"
          checked={stan?.zapisy ?? false}
          disabled={busy || !stan}
          onChange={(e) => {
            const wlacz = e.target.checked;
            void run(() => window.electronAPI.setMcpZapisy(wlacz));
          }}
        />
        <span>
          {t.mcpWrites}
          <br />
          <small>{t.mcpWritesHint}</small>
        </span>
      </label>

      {stan && stan.ostatnieZapisy.length > 0 && (
        <div className="mcp-zapisy">
          <strong>{t.mcpRecent}</strong>
          <ul>
            {stan.ostatnieZapisy.map((z, i) => (
              <li key={`${z.kiedy}:${i}`}>
                <span className="mcp-zapisy__czas">{czas(z.kiedy)}</span>
                <span>
                  {z.nazwa}
                  {z.blad && <span className="mcp-zapisy__blad"> · {t.mcpRecentFailed}</span>}
                  <br />
                  <small>„{z.polecenie}”</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </FormSection>
  );
};

export default McpUstawienia;
