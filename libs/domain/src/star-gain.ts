// R10: the one star-gain function, used for scoring, the wildcard, gainAtSkip and display.
import { addDays, daysBetween } from './dates.js';
import type { BasisDays, DigestDate, StarGain } from './files.js';

export function starGain(
  history: readonly { date: DigestDate; stars: number }[],
  today: DigestDate,
  starsToday: number,
): StarGain {
  const windowStart = addDays(today, -7);
  const windowEnd = addDays(today, -1);
  let base: { date: DigestDate; stars: number } | undefined;
  for (const point of history) {
    if (point.date < windowStart || point.date > windowEnd) continue;
    if (base === undefined || point.date < base.date) base = point; // closest to today − 7
  }
  if (base === undefined) return null;
  const basisDays = daysBetween(base.date, today) as BasisDays;
  return {
    value: Math.round(((starsToday - base.stars) * 7) / basisDays),
    basisDays,
  };
}

/** Gain as a number: unknown counts as 0 everywhere except display (spec Assumptions). */
export function gainValue(gain: StarGain): number {
  return gain?.value ?? 0;
}
