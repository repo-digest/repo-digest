// T023 / R5: Trendshift's public trending page. Selectors unverified until a real capture (T052).
import { parse } from 'node-html-parser';
import {
  fetchText,
  repoFromGitHubPath,
  type RawSighting,
  type SourceFn,
} from './types.js';

export const TRENDSHIFT_URL = 'https://trendshift.io/';
const NAME_PATTERN = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/;

/**
 * Repo cards link to /repositories/<id> with "owner/name" as the link text.
 * Falls back to direct github.com links. Rank = order of first appearance.
 */
export function parseTrendshift(html: string): RawSighting[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string | null) => {
    if (!name || seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    names.push(name);
  };
  const root = parse(html);
  for (const a of root.querySelectorAll('a[href^="/repositories/"]')) {
    const text = a.textContent.trim();
    if (NAME_PATTERN.test(text)) add(text);
  }
  if (names.length === 0) {
    for (const a of root.querySelectorAll('a[href*="github.com/"]'))
      add(repoFromGitHubPath(a.getAttribute('href') ?? ''));
  }
  if (names.length === 0)
    throw new Error('Trendshift: no repositories parsed (markup changed?)');
  return names.map((nameWithOwner, i) => ({
    nameWithOwner,
    sighting: { source: 'trendshift', signal: { kind: 'rank', value: i + 1 } },
  }));
}

export const fetchTrendshift: SourceFn = async (ctx) =>
  parseTrendshift(await fetchText(ctx.fetch, TRENDSHIFT_URL));
