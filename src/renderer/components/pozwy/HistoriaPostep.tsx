import React, { useEffect, useState } from 'react';
import { PozwyHistoriaPostep } from '../../../shared/pozwy';
import { ModalHeader } from '../Modal';
import Icon from '../Icon';
import { Spinner } from '../Loader';
import { T } from './pozwyShared';

const ETAPY: PozwyHistoriaPostep['etap'][] = ['tekst', 'ai', 'sprawdzanie'];
/** Where in a file's share of the bar each step starts — the model's reading takes most of the time. */
const UDZIAL: Record<PozwyHistoriaPostep['etap'], number> = { tekst: 0.05, ai: 0.15, sprawdzanie: 0.9 };

const czas = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Reading bank histories (PDF), file by file: the step it is at and how long the
 * file has taken. It cannot be dismissed — it closes when the reading returns,
 * like a conversion in progress.
 */
export const HistoriaPostepModal: React.FC<{ t: T; postep: PozwyHistoriaPostep }> = ({ t, postep }) => {
  const [sekundy, setSekundy] = useState(0);
  useEffect(() => {
    setSekundy(0);
    const start = Date.now();
    const timer = setInterval(() => setSekundy(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [postep.nr]);

  const procent = Math.round(((postep.nr - 1 + UDZIAL[postep.etap]) / postep.z) * 100);
  const teraz = ETAPY.indexOf(postep.etap);
  const etykieta: Record<PozwyHistoriaPostep['etap'], string> = {
    tekst: t.pozHistStepText,
    ai: t.pozHistStepAi,
    sprawdzanie: t.pozHistStepCheck,
  };

  return (
    <div className="modal-overlay">
      <div className="modal modal--md" role="dialog" aria-modal="true" aria-busy="true">
        <ModalHeader
          icon="sparkles"
          title={t.pozHistProgressTitle}
          subtitle={t.pozHistProgressFile
            .replace('{nr}', String(postep.nr))
            .replace('{z}', String(postep.z))
            .replace('{file}', postep.plik)}
        />
        <div className="modal-body">
          <div className="callout callout--muted">
            <Icon name="info" size={16} />
            <div className="callout__body">{t.pozHistProgressIntro}</div>
          </div>
          <ol className="poz-hist-steps">
            {ETAPY.map((e, i) => (
              <li key={e} className={i < teraz ? 'is-done' : i === teraz ? 'is-current' : undefined}>
                {i < teraz ? <Icon name="check" size={14} /> : i === teraz ? <Spinner /> : <span className="poz-hist-steps__dot" />}
                <span>{etykieta[e]}</span>
                {i === teraz && <span className="poz-hist-steps__time">{czas(sekundy)}</span>}
              </li>
            ))}
          </ol>
          <div
            className="conversion-progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={procent}
            aria-label={t.pozHistProgressTitle}
          >
            <div className="conversion-progress-bar-fill" style={{ width: `${procent}%` }} />
            <span className="conversion-progress-bar-text">{procent}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
