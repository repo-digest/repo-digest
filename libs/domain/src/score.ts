// FR-004, FR-005, FR-005a, FR-024a / R10
import { TAG_SLOTS } from './constants.js';
import type { Repository, Sighting, StarGain } from './files.js';
import { matchTags } from './match-tags.js';
import { gainValue } from './star-gain.js';

export interface Candidate {
  repo: Repository;
  sightings: Sighting[];
  gain: StarGain;
}

export interface Ranked extends Candidate {
  matchedTags: string[];
  score: number;
}

/** Effective weight per active (not removed) tag. Zero-weight tags are present with value 0. */
export type TagWeights = ReadonlyMap<string, number>;

export function sourceCount(sightings: readonly Sighting[]): number {
  return new Set(sightings.map((s) => s.source)).size;
}

export function rank(candidate: Candidate, weights: TagWeights): Ranked {
  const matchedTags = matchTags(candidate.repo, [...weights.keys()]);
  const tagSum = matchedTags.reduce(
    (sum, tag) => sum + (weights.get(tag) ?? 0),
    0,
  );
  const momentum = 1 + Math.log10(1 + Math.max(0, gainValue(candidate.gain)));
  const multiSource = 1 + 0.25 * (sourceCount(candidate.sightings) - 1);
  return { ...candidate, matchedTags, score: tagSum * momentum * multiSource };
}

/** Relevant = at least one matched tag with weight > 0. Zero-weight tags never veto (FR-024a). */
export function isRelevant(ranked: Ranked, weights: TagWeights): boolean {
  return ranked.matchedTags.some((tag) => (weights.get(tag) ?? 0) > 0);
}

export interface DigestBatch {
  picks: Ranked[];
  wildcard: Ranked | null;
}

/**
 * Every candidate, in batches of TAG_SLOTS relevant picks plus one wildcard (FR-005, FR-005a, FR-005b).
 * Batch 0 is the digest; later batches continue down the same ranking. A wildcard is never a pick in any batch.
 * Always returns at least one (possibly empty) batch.
 */
export function pickDigest(
  candidates: readonly Candidate[],
  weights: TagWeights,
): DigestBatch[] {
  const ranked = candidates.map((c) => rank(c, weights));
  const relevant = ranked
    .filter((r) => isRelevant(r, weights))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.repo.stars - a.repo.stars ||
        a.repo.id - b.repo.id,
    );
  const picked = new Set(relevant.map((p) => p.repo.id));
  const wildcards = ranked
    .filter((r) => !picked.has(r.repo.id))
    .sort(
      (a, b) =>
        gainValue(b.gain) - gainValue(a.gain) ||
        sourceCount(b.sightings) - sourceCount(a.sightings) ||
        b.repo.stars - a.repo.stars ||
        a.repo.id - b.repo.id,
    );
  const count = Math.max(
    1,
    Math.ceil(relevant.length / TAG_SLOTS),
    wildcards.length,
  );
  return Array.from({ length: count }, (_, b) => ({
    picks: relevant.slice(b * TAG_SLOTS, (b + 1) * TAG_SLOTS),
    wildcard: wildcards[b] ?? null,
  }));
}
