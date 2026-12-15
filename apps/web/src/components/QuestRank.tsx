// A guild quest rank (S to D) for a card, read from its weekly star gain. Purely a visual summary
// of the gain shown on the card; cards with no known gain carry no rank.
import type { StarGain } from '@repo-digest/domain';

export type Rank = 'S' | 'A' | 'B' | 'C' | 'D';

/** Lowest weekly star gain for each rank, best first. */
const THRESHOLDS: readonly (readonly [Rank, number])[] = [
  ['S', 3000],
  ['A', 1000],
  ['B', 300],
  ['C', 100],
  ['D', -Infinity],
];

export function questRank(gain: StarGain): Rank | null {
  if (gain === null) return null;
  const weekly = (gain.value * 7) / gain.basisDays;
  return THRESHOLDS.find(([, min]) => weekly >= min)?.[0] ?? null;
}

export function QuestRank({ gain }: { gain: StarGain }) {
  const rank = questRank(gain);
  if (!rank) return null;
  return (
    <span
      className={`rank rank-${rank.toLowerCase()}`}
      role="img"
      aria-label={`Rank ${rank} quest`}
      title={`Rank ${rank}, from its weekly star gain`}
    >
      {rank}
    </span>
  );
}
