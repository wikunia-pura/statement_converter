import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zapiszWPobranych, znajdzWPobranych } from './pobrane';

const sha = (tekst: string) => createHash('sha256').update(tekst).digest('hex');

let dir: string;
let zrodlo: string;
let pobrane: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-pobrane-'));
  zrodlo = path.join(dir, 'zrodlo.pdf');
  pobrane = path.join(dir, 'Pobrane');
  fs.writeFileSync(zrodlo, 'nowy');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('zapiszWPobranych', () => {
  it('keeps the name of the file', async () => {
    expect(await zapiszWPobranych(zrodlo, pobrane, 'wyciag.pdf')).toBe(path.join(pobrane, 'wyciag.pdf'));
  });

  it('never writes over a file already there', async () => {
    fs.mkdirSync(pobrane);
    fs.writeFileSync(path.join(pobrane, 'wyciag.pdf'), 'inny');
    const cel = await zapiszWPobranych(zrodlo, pobrane, 'wyciag.pdf');
    expect(cel).toBe(path.join(pobrane, 'wyciag-1.pdf'));
    expect(fs.readFileSync(cel, 'utf8')).toBe('nowy');
    expect(fs.readFileSync(path.join(pobrane, 'wyciag.pdf'), 'utf8')).toBe('inny');
  });

  it('gives two files of one name saved at once a name each', async () => {
    const cele = await Promise.all([1, 2, 3].map(() => zapiszWPobranych(zrodlo, pobrane, 'wyciag.pdf')));
    expect(new Set(cele).size).toBe(3);
  });
});

describe('znajdzWPobranych', () => {
  it('finds the same bytes, also under a numbered name', async () => {
    fs.mkdirSync(pobrane);
    fs.writeFileSync(path.join(pobrane, 'wyciag.pdf'), 'inny');
    const cel = await zapiszWPobranych(zrodlo, pobrane, 'wyciag.pdf');
    expect(await znajdzWPobranych(pobrane, 'wyciag.pdf', sha('nowy'))).toBe(cel);
  });

  it('does not take a changed file or a missing folder for the copy', async () => {
    expect(await znajdzWPobranych(pobrane, 'wyciag.pdf', sha('nowy'))).toBeNull();
    const cel = await zapiszWPobranych(zrodlo, pobrane, 'wyciag.pdf');
    fs.writeFileSync(cel, 'zmieniony w edytorze');
    expect(await znajdzWPobranych(pobrane, 'wyciag.pdf', sha('nowy'))).toBeNull();
  });
});
