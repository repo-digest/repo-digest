import {
  gainAtRemoval,
  mergeSaved,
  mergeSwipes,
  removeSaved,
  restoreSaved,
  shouldResurface,
  type SavedEntry,
  type SavedState,
  type StarsFile,
  type SwipeEntry,
} from '@repo-digest/domain';
import { describe, expect, it } from 'vitest';

const t0 = '2026-12-01T00:00:00.000Z';
const t1 = '2026-12-14T00:00:00.000Z';
const t2 = '2026-12-14T00:00:05.000Z';

const entry = (id: number, over: Partial<SavedEntry> = {}): SavedEntry => ({
  repo: {
    id,
    nodeId: `n${id}`,
    nameWithOwner: `acme/r${id}`,
    description: null,
    primaryLanguage: null,
    topics: [],
    dependencies: [],
    isArchived: false,
    stars: 40,
  },
  savedAt: t0,
  origin: 'digest',
  note: { value: '', updatedAt: t0 },
  status: { value: 'to-try', updatedAt: t0 },
  removed: { value: false, updatedAt: t0 },
  ...over,
});

const saveSwipe: SwipeEntry = {
  action: 'save',
  at: t0,
  matchedTags: ['react', 'ai-agents'],
  gainAtSkip: null,
};

const state = (
  entries: SavedEntry[],
  swipes: Record<string, SwipeEntry> = {},
): SavedState => ({
  saved: {
    version: 1,
    saved: Object.fromEntries(entries.map((e) => [String(e.repo.id), e])),
  },
  swipes: { version: 1, swipes },
});

const stars = (id: number, ...points: [string, number][]): StarsFile => ({
  version: 1,
  repos: {
    [String(id)]: {
      nodeId: `n${id}`,
      history: points.map(([date, s]) => ({ date, stars: s })),
    },
  },
});

describe('gainAtRemoval (FR-019a)', () => {
  it('is the 7-day gain as of the latest snapshot', () => {
    const file = stars(
      1,
      ['2026-12-13', 170],
      ['2026-12-06', 100],
      ['2026-12-10', 150],
    );
    expect(gainAtRemoval(file, 1, 40, '2026-12-14')).toBe(70);
  });

  it('scales a shorter basis to 7 days, like starGain', () => {
    const file = stars(1, ['2026-12-12', 100], ['2026-12-13', 110]);
    expect(gainAtRemoval(file, 1, 40, '2026-12-14')).toBe(70);
  });

  it('counts an unknown gain as 0', () => {
    expect(gainAtRemoval(null, 1, 40, '2026-12-14')).toBe(0);
    expect(
      gainAtRemoval(stars(2, ['2026-12-13', 5]), 1, 40, '2026-12-14'),
    ).toBe(0);
    expect(
      gainAtRemoval(stars(1, ['2026-12-13', 500]), 1, 40, '2026-12-14'),
    ).toBe(0);
  });
});

describe('removeSaved (FR-019a)', () => {
  it('tombstones the saved entry and records a skip with the card tags and gain', () => {
    const out = removeSaved(state([entry(1)], { '1': saveSwipe }), 1, 70, t1);
    expect(out?.saved.saved['1']?.removed).toEqual({
      value: true,
      updatedAt: t1,
    });
    expect(out?.swipes.swipes['1']).toEqual({
      action: 'skip',
      at: t1,
      matchedTags: ['react', 'ai-agents'],
      gainAtSkip: 70,
    });
    expect(out?.previousSwipe).toBe(saveSwipe);
  });

  it('a repo saved from a brief is skipped without touching tag weights (FR-028)', () => {
    const out = removeSaved(state([entry(1, { origin: 'brief' })]), 1, 0, t1);
    expect(out?.swipes.swipes['1']?.matchedTags).toEqual([]);
    expect(out?.previousSwipe).toBeNull();
  });

  it('keeps the rest of the entry, so a later save restores the note and status', () => {
    const noted = entry(1, { note: { value: 'keep me', updatedAt: t0 } });
    const out = removeSaved(state([noted]), 1, 0, t1);
    expect(out?.saved.saved['1']?.note.value).toBe('keep me');
  });

  it('does nothing for repos that are not saved', () => {
    const removed = entry(1, { removed: { value: true, updatedAt: t0 } });
    expect(removeSaved(state([removed]), 1, 0, t1)).toBeNull();
    expect(removeSaved(state([]), 1, 0, t1)).toBeNull();
  });

  it('then stays hidden until the gain at least doubles, with the 20-star floor (FR-007)', () => {
    const out = removeSaved(state([entry(1)], { '1': saveSwipe }), 1, 70, t1);
    const gainAtSkip = out?.swipes.swipes['1']?.gainAtSkip ?? null;
    expect(shouldResurface(139, gainAtSkip)).toBe(false);
    expect(shouldResurface(140, gainAtSkip)).toBe(true);
  });

  it('wins over the older save when another device syncs', () => {
    const before = state([entry(1)], { '1': saveSwipe });
    const out = removeSaved(before, 1, 70, t1);
    if (!out) throw new Error('not removed');
    expect(mergeSaved(before.saved, out.saved).saved['1']?.removed.value).toBe(
      true,
    );
    expect(mergeSwipes(before.swipes, out.swipes).swipes['1']?.action).toBe(
      'skip',
    );
  });
});

describe('restoreSaved (undo of a removal)', () => {
  it('brings back the entry and the original save swipe, re-stamped to win LWW', () => {
    const before = state([entry(1)], { '1': saveSwipe });
    const removed = removeSaved(before, 1, 70, t1);
    if (!removed) throw new Error('not removed');
    const restored = restoreSaved(removed, 1, removed.previousSwipe, t2);
    expect(restored?.saved.saved['1']?.removed).toEqual({
      value: false,
      updatedAt: t2,
    });
    expect(restored?.swipes.swipes['1']).toEqual({ ...saveSwipe, at: t2 });
    if (!restored) throw new Error('not restored');
    // Another device that already saw the removal converges on the restore.
    expect(
      mergeSaved(removed.saved, restored.saved).saved['1']?.removed.value,
    ).toBe(false);
    expect(
      mergeSwipes(removed.swipes, restored.swipes).swipes['1']?.action,
    ).toBe('save');
  });

  it('with no earlier swipe, leaves an undo tombstone instead of a skip', () => {
    const removed = removeSaved(
      state([entry(1, { origin: 'brief' })]),
      1,
      0,
      t1,
    );
    if (!removed) throw new Error('not removed');
    expect(restoreSaved(removed, 1, null, t2)?.swipes.swipes['1']).toEqual({
      action: 'none',
      at: t2,
      matchedTags: [],
      gainAtSkip: null,
    });
  });

  it('does nothing when the repo is not removed', () => {
    expect(restoreSaved(state([entry(1)]), 1, null, t2)).toBeNull();
  });
});
