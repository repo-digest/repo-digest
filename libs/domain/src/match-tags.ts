// FR-012 / R9
import type { Repository } from './files.js';
import { dependencyKeys, normalise } from './normalise.js';

type Matchable = Pick<
  Repository,
  'topics' | 'primaryLanguage' | 'dependencies'
>;

/** The user's tags (already normalised) that match the repo's topics, language or dependencies. */
export function matchTags(repo: Matchable, tags: readonly string[]): string[] {
  const keys = new Set<string>(repo.topics.map(normalise));
  if (repo.primaryLanguage) keys.add(normalise(repo.primaryLanguage));
  for (const dep of repo.dependencies)
    for (const key of dependencyKeys(dep)) keys.add(key);
  return tags.filter((tag) => keys.has(tag));
}
