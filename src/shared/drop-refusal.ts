const baseName = (fileName: string) => fileName.replace(/\.[^.]+$/, '').toLowerCase();
const isPdf = (fileName: string) => fileName.toLowerCase().endsWith('.pdf');

/**
 * The dropped files without the refused statements (by path) and the PDFs that came
 * with them. A PDF goes by name, so it stays when a kept statement has that name too.
 */
export function withoutRefusedStatements<T extends { fileName: string; filePath: string }>(
  files: T[],
  refusedPaths: ReadonlySet<string>,
): T[] {
  const statements = files.filter((f) => !isPdf(f.fileName));
  const kept = new Set(statements.filter((f) => !refusedPaths.has(f.filePath)).map((f) => baseName(f.fileName)));
  const refused = new Set(statements.filter((f) => refusedPaths.has(f.filePath)).map((f) => baseName(f.fileName)));
  return files.filter((f) => {
    if (!isPdf(f.fileName)) return !refusedPaths.has(f.filePath);
    const name = baseName(f.fileName);
    return !refused.has(name) || kept.has(name);
  });
}
