import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PATHS,
  SOURCES,
  stableStringify,
  type Repository,
  type RepoStatusFile,
  type SavedEntry,
  type SavedFile,
  type Source,
} from '@repo-digest/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { runDigest } from '../src/digest.js';
import type { GitHubClient } from '../src/github.js';
import { buildRepoStatus } from '../src/repo-status.js';
import type { SourceFn } from '../src/sources/types.js';

const t0 = '2026-12-01T00:00:00.000Z';

const repo = (id: number, over: Partial<Repository> = {}): Repository => ({
  id,
  nodeId: `n${id}`,
  nameWithOwner: `acme/r${id}`,
  description: null,
  primaryLanguage: null,
  topics: [],
  dependencies: [],
  isArchived: false,
  stars: 10,
  ...over,
});

const entry = (id: number, over: Partial<SavedEntry> = {}): SavedEntry => ({
  repo: repo(id),
  savedAt: t0,
  origin: 'digest',
  note: { value: '', updatedAt: t0 },
  status: { value: 'to-try', updatedAt: t0 },
  removed: { value: false, updatedAt: t0 },
  ...over,
});

const savedFile = (...entries: SavedEntry[]): SavedFile => ({
  version: 1,
  saved: Object.fromEntries(entries.map((e) => [String(e.repo.id), e])),
});

const none: RepoStatusFile = { version: 1, repos: {} };

describe('buildRepoStatus (T041)', () => {
  it('takes archived from the refreshed repo, and marks unresolved nodes unavailable', () => {
    const saved = savedFile(entry(1), entry(2), entry(3));
    const refreshed = new Map<string, Repository | null>([
      ['n1', repo(1)],
      ['n2', repo(2, { isArchived: true })],
      ['n3', null],
    ]);
    expect(buildRepoStatus(saved, refreshed, none)).toEqual({
      version: 1,
      repos: {
        '1': { isArchived: false, unavailable: false },
        '2': { isArchived: true, unavailable: false },
        '3': { isArchived: false, unavailable: true },
      },
    });
  });

  it('an unavailable repo keeps the archived flag it last had', () => {
    const saved = savedFile(entry(1));
    const refreshed = new Map([['n1', null]]);
    const previous: RepoStatusFile = {
      version: 1,
      repos: { '1': { isArchived: true, unavailable: false } },
    };
    expect(buildRepoStatus(saved, refreshed, previous).repos['1']).toEqual({
      isArchived: true,
      unavailable: true,
    });
    // With no earlier status, the save-time flag is the best we know.
    const archivedAtSave = savedFile(
      entry(1, { repo: repo(1, { isArchived: true }) }),
    );
    expect(buildRepoStatus(archivedAtSave, refreshed, none).repos['1']).toEqual(
      { isArchived: true, unavailable: true },
    );
  });

  it('a repo that GitHub gave no answer for keeps the status it last had', () => {
    const previous: RepoStatusFile = {
      version: 1,
      repos: { '1': { isArchived: true, unavailable: false } },
    };
    const saved = savedFile(entry(1));
    expect(buildRepoStatus(saved, new Map(), previous)).toEqual(previous);
  });

  it('a repo that comes back is available again', () => {
    const previous: RepoStatusFile = {
      version: 1,
      repos: { '1': { isArchived: false, unavailable: true } },
    };
    expect(
      buildRepoStatus(savedFile(entry(1)), new Map([['n1', repo(1)]]), previous)
        .repos['1'],
    ).toEqual({ isArchived: false, unavailable: false });
  });

  it('lists saved repos only, not removed ones or ones that were not refreshed', () => {
    const saved = savedFile(
      entry(1, { removed: { value: true, updatedAt: t0 } }),
      entry(2),
    );
    expect(
      buildRepoStatus(saved, new Map([['n1', repo(1)]]), none).repos,
    ).toEqual({});
  });
});

describe('runDigest writes meta/repo-status.json (T041)', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  const noSources = Object.fromEntries(
    SOURCES.map((s) => [s, (async () => []) as SourceFn]),
  ) as Record<Source, SourceFn>;

  const github = (nodes: Map<string, Repository | null>) =>
    ({
      reposByName: async () => new Map(),
      reposByNodeIds: async (ids: readonly string[]) =>
        new Map(ids.map((id) => [id, nodes.get(id) ?? null])),
      currentName: async () => null,
      readme: async () => null,
    }) as unknown as GitHubClient;

  async function run(
    nodes: Map<string, Repository | null>,
    dryRun = false,
  ): Promise<string> {
    dir = await mkdtemp(join(tmpdir(), 'repo-status-'));
    await mkdir(join(dir, 'state'), { recursive: true });
    await writeFile(
      join(dir, PATHS.saved),
      stableStringify(savedFile(entry(1), entry(2))),
    );
    const { fatal } = await runDigest({
      dataDir: dir,
      date: '2026-12-14',
      dryRun,
      github: github(nodes),
      fetch: async () => new Response(''),
      now: new Date('2026-12-13T21:00:00.000Z'),
      sources: noSources,
    });
    expect(fatal).toBeNull();
    return dir;
  }

  it('from the nodes(ids) refresh of saved repos', async () => {
    await run(
      new Map<string, Repository | null>([
        ['n1', repo(1, { isArchived: true })],
        ['n2', null],
      ]),
    );
    const text = await readFile(join(dir, PATHS.repoStatus), 'utf8');
    expect(JSON.parse(text)).toEqual({
      version: 1,
      repos: {
        '1': { isArchived: true, unavailable: false },
        '2': { isArchived: false, unavailable: true },
      },
    });
    expect(text).toBe(stableStringify(JSON.parse(text)));
  });

  it('not on a dry run', async () => {
    await run(new Map(), true);
    await expect(
      readFile(join(dir, PATHS.repoStatus), 'utf8'),
    ).rejects.toThrow();
  });
});
