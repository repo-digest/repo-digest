// FR-012 / R9
import type { Repository } from './files.js';
import { dependencyKeys, normalise } from './normalise.js';

type Matchable = Pick<
  Repository,
  'topics' | 'primaryLanguage' | 'dependencies'
>;

/** A tag containing `*` is a wildcard pattern, e.g. `nest*` or `*-agent`. */
export function isWildcard(tag: string): boolean {
  return tag.includes('*');
}

/** A wildcard needs at least two literal characters, so `*` alone can't match everything. */
export function isValidWildcard(tag: string): boolean {
  return isWildcard(tag) && tag.replace(/\*/g, '').length >= 2;
}

export function wildcardToRegExp(pattern: string): RegExp {
  const body = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}$`);
}

/** The longest literal run of a wildcard, usable as a GitHub topic search term. */
export function wildcardSearchTerm(pattern: string): string {
  return pattern.split('*').reduce((a, b) => (b.length > a.length ? b : a), '');
}

/** The user's tags (already normalised) that match the repo's topics, language or dependencies. */
export function matchTags(repo: Matchable, tags: readonly string[]): string[] {
  const keys = new Set<string>(repo.topics.map(normalise));
  if (repo.primaryLanguage) keys.add(normalise(repo.primaryLanguage));
  for (const dep of repo.dependencies)
    for (const key of dependencyKeys(dep)) keys.add(key);
  return tags.filter((tag) => {
    if (!isWildcard(tag)) return keys.has(tag);
    const re = wildcardToRegExp(tag);
    return [...keys].some((key) => re.test(key));
  });
}
