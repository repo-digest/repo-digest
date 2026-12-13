// T024 / R6: one search per active tag, repos created in the last 90 days, by stars.
import {
  addDays,
  isWildcard,
  wildcardSearchTerm,
  wildcardToRegExp,
} from '@repo-digest/domain';
import type { RawSighting, SourceContext, SourceFn } from './types.js';

const PER_TAG = 20;
const CREATED_WITHIN_DAYS = 90;
const TOPICS_PER_WILDCARD = 3;
const TOPIC_CANDIDATES = 30;

export const fetchTopicSearch: SourceFn = async (ctx) => {
  const since = addDays(ctx.today, -CREATED_WITHIN_DAYS);
  const out: RawSighting[] = [];
  for (const tag of ctx.tags) {
    for (const topic of await topicsFor(ctx.github, tag)) {
      const names = await ctx.github.searchRepos(
        `topic:${topic} created:>=${since}`,
        PER_TAG,
      );
      for (const nameWithOwner of names) {
        out.push({
          nameWithOwner,
          sighting: {
            source: 'topic-search',
            signal: { kind: 'tag', value: tag },
          },
        });
      }
    }
  }
  return out;
};

/** GitHub can't search `topic:nest*`, so a wildcard is expanded to its best-matching real topics first. */
async function topicsFor(
  github: SourceContext['github'],
  tag: string,
): Promise<string[]> {
  if (!isWildcard(tag)) return [tag];
  const re = wildcardToRegExp(tag);
  const found = await github.searchTopics(
    wildcardSearchTerm(tag),
    TOPIC_CANDIDATES,
  );
  return found.filter((name) => re.test(name)).slice(0, TOPICS_PER_WILDCARD);
}
