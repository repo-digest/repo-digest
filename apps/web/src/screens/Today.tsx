// T038 / FR-005b, FR-009, FR-016, FR-018
import { BATCH_SIZE, sgDate, type Source } from '@repo-digest/domain';
import { CardStack } from '../components/CardStack';
import { revealMoreCards } from '../data/actions';
import { useEffect, useRef } from 'react';
import { useAppState } from '../data/store';
import { lines } from '../receptionist/lines';
import { say } from '../receptionist/store';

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
  const greetedFor = useRef<string | null>(null);

  const date = digest?.date ?? null;
  const isToday = date === sgDate();
  const extra = digest?.extraCards ?? [];
  const shownExtra = revealed?.date === date ? revealed.count : 0;
  const next = extra.slice(shownExtra, shownExtra + BATCH_SIZE);
  const unswiped = [
    ...(digest?.cards ?? []),
    ...extra.slice(0, shownExtra),
  ].filter((c) => {
    const action = swipes[String(c.repo.id)]?.action;
    return action !== 'save' && action !== 'skip';
  });
  const top = unswiped[0];

  // Mira greets once per digest: the board's size and anything notable on top.
  useEffect(() => {
    const key = date ?? 'none';
    if (greetedFor.current === key) return;
    greetedFor.current = key;
    if (date === null) say(lines.noDigest());
    else if (!top) say(lines.boardEmpty(next.length > 0));
    else say(lines.greet(unswiped.length, isToday, top, new Date().getHours()));
  }, [date, top, next.length, unswiped.length, isToday]);

  if (!digest) {
    return (
      <p className="empty">
        No digest yet. The first one is built at about 04:37 Singapore time.
      </p>
    );
  }
  const moreLabel =
    next.length === 0
      ? null
      : next.some((c) => c.matchedTags.length > 0)
        ? `Show ${next.length} more`
        : `Show ${next.length} more outside your tags`;

  return (
    <>
      <header className="screen-header">
        <span className="eyebrow">Quest board</span>
        <h1>{isToday ? "Today's quests" : `Quests from ${digest.date}`}</h1>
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
          onMore={() => {
            revealMoreCards();
            say(lines.more(next.length));
          }}
        />
      )}
    </>
  );
}
