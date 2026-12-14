// T044 / FR-019a: removing a saved repo tombstones it and records a skip, so it is treated as
// skipped from that moment (FR-007 resurfacing, FR-024 weights). Undo puts both back.
import type {
  DigestDate,
  Iso,
  SavedFile,
  StarsFile,
  SwipeEntry,
  SwipesFile,
} from './files.js';
import { gainValue, starGain } from './star-gain.js';
import { starTrend } from './star-trend.js';

export interface SavedState {
  saved: SavedFile;
  swipes: SwipesFile;
}

/**
 * The star gain to record with the skip: starGain() as of the repo's latest snapshot, which is the
 * freshest count the device has (the pipeline snapshots saved repos daily, FR-008). Unknown counts as 0.
 */
export function gainAtRemoval(
  stars: StarsFile | null,
  repoId: number,
  starsAtSave: number,
  today: DigestDate,
): number {
  const history = stars?.repos[String(repoId)]?.history ?? [];
  const latest = history.reduce<DigestDate | null>(
    (max, p) => (max === null || p.date > max ? p.date : max),
    null,
  );
  const { stars: now } = starTrend(history, starsAtSave);
  return gainValue(starGain(history, latest ?? today, now));
}

export interface Removal extends SavedState {
  /** The swipe the removal replaced, for undo. null when the repo had none (e.g. saved from a brief). */
  previousSwipe: SwipeEntry | null;
}

/** Returns null when the repo is not in the saved list. */
export function removeSaved(
  state: SavedState,
  repoId: number,
  gainAtSkip: number,
  now: Iso,
): Removal | null {
  const key = String(repoId);
  const entry = state.saved.saved[key];
  if (!entry || entry.removed.value) return null;
  const previousSwipe = state.swipes.swipes[key] ?? null;
  return {
    saved: {
      version: 1,
      saved: {
        ...state.saved.saved,
        [key]: { ...entry, removed: { value: true, updatedAt: now } },
      },
    },
    swipes: {
      version: 1,
      swipes: {
        ...state.swipes.swipes,
        [key]: {
          action: 'skip',
          at: now,
          // A digest save carries the card's tags, so the skip lowers them (FR-024).
          // A brief save has no swipe and must not touch weights (FR-028).
          matchedTags:
            previousSwipe?.action === 'save' ? previousSwipe.matchedTags : [],
          gainAtSkip,
        },
      },
    },
    previousSwipe,
  };
}

/** Undo a removal: the repo is saved again and its swipe is what it was, re-stamped so it wins LWW. */
export function restoreSaved(
  state: SavedState,
  repoId: number,
  previousSwipe: SwipeEntry | null,
  now: Iso,
): SavedState | null {
  const key = String(repoId);
  const entry = state.saved.saved[key];
  if (!entry || !entry.removed.value) return null;
  return {
    saved: {
      version: 1,
      saved: {
        ...state.saved.saved,
        [key]: { ...entry, removed: { value: false, updatedAt: now } },
      },
    },
    swipes: {
      version: 1,
      swipes: {
        ...state.swipes.swipes,
        [key]: previousSwipe
          ? { ...previousSwipe, at: now }
          : { action: 'none', at: now, matchedTags: [], gainAtSkip: null },
      },
    },
  };
}
