// Reads the Markdown tables that a chat returns. Internal to verdicts.ts and lessons.ts.

// Paired and around whole words only, because paths hold single ones: ~/.claude, pre_commit.sh, src/*.ts.
const EMPHASIS = [
  '\\*\\*',
  '(?<!\\*)\\*(?!\\*)',
  '__',
  '(?<!_)_(?!_)',
  '~~',
].map(
  (mark) =>
    new RegExp(
      `(?<![A-Za-z0-9/])${mark}(?!\\s)([^\\n]+?)(?<!\\s)${mark}(?!\\.?[A-Za-z0-9])`,
      'g',
    ),
);

/** Strip the inline Markdown a chat tends to put in table cells. The text of a code span stays as it is. */
export function plain(cell: string): string {
  const code: string[] = [];
  let text = cell
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // [text](url) → text
    .replace(/`([^`]*)`/g, (_, span: string) => {
      code.push(span);
      return '\0';
    });
  for (const mark of EMPHASIS) text = text.replace(mark, '$1');
  return text
    .replace(/\0/g, () => code.shift() ?? '')
    .replace(/`/g, '')
    .replace(/\\\|/g, '|')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split a Markdown table row on unescaped pipes. Returns null for lines that are not table rows. */
export function cells(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  const parts = trimmed.split(/(?<!\\)\|/);
  if (trimmed.startsWith('|')) parts.shift();
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) parts.pop();
  return parts.map((c) => c.trim());
}

export const isRule = (row: readonly string[]) =>
  row.every((c) => /^:?-{2,}:?$/.test(c));
