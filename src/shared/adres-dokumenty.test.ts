import { describe, expect, it } from 'vitest';
import {
  dokumentRozszerzenie,
  dokumentZgodnyZTypem,
  dokumentyWedlugAdresu,
  normalizeDokumentOpis,
  type AdresDokument,
} from './adres-dokumenty';

const bytes = (...b: number[]) => new Uint8Array(b);
const ascii = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

describe('dokumentRozszerzenie', () => {
  it('takes PDF and pictures, in any case, and nothing else', () => {
    expect(dokumentRozszerzenie('Uchwała nr 1.PDF')).toBe('.pdf');
    expect(dokumentRozszerzenie('skan.jpeg')).toBe('.jpeg');
    expect(dokumentRozszerzenie('skan.png')).toBe('.png');
    expect(dokumentRozszerzenie('uchwała.docx')).toBeNull();
    expect(dokumentRozszerzenie('pdf')).toBeNull();
  });
});

describe('dokumentZgodnyZTypem', () => {
  it('checks the bytes against the extension', () => {
    expect(dokumentZgodnyZTypem('.pdf', ascii('%PDF-1.3\n'))).toBe(true);
    // A little junk before the header is allowed, as readers do.
    expect(dokumentZgodnyZTypem('.pdf', ascii('\n\n%PDF-1.7'))).toBe(true);
    expect(dokumentZgodnyZTypem('.pdf', ascii('<html>'))).toBe(false);
    expect(dokumentZgodnyZTypem('.jpg', bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(dokumentZgodnyZTypem('.png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe(true);
    expect(dokumentZgodnyZTypem('.png', ascii('%PDF-1.3'))).toBe(false);
  });
});

describe('normalizeDokumentOpis', () => {
  it('trims the number and keeps only a real day', () => {
    expect(normalizeDokumentOpis({ numer: ' 9/2023 ', dataDokumentu: '2023-03-15' })).toEqual({
      numer: '9/2023',
      dataDokumentu: '2023-03-15',
    });
    expect(normalizeDokumentOpis({ dataDokumentu: '2023-02-30' }).dataDokumentu).toBeNull();
    expect(normalizeDokumentOpis({ dataDokumentu: '15.03.2023' }).dataDokumentu).toBeNull();
    expect(normalizeDokumentOpis(null)).toEqual({ numer: '', dataDokumentu: null });
  });
});

describe('dokumentyWedlugAdresu', () => {
  const doc = (id: number, adresId: number, dataDokumentu: string | null): AdresDokument => ({
    id,
    adresId,
    adresNazwa: 'Lipowa 1',
    rodzaj: 'uchwala_zarzad',
    nazwa: `${id}.pdf`,
    numer: '',
    dataDokumentu,
    obiekt: `${id}.pdf`,
    rozmiar: 1,
    dodanyBy: '',
    dodanyAt: '2026-01-01T00:00:00Z',
  });

  it('groups by community, newest first, undated last', () => {
    const map = dokumentyWedlugAdresu([doc(1, 7, '2019-06-10'), doc(2, 7, null), doc(3, 7, '2021-05-05'), doc(4, 8, null)]);
    expect(map.get(7)!.map((d) => d.id)).toEqual([3, 1, 2]);
    expect(map.get(8)!.map((d) => d.id)).toEqual([4]);
  });
});
