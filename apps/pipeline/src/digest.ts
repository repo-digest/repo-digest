// T032: collect → enrich → merge → refresh (+ repo status, T041) → snapshot → filter → score → summaries → write.
import {
  emptyProfile,
  emptyRepoStatus,
  emptySaved,
  emptyStars,
  emptySwipes,
  gainValue,
  pickDigest,
  PATHS,
  shouldResurface,
  SOURCES,
  starGain,
  summarise,
  type Candidate,
  type Card,
  type DigestBatch,
  type DigestDate,
  type DigestFile,
  type ProfileFile,
  type Ranked,
  type Repository,
  type Sighting,
  type Source,
  type TagWeights,
} from '@repo-digest/domain';
import { dataExists, readData, writeData } from './data-files.js';
import type { FetchLike, GitHubClient } from './github.js';
import { buildRepoStatus } from './repo-status.js';
import { errorMessage } from './result.js';
import { updateSnapshots } from './snapshots.js';
import { fetchGitHubTrending } from './sources/github-trending.js';
import { fetchHackerNews } from './sources/hacker-news.js';
import { fetchTopicSearch } from './sources/topic-search.js';
import { fetchTrendshift } from './sources/trendshift.js';
import type { RawSighting, SourceContext, SourceFn } from './sources/types.js';

/** Long enough for each source to finish, so only a hung one fails. */
const SOURCE_TIMEOUT_MS: Record<Source, number> = {
  'github-trending': 30_000,
  trendshift: 30_000,
  'hacker-news': 30_000,
  // One search per tag, and search allows 30 a minute: past 30 tags it waits for the limit to reset.
  'topic-search': 5 * 60_000,
};

export const DEFAULT_SOURCES: Record<Source, SourceFn> = {
  'github-trending': fetchGitHubTrending,
  trendshift: fetchTrendshift,
  'topic-search': fetchTopicSearch,
  'hacker-news': fetchHackerNews,
};

export interface DigestOptions {
  dataDir: string;
  date: DigestDate;
  dryRun: boolean;
  github: GitHubClient;
  fetch: FetchLike;
  now: Date;
  sources?: Record<Source, SourceFn>;
  log?: (message: string) => void;
}

export interface DigestRun {
  digest: DigestFile;
  /** Set when the run hit a fatal error and kept the day's digest, or wrote an empty one (FR-009a). */
  fatal: string | null;
}

/** Active (not removed) tags → base weight. T046 replaces base weight with the derived weight. */
export function baseTagWeights(profile: ProfileFile): TagWeights {
  const weights = new Map<string, number>();
  for (const [name, tag] of Object.entries(profile.tags))
    if (!tag.removed.value) weights.set(name, tag.base.value);
  return weights;
}

export async function runDigest(opts: DigestOptions): Promise<DigestRun> {
  const log = opts.log ?? (() => undefined);
  try {
    const digest = await buildDigest(opts, log);
    return { digest, fatal: null };
  } catch (error) {
    const fatal = errorMessage(error);
    const path = PATHS.digest(opts.date);
    const empty = () => emptyDigest(opts.date, opts.now, [...SOURCES]);
    // A rerun that fails keeps the day's digest rather than emptying it: there is still one for the day (FR-009a).
    if (await dataExists(opts.dataDir, path)) {
      log(
        `fatal: ${fatal} - keeping the digest already written for ${opts.date}`,
      );
      return { digest: await readData(opts.dataDir, path, empty), fatal };
    }
    log(`fatal: ${fatal} - writing an empty digest`);
    const digest = empty();
    if (!opts.dryRun) await writeData(opts.dataDir, path, digest);
    return { digest, fatal };
  }
}

async function buildDigest(
  opts: DigestOptions,
  log: (m: string) => void,
): Promise<DigestFile> {
  const { dataDir, date, github } = opts;
  const [profile, swipes, saved, stars, repoStatus] = await Promise.all([
    readData(dataDir, PATHS.profile, emptyProfile),
    readData(dataDir, PATHS.swipes, emptySwipes),
    readData(dataDir, PATHS.saved, emptySaved),
    readData(dataDir, PATHS.stars, emptyStars),
    readData(dataDir, PATHS.repoStatus, emptyRepoStatus),
  ]);
  const weights = baseTagWeights(profile);

  // Collect (each source isolated; failures → failedSources, FR-009)
  const ctx: SourceContext = {
    fetch: opts.fetch,
    github,
    tags: [...weights].filter(([, w]) => w > 0).map(([name]) => name),
    today: date,
    now: opts.now,
  };
  const sources = opts.sources ?? DEFAULT_SOURCES;
  const failedSources: Source[] = [];
  const raw: RawSighting[] = [];
  await Promise.all(
    SOURCES.map(async (source) => {
      try {
        const found = await withTimeout(
          sources[source](ctx),
          SOURCE_TIMEOUT_MS[source],
          source,
        );
        log(`${source}: ${found.length} sightings`);
        raw.push(...found);
      } catch (error) {
        log(`${source}: FAILED ${errorMessage(error)}`);
        failedSources.push(source);
      }
    }),
  );

  // Enrich by owner/name, then merge by databaseId (FR-003, R3, R8)
  const { byName, incomplete } = await resolveNames(
    github,
    raw.map((r) => r.nameWithOwner),
  );
  const merged = new Map<number, { repo: Repository; sightings: Sighting[] }>();
  for (const { nameWithOwner, sighting } of raw) {
    const repo = byName.get(nameWithOwner.toLowerCase());
    if (!repo) continue;
    const entry = merged.get(repo.id) ?? { repo, sightings: [] };
    if (!entry.sightings.some((s) => s.source === sighting.source))
      entry.sightings.push(sighting);
    merged.set(repo.id, entry);
  }

  // Refresh saved + skipped repos so their snapshots stay current (FR-008, R19)
  const savedIds = new Set(
    Object.entries(saved.saved)
      .filter(([, s]) => !s.removed.value)
      .map(([id]) => Number(id)),
  );
  const skips = new Map(
    Object.entries(swipes.swipes)
      .filter(([, s]) => s.action === 'skip')
      .map(([id, s]) => [Number(id), s.gainAtSkip] as const),
  );
  const keepIds = new Set([...savedIds, ...skips.keys()]);
  const nodeIds = [...keepIds]
    .map(
      (id) =>
        saved.saved[String(id)]?.repo.nodeId ?? stars.repos[String(id)]?.nodeId,
    )
    .filter((nodeId): nodeId is string => typeof nodeId === 'string');
  const byNodeId = await github.reposByNodeIds(nodeIds);
  const refreshed = [...byNodeId.values()].filter(
    (r): r is Repository => r !== null,
  );
  // Archived / unavailable for the saved list (T041); null = the node no longer resolves.
  const nextRepoStatus = buildRepoStatus(saved, byNodeId, repoStatus);

  // Snapshot, then compute gains (the window excludes today, so order doesn't matter)
  const nextStars = updateSnapshots(
    stars,
    date,
    [...[...merged.values()].map((m) => m.repo), ...refreshed],
    keepIds,
  );
  const candidates: Candidate[] = [];
  for (const { repo, sightings } of merged.values()) {
    const gain = starGain(
      nextStars.repos[String(repo.id)]?.history ?? [],
      date,
      repo.stars,
    );
    if (savedIds.has(repo.id)) continue; // FR-006
    if (
      skips.has(repo.id) &&
      !shouldResurface(gainValue(gain), skips.get(repo.id) ?? null)
    )
      continue; // FR-007
    candidates.push({ repo, sightings, gain });
  }
  log(`candidates after filters: ${candidates.length}`);

  const [first, ...rest] = pickDigest(candidates, weights);
  const toCards = async (batch: DigestBatch | undefined): Promise<Card[]> => {
    if (!batch) return [];
    const out: Card[] = [];
    for (const ranked of batch.picks)
      out.push(await toCard(github, ranked, false));
    if (batch.wildcard) out.push(await toCard(github, batch.wildcard, true));
    return out;
  };
  const cards = await toCards(first);
  const extraCards: Card[] = [];
  for (const batch of rest) extraCards.push(...(await toCards(batch)));

  const digest: DigestFile = {
    version: 1,
    date,
    generatedAt: opts.now.toISOString(),
    cards,
    extraCards,
    failedSources: SOURCES.filter((s) => failedSources.includes(s)),
  };
  if (!opts.dryRun) {
    await writeData(dataDir, PATHS.stars, nextStars);
    await writeData(dataDir, PATHS.repoStatus, nextRepoStatus);
  }
  // A rerun that lacks answers would thin out the digest the day already has.
  if (incomplete && (await dataExists(dataDir, PATHS.digest(date)))) {
    const earlier = await readData(dataDir, PATHS.digest(date), () => digest);
    if (earlier.cards.length > 0) {
      log(`answers missing - keeping the digest already written for ${date}`);
      return earlier;
    }
  }
  if (!opts.dryRun) {
    await writeData(dataDir, PATHS.digest(date), digest);
  }
  return digest;
}

/** `incomplete` = GitHub gave no answer for some names. GraphQL by owner/name; names GraphQL can't find get one REST lookup, which follows renames (R3). */
async function resolveNames(
  github: GitHubClient,
  names: readonly string[],
): Promise<{ byName: Map<string, Repository>; incomplete: boolean }> {
  const found = await github.reposByName(names);
  const incomplete = names.some((n) => !found.has(n.toLowerCase()));
  const out = new Map<string, Repository>();
  const retry = new Map<string, string>(); // current name → original key
  for (const [key, repo] of found) {
    if (repo) out.set(key, repo);
    else {
      const current = await github.currentName(key).catch(() => null);
      if (current && current.toLowerCase() !== key)
        retry.set(current.toLowerCase(), key);
    }
  }
  if (retry.size > 0) {
    const renamed = await github
      .reposByName([...retry.keys()])
      .catch(() => new Map<string, Repository | null>());
    for (const [current, repo] of renamed) {
      const original = retry.get(current);
      if (repo && original) out.set(original, repo);
    }
  }
  return { byName: out, incomplete };
}

async function toCard(
  github: GitHubClient,
  ranked: Ranked,
  isWildcard: boolean,
): Promise<Card> {
  const description = ranked.repo.description?.trim()
    ? ranked.repo.description
    : null;
  const readme = description
    ? null
    : await github.readme(ranked.repo.nameWithOwner).catch(() => null);
  return {
    repo: ranked.repo,
    summary: summarise(description, readme),
    sightings: ranked.sightings,
    gain: ranked.gain,
    matchedTags: ranked.matchedTags,
    isWildcard,
    score: Math.round(ranked.score * 1000) / 1000,
  };
}

function emptyDigest(
  date: DigestDate,
  now: Date,
  failedSources: Source[],
): DigestFile {
  return {
    version: 1,
    date,
    generatedAt: now.toISOString(),
    cards: [],
    failedSources,
  };
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms} ms`)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
