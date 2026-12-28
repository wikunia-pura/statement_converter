/**
 * The assistant's markdown, drawn as elements. Its own file, so Administracja can show
 * an answer without pulling the whole chat panel (loaded on demand) into the start.
 */
import React, { useMemo } from 'react';
import Icon from '../components/Icon';
import { parsujMarkdown, type Blok, type CelLinku, type Wstawka } from '../../shared/asystent/markdown';

const Wstawki: React.FC<{ wstawki: Wstawka[]; onNawiguj?: (cel: CelLinku) => void }> = ({ wstawki, onNawiguj }) => (
  <>
    {wstawki.map((w, i) => {
      switch (w.typ) {
        case 'tekst':
          return <React.Fragment key={i}>{w.tekst}</React.Fragment>;
        case 'pogrubienie':
          return (
            <strong key={i}>
              <Wstawki wstawki={w.dzieci} onNawiguj={onNawiguj} />
            </strong>
          );
        case 'kursywa':
          return (
            <em key={i}>
              <Wstawki wstawki={w.dzieci} onNawiguj={onNawiguj} />
            </em>
          );
        case 'kod':
          return <code key={i}>{w.tekst}</code>;
        case 'link':
          return !onNawiguj ? (
            <span key={i} className="asy-link asy-link--static">
              {w.tekst}
            </span>
          ) : (
            <button key={i} type="button" className="asy-link" onClick={() => onNawiguj(w.cel)}>
              {w.tekst}
              <Icon name="arrow-right" size={13} />
            </button>
          );
        default:
          return null;
      }
    })}
  </>
);

/** An answer as the chat shows it. Without `onNawiguj` (Administration, where it is only read) the links do not click. */
const TrescMarkdown: React.FC<{ tekst: string; onNawiguj?: (cel: CelLinku) => void }> = ({ tekst, onNawiguj }) => {
  const bloki: Blok[] = useMemo(() => parsujMarkdown(tekst), [tekst]);
  return (
    <div className="asy-md">
      {bloki.map((b, i) =>
        b.typ === 'akapit' ? (
          <p key={i}>
            <Wstawki wstawki={b.wstawki} onNawiguj={onNawiguj} />
          </p>
        ) : b.numerowana ? (
          <ol key={i} start={b.start}>
            {b.punkty.map((p, j) => (
              <li key={j}>
                <Wstawki wstawki={p} onNawiguj={onNawiguj} />
              </li>
            ))}
          </ol>
        ) : (
          <ul key={i}>
            {b.punkty.map((p, j) => (
              <li key={j}>
                <Wstawki wstawki={p} onNawiguj={onNawiguj} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
};

export default TrescMarkdown;
