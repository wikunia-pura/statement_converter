import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

/**
 * No table may stretch its card — and the view with it — past the window's edge
 * (13.3.0: the Adresy list pushed the whole page sideways). Every JSX table sits
 * directly in a box that scrolls it sideways instead: `<TableScroll>`, or a div
 * of one of the classes that already do so in CSS.
 */
const SCROLLERS = ['table-scroll', 'users-table', 'zeb-szb-table-wrap', 'poz-karta__table-wrap'];

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

function opensScroller(line: string): boolean {
  if (/^\s*<TableScroll\b/.test(line)) return true;
  const div = line.match(/^\s*<div\b[^>]*\bclassName="([^"]*)"/);
  return !!div && div[1].split(/\s+/).some((c) => SCROLLERS.includes(c));
}

describe('tables never push the view sideways', () => {
  it('every JSX <table> sits directly in a sideways scroller', () => {
    const root = join(__dirname);
    const bare: string[] = [];
    for (const file of tsxFiles(root)) {
      const lines = readFileSync(file, 'utf-8').split('\n');
      lines.forEach((line, i) => {
        if (!/^\s*<table\b/.test(line)) return;
        let k = i - 1;
        while (k >= 0 && lines[k].trim() === '') k--;
        if (k < 0 || !opensScroller(lines[k])) bare.push(`${relative(root, file)}:${i + 1}`);
      });
    }
    expect(bare).toEqual([]);
  });
});
