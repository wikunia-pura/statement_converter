import { describe, expect, it } from 'vitest';
import { withoutRefusedStatements } from './drop-refusal';

const file = (fileName: string) => ({ fileName, filePath: `/drop/${fileName}` });
const names = (files: string[], refused: string[]) =>
  withoutRefusedStatements(files.map(file), new Set(refused.map((f) => `/drop/${f}`))).map((f) => f.fileName);

describe('withoutRefusedStatements', () => {
  it('drops the refused statement with its PDF', () => {
    expect(names(['a.xml', 'a.pdf', 'b.xml', 'b.pdf'], ['a.xml'])).toEqual(['b.xml', 'b.pdf']);
  });

  it('keeps a good statement that shares its name with a refused file, and their PDF', () => {
    expect(names(['09-2026.xml', '09-2026.docx', '09-2026.PDF'], ['09-2026.docx'])).toEqual(['09-2026.xml', '09-2026.PDF']);
  });

  it('keeps a PDF that came alone', () => {
    expect(names(['a.xml', 'c.pdf'], ['a.xml'])).toEqual(['c.pdf']);
  });
});
