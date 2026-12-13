// T022 / R4: github.com/trending has no API; parse the HTML.
import { parse } from 'node-html-parser';
import {
  fetchText,
  repoFromGitHubPath,
  type RawSighting,
  type SourceFn,
} from './types.js';

export const GITHUB_TRENDING_URL = 'https://github.com/trending?since=daily';

export function parseGitHubTrending(html: string): RawSighting[] {
  const out: RawSighting[] = [];
  for (const article of parse(html).querySelectorAll('article.Box-row')) {
    const href = article.querySelector('h2 a')?.getAttribute('href');
    const nameWithOwner = href ? repoFromGitHubPath(href) : null;
    if (!nameWithOwner) continue;
    const starsToday = /([\d,]+)\s+stars?\s+today/i.exec(
      article.textContent,
    )?.[1];
    out.push({
      nameWithOwner,
      sighting: {
        source: 'github-trending',
        signal: starsToday
          ? { kind: 'stars-today', value: Number(starsToday.replace(/,/g, '')) }
          : { kind: 'rank', value: out.length + 1 },
      },
    });
  }
  if (out.length === 0)
    throw new Error(
      'GitHub Trending: no repositories parsed (markup changed?)',
    );
  return out;
}

export const fetchGitHubTrending: SourceFn = async (ctx) =>
  parseGitHubTrending(await fetchText(ctx.fetch, GITHUB_TRENDING_URL));
