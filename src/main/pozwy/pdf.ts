/**
 * The debt card as a PDF — the same model the DOCX and the on-screen preview
 * draw (`kartaPozwu`), so the three never say different things. It is HTML in
 * the preview's look, printed by Chromium (`renderHtmlToPdf`) with Inter
 * embedded, so Polish letters and the layout come out the same on every
 * computer; the pages are numbered on the finished file (`stampPages`), as the
 * meeting documents are. One flow from start to end: the appendix follows on
 * where the notes end, as in the DOCX, and a heading never stays alone at a page's foot.
 */
import type { PrintToPDFOptions } from 'electron';
import { KARTA_NAGLOWKI as N, KartaModel, KartaTabela } from '../../shared/pozwy-karta';
import { renderHtmlToPdf } from '../mailing/pdf';
import { esc, stampPages } from '../zebrania/dokumenty';
import { INTER_FONT_FACES } from '../zebrania/pdfFont';

/** A4 with ordinary margins (inches); the bottom one leaves room for the page number. */
const KARTA_PRINT: PrintToPDFOptions = {
  pageSize: 'A4',
  printBackground: true,
  margins: { top: 0.55, bottom: 0.7, left: 0.6, right: 0.6 },
};

/** The preview's colours (`.poz-karta` in pozwy.css); only the weights Inter is embedded in (400, 600, 700). */
const CSS = `
${INTER_FONT_FACES}
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: Inter, "Segoe UI", Arial, Helvetica, sans-serif; font-size: 9.5pt; line-height: 1.45; color: #1f2933; }
h3 { margin: 0 0 6px; font-size: 9.5pt; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #1f3a5f; }
h4 { margin: 10px 0 5px; font-size: 9pt; font-weight: 700; color: #1f3a5f; }
.head { padding-bottom: 10px; margin-bottom: 14px; border-bottom: 2px solid #1f3a5f; }
.kicker { font-size: 8pt; letter-spacing: 0.06em; text-transform: uppercase; color: #52606d; }
.title { margin: 3px 0 2px; font-size: 17pt; font-weight: 700; color: #1f3a5f; }
.subtitle { margin: 0; color: #52606d; }
.parties { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; break-inside: avoid; }
.parties > section { padding: 9px 11px; border: 1px solid #d9e2ec; border-radius: 5px; }
.pairs { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0 0 10px; }
.pairs dt { color: #52606d; }
.pairs dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; break-inside: avoid; }
.tile { padding: 8px 10px; border: 1px solid #d9e2ec; border-radius: 5px; background: #f5f7fa; }
.tile span { display: block; font-size: 8pt; color: #52606d; }
.tile strong { font-size: 13pt; font-weight: 700; font-variant-numeric: tabular-nums; }
.tile.main { background: #1f3a5f; border-color: #1f3a5f; }
.tile.main span, .tile.main strong { color: #ffffff; }
.section { margin-top: 14px; }
/* A heading goes with what it heads; the notes' box (often empty, to write in) is never split from its title. */
h3, h4 { break-after: avoid; }
.notes-block { break-inside: avoid; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8.5pt; }
th { padding: 5px 6px; background: #1f3a5f; color: #ffffff; font-weight: 600; text-align: left; vertical-align: bottom; }
td { padding: 4px 6px; border-bottom: 1px solid #e4e7eb; overflow-wrap: anywhere; }
tbody tr:nth-child(even) td { background: #f5f7fa; }
tr { break-inside: avoid; }
tr.group td { border-top: 1px solid #9aa5b1; }
/* The totals once, under the last row — not repeated at the foot of every page the table runs over. */
tfoot { display: table-row-group; }
tfoot td { font-weight: 700; border-top: 2px solid #1f3a5f; border-bottom: none; background: #eef2f7; }
.r { text-align: right; font-variant-numeric: tabular-nums; }
.notes { margin: 6px 0 0; color: #52606d; white-space: pre-wrap; }
.notes-box { min-height: 32px; padding: 6px 8px; border: 1px solid #d9e2ec; border-radius: 5px; white-space: pre-wrap; }
.remarks { margin: 0; padding-left: 16px; font-size: 8.5pt; }
.footer { margin-top: 16px; padding-top: 6px; border-top: 1px solid #d9e2ec; font-size: 8pt; color: #7b8794; }
`;

function tabela(t: KartaTabela): string {
  const suma = t.szerokosci.reduce((s, w) => s + w, 0) || 1;
  const grupy = new Set(t.grupy ?? []);
  const al = (i: number) => (t.wyrownanie[i] === 'r' ? ' class="r"' : '');
  const komorki = (wiersz: string[], tag: 'td' | 'th') => wiersz.map((c, i) => `<${tag}${al(i)}>${esc(c)}</${tag}>`).join('');
  return [
    '<table>',
    `<colgroup>${t.szerokosci.map((w) => `<col style="width:${((w / suma) * 100).toFixed(2)}%">`).join('')}</colgroup>`,
    `<thead><tr>${komorki(t.naglowki, 'th')}</tr></thead>`,
    `<tbody>${t.wiersze.map((w, r) => `<tr${grupy.has(r) ? ' class="group"' : ''}>${komorki(w, 'td')}</tr>`).join('')}</tbody>`,
    t.suma ? `<tfoot><tr>${komorki(t.suma, 'td')}</tr></tfoot>` : '',
    '</table>',
  ].join('');
}

const pary = (p: [string, string][]) =>
  `<dl class="pairs">${p.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;

const notka = (tekst: string) => `<p class="notes">${esc(tekst)}</p>`;

/** The card as a complete HTML document, in the order the preview and the DOCX use. */
export function kartaHtml(model: KartaModel): string {
  const sekcja = (tytul: string, tresc: string) => `<section class="section"><h3>${esc(tytul)}</h3>${tresc}</section>`;
  return `<!DOCTYPE html>
<html lang="pl"><head><meta charset="utf-8"><title>${esc(model.tytul)}</title><style>${CSS}</style></head>
<body>
<header class="head">
<div class="kicker">${esc(model.wspolnota)}</div>
<div class="title">${esc(model.tytul)}</div>
<p class="subtitle">${esc(model.podtytul)}</p>
</header>
<div class="parties">
<section><h3>${esc(N.wierzyciel)}</h3>${pary(model.wierzyciel)}</section>
<section><h3>${esc(N.dluznik)}</h3>${pary(model.dluznik)}</section>
</div>
<div class="tiles">${model.kwoty
    .map((k) => `<div class="tile${k.wyroznienie ? ' main' : ''}"><span>${esc(k.etykieta)}</span><strong>${esc(k.wartosc)}</strong></div>`)
    .join('')}</div>
${pary(model.fakty)}
${sekcja(N.czynsz, model.czynsz ? tabela(model.czynsz) : notka(N.czynszBrak))}
${sekcja(N.inne, model.inne ? tabela(model.inne) : notka(N.inneBrak))}
${sekcja(
  N.postepowanie,
  `${pary(model.postepowanie)}<div class="notes-block"><h4>${esc(N.notatki)}</h4><div class="notes-box">${esc(model.notatki) || '&nbsp;'}</div></div>`,
)}
${sekcja(N.zalacznik, model.wyliczenie ? tabela(model.wyliczenie) : notka(N.zalacznikBrak))}
${model.wplaty ? sekcja(N.wplaty, tabela(model.wplaty)) : ''}
${sekcja(N.stawki, `${model.stawki ? tabela(model.stawki) : ''}${notka(model.zrodloStawek)}`)}
${sekcja(N.sposob, `<ul class="remarks">${model.uwagi.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>`)}
<footer class="footer">${esc(model.stopka)}</footer>
</body></html>`;
}

/** Print the card to `outPath` and number its pages. */
export async function kartaPdf(model: KartaModel, outPath: string): Promise<void> {
  await renderHtmlToPdf(kartaHtml(model), outPath, KARTA_PRINT);
  await stampPages(outPath, '');
}
