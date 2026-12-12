import React from 'react';
import { KARTA_NAGLOWKI as N, KartaModel, KartaTabela } from '../../../shared/pozwy-karta';
import ModalDismiss, { ModalFooter, ModalHeader } from '../Modal';
import Icon from '../Icon';
import { T } from './pozwyShared';

/** One table of the card, drawn the way the DOCX draws it: headings, rows, a totals row. */
const Tabela: React.FC<{ tabela: KartaTabela }> = ({ tabela }) => {
  const suma = tabela.szerokosci.reduce((s, w) => s + w, 0) || 1;
  const grupy = new Set(tabela.grupy ?? []);
  const al = (i: number) => (tabela.wyrownanie[i] === 'r' ? 'poz-karta__num' : undefined);
  return (
    <div className="poz-karta__table-wrap">
      <table className="poz-karta__table">
        <colgroup>
          {tabela.szerokosci.map((w, i) => (
            <col key={i} style={{ width: `${(w / suma) * 100}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {tabela.naglowki.map((h, i) => (
              <th key={i} className={al(i)}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabela.wiersze.map((w, r) => (
            <tr key={r} className={grupy.has(r) ? 'poz-karta__group' : undefined}>
              {w.map((c, i) => (
                <td key={i} className={al(i)}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {tabela.suma && (
          <tfoot>
            <tr>
              {tabela.suma.map((c, i) => (
                <td key={i} className={al(i)}>
                  {c}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
};

const Pary: React.FC<{ pary: [string, string][] }> = ({ pary }) => (
  <dl className="poz-karta__pairs">
    {pary.map(([k, v]) => (
      <React.Fragment key={k}>
        <dt>{k}</dt>
        <dd>{v}</dd>
      </React.Fragment>
    ))}
  </dl>
);

/**
 * The debt card as the DOCX will print it — one model drives both, so what is
 * checked here is what goes to court. The card's own text is Polish whatever the
 * app's language: it is a Polish court document.
 */
export const KartaPodglad: React.FC<{ model: KartaModel }> = ({ model }) => (
  <article className="poz-karta" lang="pl">
    <header className="poz-karta__head">
      <span className="poz-karta__kicker">{model.wspolnota}</span>
      <h2 className="poz-karta__title">{model.tytul}</h2>
      <p className="poz-karta__subtitle">{model.podtytul}</p>
    </header>

    <div className="poz-karta__parties">
      <section>
        <h3>{N.wierzyciel}</h3>
        <Pary pary={model.wierzyciel} />
      </section>
      <section>
        <h3>{N.dluznik}</h3>
        <Pary pary={model.dluznik} />
      </section>
    </div>

    <div className="poz-karta__tiles">
      {model.kwoty.map((k) => (
        <div key={k.etykieta} className={`poz-karta__tile${k.wyroznienie ? ' is-main' : ''}`}>
          <span>{k.etykieta}</span>
          <strong>{k.wartosc}</strong>
        </div>
      ))}
    </div>

    <Pary pary={model.fakty} />

    <section className="poz-karta__section">
      <h3>{N.czynsz}</h3>
      {model.czynsz ? <Tabela tabela={model.czynsz} /> : <p className="poz-karta__notes">{N.czynszBrak}</p>}
    </section>
    <section className="poz-karta__section">
      <h3>{N.inne}</h3>
      {model.inne ? <Tabela tabela={model.inne} /> : <p className="poz-karta__notes">{N.inneBrak}</p>}
    </section>

    <section className="poz-karta__section">
      <h3>{N.postepowanie}</h3>
      <Pary pary={model.postepowanie} />
      <h4>{N.notatki}</h4>
      <div className="poz-karta__notes-box">{model.notatki || '\u00a0'}</div>
    </section>

    <hr className="poz-karta__break" />
    <section className="poz-karta__section">
      <h3>{N.zalacznik}</h3>
      {model.wyliczenie ? <Tabela tabela={model.wyliczenie} /> : <p className="poz-karta__notes">{N.zalacznikBrak}</p>}
    </section>
    {model.wplaty && (
      <section className="poz-karta__section">
        <h3>{N.wplaty}</h3>
        <Tabela tabela={model.wplaty} />
      </section>
    )}
    <section className="poz-karta__section">
      <h3>{N.stawki}</h3>
      {model.stawki && <Tabela tabela={model.stawki} />}
      <p className="poz-karta__notes">{model.zrodloStawek}</p>
    </section>
    <section className="poz-karta__section">
      <h3>{N.sposob}</h3>
      <ul className="poz-karta__remarks">
        {model.uwagi.map((u) => (
          <li key={u}>{u}</li>
        ))}
      </ul>
    </section>
    <footer className="poz-karta__footer">{model.stopka}</footer>
  </article>
);

export const KartaPodgladModal: React.FC<{
  t: T;
  model: KartaModel;
  /** Set when the card can be saved from here (DOCX, and PDF beside it). */
  onDocx?: () => void;
  onPdf?: () => void;
  /** Why the card cannot be saved now, if it cannot. */
  zablokowane?: string | null;
  onClose: () => void;
}> = ({ t, model, onDocx, onPdf, zablokowane, onClose }) => (
  <div className="modal-overlay" onClick={onClose}>
    <div className="modal modal--xl" onClick={(e) => e.stopPropagation()}>
      <ModalDismiss onClose={onClose} ariaLabel={t.close} />
      <ModalHeader icon="eye" title={t.pozPreviewTitle} subtitle={model.wspolnota} />
      <div className="modal-body poz-karta-body">
        <KartaPodglad model={model} />
      </div>
      <ModalFooter
        onCancel={onClose}
        cancelLabel={t.close}
        note={
          zablokowane ? (
            <span className="action-note">
              <Icon name="info" size={13} /> {zablokowane}
            </span>
          ) : undefined
        }
        secondaryAction={
          onPdf && (
            <button type="button" className="button button-secondary" onClick={onPdf} disabled={!!zablokowane}>
              <Icon name="download" size={14} /> {t.pozDownloadPdf}
            </button>
          )
        }
        onSubmit={onDocx}
        submitLabel={onDocx ? t.pozDownloadDocx : undefined}
        submitIcon="download"
        submitDisabled={!!zablokowane}
      />
    </div>
  </div>
);
