// Local mutations. Each one marks the outbox dirty and schedules a sync (FR-017b).
import {
  BATCH_SIZE,
  DEFAULT_WEIGHT,
  gainValue,
  isValidWildcard,
  isWildcard,
  normalise,
  type Card,
  type SavedEntry,
  type TagEntry,
} from '@repo-digest/domain';
import { getState, nowIso, setState } from './store';
import { scheduleSync } from './sync';

function commitLocal(patch: Parameters<typeof setState>[0]): void {
  setState({
    ...patch,
    dirty: true,
    localVersion: getState().localVersion + 1,
  });
  scheduleSync();
}

/** FR-023 (add part) / T035 */
export function addTags(names: readonly string[]): void {
  const now = nowIso();
  const tags: Record<string, TagEntry> = { ...getState().profile.tags };
  for (const raw of names) {
    const name = normalise(raw);
    if (!name || (isWildcard(name) && !isValidWildcard(name))) continue;
    const existing = tags[name];
    if (existing && !existing.removed.value) continue;
    tags[name] = {
      base: { value: DEFAULT_WEIGHT, setAt: now },
      removed: { value: false, updatedAt: now },
    };
  }
  commitLocal({ profile: { version: 1, tags } });
}

/** Removal is a tombstone (like undo), so it syncs and merges the same way. */
export function removeTag(name: string): void {
  const existing = getState().profile.tags[name];
  if (!existing || existing.removed.value) return;
  const tags = {
    ...getState().profile.tags,
    [name]: { ...existing, removed: { value: true, updatedAt: nowIso() } },
  };
  commitLocal({ profile: { version: 1, tags } });
}

export type SwipeChoice = 'save' | 'skip';

/** FR-014 / T037: a save writes a swipe and a saved entry; a skip records gainAtSkip. */
export function recordSwipe(card: Card, choice: SwipeChoice): void {
  const now = nowIso();
  const key = String(card.repo.id);
  const { swipes, saved } = getState();
  const nextSwipes = {
    ...swipes.swipes,
    [key]: {
      action: choice,
      at: now,
      matchedTags: card.matchedTags,
      gainAtSkip: choice === 'skip' ? gainValue(card.gain) : null,
    },
  };
  const nextSaved = { ...saved.saved };
  if (choice === 'save') {
    const existing = nextSaved[key];
    const entry: SavedEntry = existing
      ? { ...existing, removed: { value: false, updatedAt: now } }
      : {
          repo: card.repo,
          savedAt: now,
          origin: 'digest',
          note: { value: '', updatedAt: now },
          status: { value: 'to-try', updatedAt: now },
          removed: { value: false, updatedAt: now },
        };
    nextSaved[key] = entry;
  }
  commitLocal({
    swipes: { version: 1, swipes: nextSwipes },
    saved: { version: 1, saved: nextSaved },
  });
}

/** FR-015: undo writes a tombstone, so it works the same before and after a sync. */
export function undoSwipe(repoId: number, choice: SwipeChoice): void {
  const now = nowIso();
  const key = String(repoId);
  const { swipes, saved } = getState();
  const nextSaved = { ...saved.saved };
  const existing = nextSaved[key];
  if (choice === 'save' && existing)
    nextSaved[key] = { ...existing, removed: { value: true, updatedAt: now } };
  commitLocal({
    swipes: {
      version: 1,
      swipes: {
        ...swipes.swipes,
        [key]: { action: 'none', at: now, matchedTags: [], gainAtSkip: null },
      },
    },
    saved: { version: 1, saved: nextSaved },
  });
}

/** FR-021a: mark saved repos as reviewed (or not). LWW per repo, so it syncs like a note or status. */
export function setReviewed(repoIds: readonly number[], value: boolean): void {
  const now = nowIso();
  const nextSaved = { ...getState().saved.saved };
  let changed = false;
  for (const id of repoIds) {
    const key = String(id);
    const existing = nextSaved[key];
    if (!existing || (existing.reviewed?.value ?? false) === value) continue;
    nextSaved[key] = { ...existing, reviewed: { value, updatedAt: now } };
    changed = true;
  }
  if (changed) commitLocal({ saved: { version: 1, saved: nextSaved } });
}

/** FR-005b: reveal the next batch of the current digest's extra cards. Device-local, so no sync. */
export function revealMoreCards(): void {
  const { digest, revealedExtra } = getState();
  if (!digest) return;
  const shown = revealedExtra?.date === digest.date ? revealedExtra.count : 0;
  const count = Math.min(shown + BATCH_SIZE, digest.extraCards?.length ?? 0);
  setState({ revealedExtra: { date: digest.date, count } });
}
