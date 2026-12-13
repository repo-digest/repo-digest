import { pickDigest, TAG_SLOTS, type Candidate } from '@repo-digest/domain';
import { describe, expect, it } from 'vitest';

const candidate = (id: number, topics: string[], gain: number): Candidate => ({
  repo: {
    id,
    nodeId: `n${id}`,
    nameWithOwner: `o/r${id}`,
    description: null,
    primaryLanguage: null,
    topics,
    dependencies: [],
    isArchived: false,
    stars: 1000 - id,
  },
  sightings: [
    { source: 'github-trending', signal: { kind: 'rank', value: 1 } },
  ],
  gain: { value: gain, basisDays: 7 },
});

const weights = new Map([['react', 1]]);
const ids = (rs: readonly { repo: { id: number } }[]) =>
  rs.map((r) => r.repo.id);

describe('pickDigest batches (FR-005b)', () => {
  // 25 relevant repos ranked by id (lower id = more gain), 3 off-tag repos with big gains.
  const relevant = Array.from({ length: 25 }, (_, i) =>
    candidate(i + 1, ['react'], 100 - i),
  );
  const offTag = [
    candidate(101, ['rust'], 5000),
    candidate(102, ['go'], 4000),
    candidate(103, ['zig'], 3000),
  ];
  const all = [...offTag, ...relevant];

  it('batch 0 is the original digest: top 9 relevant plus the best wildcard', () => {
    const [first] = pickDigest(all, weights);
    expect(ids(first?.picks ?? [])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(first?.wildcard?.repo.id).toBe(101);
  });

  it('later batches continue down the ranking with the next wildcard each', () => {
    const batches = pickDigest(all, weights);
    expect(batches.map((b) => ids(b.picks))).toEqual([
      [1, 2, 3, 4, 5, 6, 7, 8, 9],
      [10, 11, 12, 13, 14, 15, 16, 17, 18],
      [19, 20, 21, 22, 23, 24, 25],
    ]);
    expect(batches.map((b) => b.wildcard?.repo.id)).toEqual([101, 102, 103]);
  });

  it('has no cap: every candidate lands in exactly one batch', () => {
    const many = [
      ...Array.from({ length: 100 }, (_, i) =>
        candidate(i + 1, ['react'], 100),
      ),
      ...Array.from({ length: 30 }, (_, i) => candidate(201 + i, ['go'], 0)),
    ];
    const batches = pickDigest(many, weights);
    const seen = batches.flatMap((b) => [
      ...ids(b.picks),
      ...(b.wildcard ? [b.wildcard.repo.id] : []),
    ]);
    expect(seen).toHaveLength(many.length);
    expect(new Set(seen).size).toBe(many.length);
  });

  it('stops when nothing is left, but always returns the first batch', () => {
    expect(pickDigest([], weights)).toEqual([{ picks: [], wildcard: null }]);
    const few = pickDigest(relevant.slice(0, TAG_SLOTS + 2), weights);
    expect(few.map((b) => ids(b.picks))).toEqual([
      [1, 2, 3, 4, 5, 6, 7, 8, 9],
      [10, 11],
    ]);
    expect(few.map((b) => b.wildcard)).toEqual([null, null]);
  });
});
