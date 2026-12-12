/**
 * The debt card of Pozwy sądowe as a Word document. Written from scratch as
 * WordprocessingML — no template file (the office's sample holds a real person's
 * data, and the repository is public) and no new dependency: the parts are plain
 * XML, zipped with adm-zip. The content is `KartaModel`, the same the in-app
 * preview draws.
 *
 * Layout: A4, Calibri; a title block, the two parties side by side, the three
 * headline figures, the rent and other-debt tables, the case's dates and notes;
 * then, straight on, the appendix — interest period by period, where each payment
 * went, the rates used and how everything was counted. Page numbers in the footer.
 */
import AdmZip from 'adm-zip';
import { KARTA_NAGLOWKI as N } from '../../shared/pozwy-karta';
import type { KartaModel, KartaTabela } from '../../shared/pozwy-karta';

const NAVY = '1F3A5F';
const MUTED = '667085';
const BORDER = 'D0D5DD';
const LABEL_FILL = 'F2F4F7';
const ZEBRA = 'F9FAFB';
const ACCENT_FILL = 'E8EEF6';
/** A4 width less two 1.9 cm margins, in twentieths of a point. */
const SZEROKOSC = 11906 - 2 * 1077;

/** Text as XML: escaped, and without the control characters XML 1.0 forbids. */
function esc(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface RunOpts {
  b?: boolean;
  sz?: number;
  color?: string;
  caps?: boolean;
}

function run(text: string, o: RunOpts = {}): string {
  const rPr = [
    o.b ? '<w:b/><w:bCs/>' : '',
    o.caps ? '<w:caps/>' : '',
    o.color ? `<w:color w:val="${o.color}"/>` : '',
    o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : '',
  ].join('');
  // Line breaks inside a value (notes, addresses) become Word's own.
  const parts = text.split(/\r?\n/);
  const body = parts.map((p, i) => `${i > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(p)}</w:t>`).join('');
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${body}</w:r>`;
}

interface ParaOpts {
  align?: 'left' | 'right' | 'center';
  before?: number;
  after?: number;
  keepNext?: boolean;
  borderBottom?: string;
}

function para(runs: string, o: ParaOpts = {}): string {
  const pPr = [
    o.keepNext ? '<w:keepNext/>' : '',
    o.borderBottom ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="${o.borderBottom}"/></w:pBdr>` : '',
    `<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 0}"/>`,
    o.align && o.align !== 'left' ? `<w:jc w:val="${o.align === 'right' ? 'right' : 'center'}"/>` : '',
  ].join('');
  return `<w:p><w:pPr>${pPr}</w:pPr>${runs}</w:p>`;
}

interface CellOpts {
  w: number;
  fill?: string;
  span?: number;
  vAlign?: 'top' | 'center' | 'bottom';
  borderTop?: string;
}

function cell(content: string, o: CellOpts): string {
  const tcPr = [
    `<w:tcW w:w="${Math.round(o.w)}" w:type="dxa"/>`,
    o.span && o.span > 1 ? `<w:gridSpan w:val="${o.span}"/>` : '',
    o.borderTop ? `<w:tcBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="${o.borderTop}"/></w:tcBorders>` : '',
    o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : '',
    `<w:vAlign w:val="${o.vAlign ?? 'center'}"/>`,
  ].join('');
  return `<w:tc><w:tcPr>${tcPr}</w:tcPr>${content}</w:tc>`;
}

function table(widths: number[], rows: string[], o: { borders?: boolean } = {}): string {
  const b = o.borders === false ? 'nil' : 'single';
  const border = (side: string) => `<w:${side} w:val="${b}" w:sz="4" w:space="0" w:color="${BORDER}"/>`;
  return (
    '<w:tbl><w:tblPr>' +
    `<w:tblW w:w="${widths.reduce((s, w) => s + Math.round(w), 0)}" w:type="dxa"/>` +
    '<w:tblLayout w:type="fixed"/>' +
    `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>` +
    '<w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar>' +
    '</w:tblPr>' +
    `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${Math.round(w)}"/>`).join('')}</w:tblGrid>` +
    rows.join('') +
    '</w:tbl>'
  );
}

function row(cells: string, o: { header?: boolean } = {}): string {
  return `<w:tr><w:trPr><w:cantSplit/>${o.header ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
}

/** A section's heading: navy, with a rule under it, kept with what follows. */
function naglowek(text: string): string {
  return para(run(text, { b: true, sz: 24, color: NAVY }), { before: 320, after: 120, keepNext: true, borderBottom: NAVY });
}

/** Label | value rows, the label on a grey band. */
function faktyTabela(pary: [string, string][], szer: number, labelShare = 0.38): string {
  const l = szer * labelShare;
  const v = szer - l;
  return table(
    [l, v],
    pary.map(([k, val]) =>
      row(
        cell(para(run(k, { sz: 18, color: MUTED })), { w: l, fill: LABEL_FILL }) +
          cell(para(run(val, { sz: 20 })), { w: v }),
      ),
    ),
  );
}

function danaTabela(t: KartaTabela, sz = 18): string {
  const suma = t.szerokosci.reduce((s, w) => s + w, 0);
  const widths = t.szerokosci.map((w) => (w / suma) * SZEROKOSC);
  const al = (i: number) => (t.wyrownanie[i] === 'r' ? 'right' : 'left');
  const grupy = new Set(t.grupy ?? []);
  const naglowkiRow = row(
    t.naglowki.map((h, i) => cell(para(run(h, { b: true, sz: sz - 1, color: 'FFFFFF' }), { align: al(i) }), { w: widths[i], fill: NAVY })).join(''),
    { header: true },
  );
  let zebra = false;
  const wiersze = t.wiersze.map((r, ri) => {
    if (t.grupy ? grupy.has(ri) : true) zebra = !zebra;
    return row(
      r
        .map((v, i) =>
          cell(para(run(v, { sz }), { align: al(i) }), {
            w: widths[i],
            fill: zebra ? undefined : ZEBRA,
            borderTop: t.grupy && grupy.has(ri) && ri > 0 ? '98A2B3' : undefined,
          }),
        )
        .join(''),
    );
  });
  const sumaRow = t.suma
    ? [row(t.suma.map((v, i) => cell(para(run(v, { b: true, sz }), { align: al(i) }), { w: widths[i], fill: ACCENT_FILL })).join(''))]
    : [];
  return table(widths, [naglowkiRow, ...wiersze, ...sumaRow]);
}

function kwotyTabela(m: KartaModel): string {
  const w = SZEROKOSC / m.kwoty.length;
  return table(
    m.kwoty.map(() => w),
    [
      row(
        m.kwoty
          .map((k) =>
            cell(
              para(run(k.etykieta, { sz: 17, color: k.wyroznienie ? 'DCE4EE' : MUTED }), { after: 40 }) +
                para(run(k.wartosc, { b: true, sz: 30, color: k.wyroznienie ? 'FFFFFF' : NAVY })),
              { w, fill: k.wyroznienie ? NAVY : LABEL_FILL },
            ),
          )
          .join(''),
      ),
    ],
  );
}

function stronyTabela(m: KartaModel): string {
  const half = SZEROKOSC / 2;
  const kolumna = (tytul: string, pary: [string, string][]) =>
    para(run(tytul, { b: true, sz: 18, color: NAVY, caps: true }), { after: 80 }) +
    pary
      .map(([k, v]) => para(run(`${k}: `, { sz: 18, color: MUTED }) + run(v, { sz: 20 }), { after: 40 }))
      .join('');
  return table(
    [half, half],
    [row(cell(kolumna(N.wierzyciel, m.wierzyciel), { w: half, vAlign: 'top' }) + cell(kolumna(N.dluznik, m.dluznik), { w: half, vAlign: 'top' }))],
  );
}

export function kartaDocumentXml(m: KartaModel): string {
  const czesci: string[] = [];
  czesci.push(para(run(m.wspolnota, { sz: 18, color: MUTED, caps: true }), { after: 60 }));
  czesci.push(para(run(m.tytul, { b: true, sz: 40, color: NAVY }), { after: 40 }));
  czesci.push(para(run(m.podtytul, { sz: 20, color: MUTED }), { after: 240 }));
  czesci.push(stronyTabela(m));
  czesci.push(para('', { after: 160 }));
  czesci.push(kwotyTabela(m));
  czesci.push(para('', { after: 120 }));
  czesci.push(faktyTabela(m.fakty, SZEROKOSC));

  czesci.push(naglowek(N.czynsz));
  czesci.push(m.czynsz ? danaTabela(m.czynsz, 19) : para(run(N.czynszBrak, { sz: 19, color: MUTED })));
  czesci.push(naglowek(N.inne));
  czesci.push(m.inne ? danaTabela(m.inne, 19) : para(run(N.inneBrak, { sz: 19, color: MUTED })));

  czesci.push(naglowek(N.postepowanie));
  czesci.push(faktyTabela(m.postepowanie, SZEROKOSC));
  czesci.push(para(run(N.notatki, { b: true, sz: 18, color: NAVY }), { before: 200, after: 80, keepNext: true }));
  czesci.push(
    table(
      [SZEROKOSC],
      [row(cell(para(run(m.notatki || ' ', { sz: 19 })), { w: SZEROKOSC, vAlign: 'top' }))],
    ),
  );

  czesci.push(naglowek(N.zalacznik));
  czesci.push(m.wyliczenie ? danaTabela(m.wyliczenie, 16) : para(run(N.zalacznikBrak, { sz: 18, color: MUTED })));
  if (m.wplaty) {
    czesci.push(naglowek(N.wplaty));
    czesci.push(danaTabela(m.wplaty, 16));
  }
  czesci.push(naglowek(N.stawki));
  if (m.stawki) czesci.push(danaTabela(m.stawki, 17));
  czesci.push(para(run(m.zrodloStawek, { sz: 17, color: MUTED }), { before: 80 }));
  czesci.push(naglowek(N.sposob));
  for (const u of m.uwagi) czesci.push(para(run(`• ${u}`, { sz: 17 }), { after: 60 }));

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' +
    czesci.join('') +
    '<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/>' +
    '<w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1020" w:right="1077" w:bottom="1020" w:left="1077" w:header="567" w:footer="510" w:gutter="0"/>' +
    '</w:sectPr></w:body></w:document>'
  );
}

function footerXml(stopka: string): string {
  const pole = (instr: string) =>
    `<w:r><w:rPr><w:color w:val="${MUTED}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>` +
    `<w:r><w:rPr><w:color w:val="${MUTED}"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r>` +
    `<w:r><w:rPr><w:color w:val="${MUTED}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>` +
    `<w:r><w:rPr><w:color w:val="${MUTED}"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r>` +
    `<w:r><w:rPr><w:color w:val="${MUTED}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="9752"/></w:tabs><w:spacing w:before="0" w:after="0"/></w:pPr>' +
    run(stopka, { sz: 16, color: MUTED }) +
    '<w:r><w:tab/></w:r>' +
    run('Strona ', { sz: 16, color: MUTED }) +
    pole('PAGE') +
    run(' z ', { sz: 16, color: MUTED }) +
    pole('NUMPAGES') +
    '</w:p></w:ftr>'
  );
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr>' +
  '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>' +
  '<w:color w:val="1D2939"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pl-PL"/>' +
  '</w:rPr></w:rPrDefault>' +
  '<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
  '</w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/>' +
  '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>' +
  '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
  '</w:styles>';

/**
 * No `updateFields`: Word would ask on every opening whether to update fields "that may refer to
 * other files". The only fields are the footer's PAGE and NUMPAGES, which Word lays out on its own.
 */
const SETTINGS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/>' +
  '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>' +
  '</w:settings>';

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
  '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
  '</Types>';

const ROOT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
  '</Relationships>';

const DOCUMENT_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
  '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
  '</Relationships>';

function coreXml(tytul: string, teraz: string): string {
  const t = teraz.replace(/\.\d{3}Z$/, 'Z');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${esc(tytul)}</dc:title><dc:creator>FileFunky</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${t}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${t}</dcterms:modified>` +
    '</cp:coreProperties>'
  );
}

const APP_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>FileFunky</Application></Properties>';

/** The card as .docx bytes. */
export function kartaDocx(m: KartaModel, teraz: string): Buffer {
  const zip = new AdmZip();
  const add = (name: string, xml: string) => zip.addFile(name, Buffer.from(xml, 'utf8'));
  add('[Content_Types].xml', CONTENT_TYPES);
  add('_rels/.rels', ROOT_RELS);
  add('docProps/core.xml', coreXml(m.tytul, teraz));
  add('docProps/app.xml', APP_XML);
  add('word/_rels/document.xml.rels', DOCUMENT_RELS);
  add('word/document.xml', kartaDocumentXml(m));
  add('word/styles.xml', STYLES);
  add('word/settings.xml', SETTINGS);
  add('word/footer1.xml', footerXml(m.stopka));
  return zip.toBuffer();
}
