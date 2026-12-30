import { describe, expect, it } from 'vitest';
import { simpleParser } from 'mailparser';
import { czyPelnyPdf, opcjeImap, tekstMaila, tekstZalacznikowPdf, wiadomoscZMaila, zalacznikiZeStruktury } from './imapPraca';
import { POCZTA_PDF_MAX_BYTES } from '../../shared/poczta';

describe('zalacznikiZeStruktury', () => {
  it('lists only real attachments, not the text parts or inline pictures', () => {
    const struct = {
      type: 'multipart/mixed',
      childNodes: [
        { type: 'multipart/alternative', childNodes: [{ type: 'text/plain', size: 10 }, { type: 'text/html', size: 20 }] },
        { type: 'application/pdf', disposition: 'attachment', dispositionParameters: { filename: 'umowa.pdf' }, size: 5000 },
        { type: 'image/png', disposition: 'inline', id: '<logo>', parameters: { name: 'logo.png' }, size: 300 },
        { type: 'application/zip', parameters: { name: 'x.zip' }, size: 70 },
      ],
    };
    expect(zalacznikiZeStruktury(struct as never)).toEqual([
      { nazwa: 'umowa.pdf', rozmiar: 5000, typ: 'application/pdf' },
      { nazwa: 'x.zip', rozmiar: 70, typ: 'application/zip' },
    ]);
    expect(zalacznikiZeStruktury(undefined)).toEqual([]);
  });
});

const surowa = (naglowki: string[], tresc = 'Dzień dobry,\r\nprosimy o odpowiedź.') =>
  Buffer.from(
    [
      'From: Jan Test <jan@example.test>',
      'To: biuro@example.test',
      'Subject: Pytanie',
      'Message-ID: <abc@example.test>',
      'Date: Mon, 14 Dec 2026 10:00:00 +0100',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      ...naglowki,
      '',
      tresc,
    ].join('\r\n'),
  );

describe('wiadomoscZMaila', () => {
  it('maps a mail to what the app stores, with the thread of the first reference', async () => {
    const parsed = await simpleParser(
      surowa(['References: <root@example.test> <mid@example.test>', 'In-Reply-To: <mid@example.test>']),
    );
    const m = wiadomoscZMaila(parsed, [], 42, 7, undefined, ['biuro@example.test']);
    expect(m).toMatchObject({
      messageId: '<abc@example.test>',
      uid: 42,
      uidvalidity: 7,
      watekId: '<root@example.test>',
      odEmail: 'jan@example.test',
      odNazwa: 'Jan Test',
      doAdresy: 'biuro@example.test',
      temat: 'Pytanie',
      rodzaj: 'zwykla',
    });
    expect(m.trescTekst).toContain('prosimy o odpowiedź');
    expect(m.dataWiadomosci).toBe('2026-12-14T09:00:00.000Z');
  });

  it('marks bulk, auto-submitted and own-mailbox mail as automatic', async () => {
    const lista = await simpleParser(surowa(['List-Unsubscribe: <mailto:u@example.test>']));
    expect(wiadomoscZMaila(lista, [], 1, 1, undefined, []).rodzaj).toBe('automatyczna');
    const auto = await simpleParser(surowa(['Auto-Submitted: auto-replied']));
    expect(wiadomoscZMaila(auto, [], 1, 1, undefined, []).rodzaj).toBe('automatyczna');
    const wlasna = await simpleParser(surowa([]));
    expect(wiadomoscZMaila(wlasna, [], 1, 1, undefined, ['JAN@example.test']).rodzaj).toBe('automatyczna');
  });

  it('gives a mail without Message-ID a stable synthetic one', async () => {
    const parsed = await simpleParser(Buffer.from('From: a@example.test\r\nSubject: x\r\n\r\nhi'));
    const m = wiadomoscZMaila(parsed, [], 5, 9, undefined, []);
    expect(m.messageId).toBe('<uid-9-5@poczta.local>');
    expect(m.watekId).toBe(m.messageId);
  });
});

describe('tekstMaila', () => {
  const HTML = '<p>Prosimy o wpłatę do piątku.</p><p><a href="https://example.test/bardzo/dlugi/link">Zapłać</a></p>';
  const zCzesci = (rodzaj: string, czesci: string[]): Buffer =>
    Buffer.from(
      ['From: a@example.test', 'Subject: x', `Content-Type: multipart/${rodzaj}; boundary=B`, '', ...czesci.flatMap((c) => ['--B', c]), '--B--', ''].join('\r\n'),
    );
  const html = `Content-Type: text/html; charset=utf-8\r\n\r\n${HTML}`;
  it('reads the text of an HTML mail that has a file or an empty plain part beside it', async () => {
    const zPlikiem = await simpleParser(zCzesci('mixed', [html, 'Content-Type: application/pdf; name=a.pdf\r\nContent-Disposition: attachment; filename=a.pdf\r\n\r\nx']));
    const zPustym = await simpleParser(zCzesci('alternative', ['Content-Type: text/plain\r\n\r\n  ', html]));
    for (const p of [zPlikiem, zPustym]) {
      const t = await tekstMaila(p);
      expect(t).toContain('Prosimy o wpłatę do piątku.');
      expect(t).not.toContain('https://');
    }
  });
  it('leaves a plain text alone, and an empty mail empty', async () => {
    expect(await tekstMaila({ text: 'Dzień dobry', html: '<p>inne</p>' })).toBe('Dzień dobry');
    expect(await tekstMaila({ text: undefined, html: false })).toBe('');
  });
});

describe('opcjeImap', () => {
  const konfig = { host: 'poczta.example.test', user: 'u', pass: 'p' };
  it('requires STARTTLS on a connection without direct TLS, so the password never goes in clear', () => {
    expect(opcjeImap({ ...konfig, port: 143, secure: false })).toMatchObject({ secure: false, doSTARTTLS: true });
  });
  it('leaves STARTTLS alone on a TLS connection (imapflow refuses both at once)', () => {
    expect(opcjeImap({ ...konfig, port: 993, secure: true })).not.toHaveProperty('doSTARTTLS');
  });
});

describe('tekstZalacznikowPdf', () => {
  const pdf = (filename: string, tekst = 'x') => ({
    filename,
    contentType: 'application/pdf',
    content: Buffer.from(`${tekst}\n%%EOF`),
  });
  const czytaj = async (dane: Buffer) => {
    const t = dane.toString().replace(/\n%%EOF$/, '');
    if (t === 'zepsuty') throw new Error('Invalid PDF structure');
    return t === 'skan' ? '  \n ' : `${t}\n\n\n\nStrona   2`;
  };

  it('reads the PDFs of a mail that says next to nothing, each under its name', async () => {
    const wynik = await tekstZalacznikowPdf(
      'W załączniku faktura.\n\nPozdrawiam',
      [pdf('faktura.pdf', 'Faktura VAT 12/2026'), { filename: 'logo.png', contentType: 'image/png', content: Buffer.from('p') }],
      czytaj,
    );
    expect(wynik).toBe('[faktura.pdf]\nFaktura VAT 12/2026\n\nStrona 2');
  });

  it('leaves a mail with text of its own alone, and skips scans and broken files', async () => {
    const dlugi = 'Dzień dobry, proszę o sprawdzenie wpłaty za lokal 12 za listopad, bo w saldzie widzę niedopłatę.';
    expect(await tekstZalacznikowPdf(dlugi, [pdf('a.pdf', 'Faktura')], czytaj)).toBeNull();
    expect(await tekstZalacznikowPdf('', [pdf('skan.pdf', 'skan'), pdf('zly.pdf', 'zepsuty')], czytaj)).toBeNull();
    expect(await tekstZalacznikowPdf('', [pdf('zly.pdf', 'zepsuty'), pdf('b.pdf', 'Pismo')], czytaj)).toContain('[b.pdf]\nPismo');
  });

  it('cuts the text and reads at most three PDFs', async () => {
    const wynik = await tekstZalacznikowPdf('', [1, 2, 3, 4].map((n) => pdf(`${n}.pdf`, `Plik ${n} ${'a'.repeat(3000)}`)), czytaj);
    expect(wynik).not.toContain('[4.pdf]');
    expect(wynik!.length).toBeLessThanOrEqual(6_000 + 4);
    expect(wynik!.endsWith('[…]')).toBe(true);
  });

  it('reads the text layer of a real PDF', async () => {
    const wynik = await tekstZalacznikowPdf('', [{ filename: 'nota.pdf', contentType: 'application/pdf', content: prostyPdf('Nota obciazeniowa 7/2026 dla lokalu 12') }]);
    expect(wynik).toBe('[nota.pdf]\nNota obciazeniowa 7/2026 dla lokalu 12');
  });

  it('skips a PDF cut by the source cap (no %%EOF at its end) and one over the size cap', async () => {
    const caly = prostyPdf('Nota obciazeniowa 7/2026');
    const uciety = caly.subarray(0, caly.length - 40);
    expect(czyPelnyPdf(caly)).toBe(true);
    expect(czyPelnyPdf(uciety)).toBe(false);
    const czytany: Buffer[] = [];
    const sledz = async (dane: Buffer) => {
      czytany.push(dane);
      return 'tekst';
    };
    const duzy = Buffer.concat([Buffer.alloc(POCZTA_PDF_MAX_BYTES), Buffer.from('\n%%EOF')]);
    expect(
      await tekstZalacznikowPdf('', [
        { filename: 'a.pdf', contentType: 'application/pdf', content: uciety },
        { filename: 'b.pdf', contentType: 'application/pdf', content: duzy },
      ], sledz),
    ).toBeNull();
    expect(czytany).toHaveLength(0);
  });
});

/** A one-page PDF with a classic xref table: the PDF.js inside pdf-parse 1.x cannot read pdf-lib's output. */
function prostyPdf(tekst: string): Buffer {
  const strumien = `BT /F1 12 Tf 50 700 Td (${tekst}) Tj ET`;
  const obiekty = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${strumien.length} >>\nstream\n${strumien}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const przesuniecia = obiekty.map((obiekt, i) => {
    const od = pdf.length;
    pdf += `${i + 1} 0 obj\n${obiekt}\nendobj\n`;
    return od;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${obiekty.length + 1}\n0000000000 65535 f \n`;
  pdf += przesuniecia.map((od) => `${String(od).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${obiekty.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
