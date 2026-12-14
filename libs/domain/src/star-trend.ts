// FR-021b: current stars and the daily trend of a saved repo, from snapshots/stars.json.
import { daysBetween } from './dates.js';
import type { DigestDate } from './files.js';

export interface StarTrend {
  /** Latest snapshot, or the count at save time when the repo has no snapshot yet. */
  stars: number;
  /** Stars gained per day between the two latest snapshots. null = fewer than two snapshots. */
  perDay: number | null;
}

export function starTrend(
  history: readonly { date: DigestDate; stars: number }[] | undefined,
  starsAtSave: number,
): StarTrend {
  const points = [...(history ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const last = points.at(-1);
  const prev = points.at(-2);
  if (!last) return { stars: starsAtSave, perDay: null };
  if (!prev) return { stars: last.stars, perDay: null };
  const days = daysBetween(prev.date, last.date);
  return {
    stars: last.stars,
    perDay: days > 0 ? Math.round((last.stars - prev.stars) / days) : null,
  };
}
