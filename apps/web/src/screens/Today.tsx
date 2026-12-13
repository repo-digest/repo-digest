// T038 / FR-005b, FR-009, FR-016, FR-018
import { BATCH_SIZE, sgDate, type Source } from '@repo-digest/domain';
import { CardStack } from '../components/CardStack';
import { revealMoreCards } from '../data/actions';
import { useAppState } from '../data/store';

const SOURCE_NAME: Record<Source, string> = {
  'github-trending': 'GitHub Trending',
  trendshift: 'Trendshift',
  'topic-search': 'Topic search',
  'hacker-news': 'Hacker News',
};

export function Today() {
  const digest = useAppState((s) => s.digest);
  const swipes = useAppState((s) => s.swipes.swipes);
  const revealed = useAppState((s) => s.revealedExtra);

  if (!digest) {
    return (
      <p className="empty">
        No digest yet. The first one is built at about 04:37 Singapore time.
      </p>
    );
  }
  const isToday = digest.date === sgDate();
  const extra = digest.extraCards ?? [];
  const shownExtra = revealed?.date === digest.date ? revealed.count : 0;
  const next = extra.slice(shownExtra, shownExtra + BATCH_SIZE);
  const moreLabel =
    next.length === 0
      ? null
      : next.some((c) => c.matchedTags.length > 0)
        ? `Show ${next.length} more`
        : `Show ${next.length} more outside your tags`;
  const unswiped = [...digest.cards, ...extra.slice(0, shownExtra)].filter(
    (c) => {
      const action = swipes[String(c.repo.id)]?.action;
      return action !== 'save' && action !== 'skip';
    },
  );

  return (
    <>
      <header className="screen-header">
        <h1>{isToday ? 'Today' : `Digest from ${digest.date}`}</h1>
        {digest.failedSources.length > 0 && (
          <p className="note">
            {digest.failedSources.map((s) => SOURCE_NAME[s]).join(', ')}{' '}
            unavailable today.
          </p>
        )}
      </header>
      {digest.cards.length === 0 ? (
        <p className="empty">No cards available today.</p>
      ) : (
        <CardStack
          cards={unswiped}
          moreLabel={moreLabel}
          onMore={revealMoreCards}
        />
      )}
    </>
  );
}
