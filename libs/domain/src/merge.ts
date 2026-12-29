// R13 / FR-017a: latest timestamp wins per field; tombstones are ordinary LWW values.
import type {
  BriefEntry,
  BriefsFile,
  Iso,
  LessonOutcomesFile,
  Lww,
  ProfileFile,
  SavedEntry,
  SavedFile,
  SwipeEntry,
  SwipesFile,
  TagEntry,
} from './files.js';
import { stableStringify } from './files.js';

/** Deterministic tie-break so every device converges on the same value. */
function later<T>(a: T, aAt: Iso, b: T, bAt: Iso): T {
  if (aAt !== bAt) return aAt > bAt ? a : b;
  return stableStringify(a) >= stableStringify(b) ? a : b;
}

export function mergeLww<T>(a: Lww<T>, b: Lww<T>): Lww<T> {
  return later(a, a.updatedAt, b, b.updatedAt);
}

function mergeRecords<V>(
  a: Record<string, V>,
  b: Record<string, V>,
  merge: (x: V, y: V) => V,
): Record<string, V> {
  const out: Record<string, V> = { ...a };
  for (const [key, bv] of Object.entries(b)) {
    const av = out[key];
    out[key] = av === undefined ? bv : merge(av, bv);
  }
  return out;
}

function mergeTag(a: TagEntry, b: TagEntry): TagEntry {
  return {
    base: later(a.base, a.base.setAt, b.base, b.base.setAt),
    removed: mergeLww(a.removed, b.removed),
  };
}

export function mergeProfile(a: ProfileFile, b: ProfileFile): ProfileFile {
  return { version: 1, tags: mergeRecords(a.tags, b.tags, mergeTag) };
}

function mergeSwipe(a: SwipeEntry, b: SwipeEntry): SwipeEntry {
  return later(a, a.at, b, b.at);
}

export function mergeSwipes(a: SwipesFile, b: SwipesFile): SwipesFile {
  return { version: 1, swipes: mergeRecords(a.swipes, b.swipes, mergeSwipe) };
}

function mergeSavedEntry(a: SavedEntry, b: SavedEntry): SavedEntry {
  const head = later(a, a.savedAt, b, b.savedAt);
  const merged: SavedEntry = {
    repo: head.repo,
    savedAt: head.savedAt,
    origin: head.origin,
    note: mergeLww(a.note, b.note),
    status: mergeLww(a.status, b.status),
    removed: mergeLww(a.removed, b.removed),
  };
  // Optional field: a side without it lost to any edit, so the other side wins.
  const reviewed =
    a.reviewed && b.reviewed
      ? mergeLww(a.reviewed, b.reviewed)
      : (a.reviewed ?? b.reviewed);
  if (reviewed) merged.reviewed = reviewed;
  return merged;
}

export function mergeSaved(a: SavedFile, b: SavedFile): SavedFile {
  return { version: 1, saved: mergeRecords(a.saved, b.saved, mergeSavedEntry) };
}

export function mergeLessonOutcomes(
  a: LessonOutcomesFile,
  b: LessonOutcomesFile,
): LessonOutcomesFile {
  return {
    version: 1,
    outcomes: mergeRecords(a.outcomes, b.outcomes, (x, y) =>
      mergeRecords(x, y, mergeLww),
    ),
    projects: mergeRecords(a.projects ?? {}, b.projects ?? {}, mergeLww),
  };
}

function mergeBrief(a: BriefEntry, b: BriefEntry): BriefEntry {
  return later(a, a.updatedAt, b, b.updatedAt);
}

export function mergeBriefs(a: BriefsFile, b: BriefsFile): BriefsFile {
  return { version: 1, briefs: mergeRecords(a.briefs, b.briefs, mergeBrief) };
}
