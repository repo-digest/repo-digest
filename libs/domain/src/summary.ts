// FR-010: About → first real README sentence → "No description".
export const NO_DESCRIPTION = 'No description';
const MAX_LENGTH = 200;

export function summarise(
  description: string | null,
  readme: string | null,
): string {
  const about = clean(description ?? '');
  if (about) return clip(about);
  const sentence = readme ? firstReadmeSentence(readme) : null;
  return sentence ? clip(sentence) : NO_DESCRIPTION;
}

export function firstReadmeSentence(readme: string): string | null {
  const withoutCode = readme
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '\n');
  for (const rawLine of withoutCode.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^#{1,6}\s/.test(line)) continue; // heading
    if (/^(=+|-+|\*+|_+|\|.*)$/.test(line)) continue; // rules, setext underlines, tables
    if (/^\[!\[|^!\[|^\[\s*!\[/.test(line)) continue; // badges / images
    if (
      /^<\/?[a-z][^>]*>$/i.test(line) ||
      /^<(img|p|div|h\d|a|picture|br)\b/i.test(line)
    )
      continue; // HTML-only lines
    const text = clean(stripMarkdown(line));
    if (text.length < 15) continue; // too short to be a real sentence
    const match = /^(.+?[.!?])(?:\s|$)/.exec(text);
    return match?.[1] ?? text;
  }
  return null;
}

function stripMarkdown(line: string): string {
  return line
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~>]+/g, '')
    .replace(/^[-+]\s+/, '');
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function clip(text: string): string {
  return text.length <= MAX_LENGTH
    ? text
    : `${text.slice(0, MAX_LENGTH - 1).trimEnd()}…`;
}
