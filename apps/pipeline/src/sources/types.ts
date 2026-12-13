import type { DigestDate, Sighting } from '@repo-digest/domain';
import type { FetchLike, GitHubClient } from '../github.js';

export interface RawSighting {
  nameWithOwner: string;
  sighting: Sighting;
}

export interface SourceContext {
  fetch: FetchLike;
  github: GitHubClient;
  /** Active tags with weight > 0, normalised. */
  tags: readonly string[];
  today: DigestDate;
  now: Date;
}

/** Throws on failure; the caller records the source in failedSources (FR-009). */
export type SourceFn = (ctx: SourceContext) => Promise<RawSighting[]>;

const RESERVED_OWNERS = new Set([
  'about',
  'apps',
  'collections',
  'customer-stories',
  'enterprise',
  'explore',
  'features',
  'issues',
  'login',
  'marketplace',
  'notifications',
  'orgs',
  'pricing',
  'pulls',
  'readme',
  'search',
  'security',
  'settings',
  'site',
  'sponsors',
  'topics',
  'trending',
  'users',
]);

/** owner/name from a github.com URL or path, or null when it isn't a repository. */
export function repoFromGitHubPath(pathOrUrl: string): string | null {
  const path = pathOrUrl.replace(/^https?:\/\/(www\.)?github\.com/i, '');
  const match =
    /^\/?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:[/?#].*)?$/.exec(path);
  if (!match?.[1] || !match[2]) return null;
  if (RESERVED_OWNERS.has(match[1].toLowerCase())) return null;
  return `${match[1]}/${match[2]}`;
}

export async function fetchText(
  fetchImpl: FetchLike,
  url: string,
): Promise<string> {
  const res = await fetchImpl(url, {
    headers: { 'user-agent': 'repo-digest (personal, 1 request/day)' },
  });
  if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  return res.text();
}
