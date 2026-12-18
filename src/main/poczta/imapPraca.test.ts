import { describe, expect, it } from 'vitest';
import { simpleParser } from 'mailparser';
import { wiadomoscZMaila, zalacznikiZeStruktury } from './imapPraca';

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
