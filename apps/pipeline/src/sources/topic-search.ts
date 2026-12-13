// T024 / R6: one search per active tag, repos created in the last 90 days, by stars.
import { addDays } from '@repo-digest/domain';
import type { RawSighting, SourceFn } from './types.js';

const PER_TAG = 20;
const CREATED_WITHIN_DAYS = 90;

export const fetchTopicSearch: SourceFn = async (ctx) => {
  const since = addDays(ctx.today, -CREATED_WITHIN_DAYS);
  const out: RawSighting[] = [];
  for (const tag of ctx.tags) {
    const names = await ctx.github.searchRepos(
      `topic:${tag} created:>=${since}`,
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
  return out;
};
