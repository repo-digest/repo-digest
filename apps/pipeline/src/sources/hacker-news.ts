// T025 / FR-002a / R7: stories linking to a GitHub repo, last 24 h, ≥ 50 points.
import {
  repoFromGitHubPath,
  type RawSighting,
  type SourceFn,
} from './types.js';

const MIN_POINTS = 50;

interface Hit {
  url?: string | null;
  points?: number | null;
}

export function hackerNewsUrl(now: Date): string {
  const since = Math.floor(now.getTime() / 1000) - 86_400;
  const params = new URLSearchParams({
    query: 'github.com',
    restrictSearchableAttributes: 'url',
    tags: 'story',
    numericFilters: `points>=${MIN_POINTS},created_at_i>=${since}`,
    hitsPerPage: '100',
  });
  return `https://hn.algolia.com/api/v1/search_by_date?${params.toString()}`;
}

/** Keeps the highest-scoring story per repo. */
export function parseHackerNews(body: { hits?: Hit[] }): RawSighting[] {
  const best = new Map<string, { name: string; points: number }>();
  for (const hit of body.hits ?? []) {
    if (!hit.url || !/^https?:\/\/(www\.)?github\.com\//i.test(hit.url))
      continue;
    const name = repoFromGitHubPath(hit.url);
    const points = hit.points ?? 0;
    if (!name || points < MIN_POINTS) continue;
    const key = name.toLowerCase();
    const current = best.get(key);
    if (!current || points > current.points) best.set(key, { name, points });
  }
  return [...best.values()].map(({ name, points }) => ({
    nameWithOwner: name,
    sighting: {
      source: 'hacker-news',
      signal: { kind: 'points', value: points },
    },
  }));
}

export const fetchHackerNews: SourceFn = async (ctx) => {
  const res = await ctx.fetch(hackerNewsUrl(ctx.now));
  if (!res.ok) throw new Error(`Hacker News: HTTP ${res.status}`);
  return parseHackerNews((await res.json()) as { hits?: Hit[] });
};
