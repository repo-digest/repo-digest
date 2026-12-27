import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PATHS, type Source } from '@repo-digest/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { runDigest } from '../src/digest.js';
import { GitHubClient } from '../src/github.js';
import type { SourceFn } from '../src/sources/types.js';

const names = Array.from({ length: 100 }, (_, i) => `acme/repo${i}`);

const none: SourceFn = async () => [];
const sources: Record<Source, SourceFn> = {
  'github-trending': async () =>
    names.map((nameWithOwner) => ({
      nameWithOwner,
      sighting: { source: 'github-trending' },
    })) as unknown as Awaited<ReturnType<SourceFn>>,
  trendshift: none,
  'topic-search': none,
  'hacker-news': none,
};

/** GitHub's GraphQL API, which answers 502 to any query that `fails` picks by the repo numbers it asks for. */
function github(fails: (ids: number[]) => boolean) {
  const warnings: string[] = [];
  let calls = 0;
  let waited = 0;
  const fetch = async (_url: string, init?: RequestInit) => {
    calls++;
    const { query } = JSON.parse(String(init?.body)) as { query: string };
    const asked = [...query.matchAll(/(r\d+): repository.*?"repo(\d+)"/g)].map(
      (m) => ({ alias: m[1] ?? '', id: Number(m[2]) }),
    );
    if (fails(asked.map((a) => a.id)))
      return new Response('<html>502 Bad Gateway</html>', { status: 502 });
    const data = Object.fromEntries(
      asked.map(({ alias, id }) => [
        alias,
        {
          databaseId: id + 1,
          id: `R_${id}`,
          nameWithOwner: `acme/repo${id}`,
          description: 'Does useful things.',
          stargazerCount: 100,
          isArchived: false,
          primaryLanguage: null,
          repositoryTopics: { nodes: [] },
        },
      ]),
    );
    return new Response(JSON.stringify({ data }));
  };
  const client = new GitHubClient(
    't',
    fetch,
    async (ms) => {
      waited += ms;
    },
    Date.now,
    (m) => warnings.push(m),
  );
  return { client, warnings, calls: () => calls, waited: () => waited };
}

describe('a digest while GitHub GraphQL answers 502 (2026-12-24)', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  const run = async (client: GitHubClient, existing?: string) => {
    dir = existing ?? (await mkdtemp(join(tmpdir(), 'digest-outage-')));
    return runDigest({
      dataDir: dir,
      date: '2026-12-24',
      dryRun: false,
      github: client,
      fetch: async () => new Response(''),
      now: new Date('2026-12-24T00:43:41.000Z'),
      sources,
    });
  };

  it('has cards when one repo makes its whole batch fail', async () => {
    const gh = github((ids) => ids.includes(45));
    const { digest, fatal } = await run(gh.client);
    expect(fatal).toBeNull();
    expect(digest.cards.length).toBeGreaterThan(0);
    expect(digest.failedSources).toEqual([]);
    expect(gh.warnings.join()).toMatch(/20 of 100/);
  });

  it('has cards from what answered when GitHub goes down halfway', async () => {
    const gh = github((ids) => Math.min(...ids) >= 40);
    const { digest, fatal } = await run(gh.client);
    expect(fatal).toBeNull();
    expect(digest.cards.length).toBeGreaterThan(0);
    expect(gh.warnings.join()).toMatch(/60 of 100/);
  });

  it('has cards when the first batch fails as a whole but the next one answers', async () => {
    const gh = github((ids) => ids.includes(5) || ids.includes(25));
    const { digest, fatal } = await run(gh.client);
    expect(fatal).toBeNull();
    expect(digest.cards.length).toBeGreaterThan(0);
    expect(gh.warnings.join()).toMatch(/40 of 100/);
  });

  it("a rerun with answers missing keeps the day's digest and star counts", async () => {
    const full = await run(github(() => false).client);
    const before = await readFile(join(dir, PATHS.stars), 'utf8');
    const gh = github((ids) => Math.min(...ids) >= 40);
    const rerun = await run(gh.client, dir);
    expect(rerun.fatal).toBeNull();
    expect(rerun.digest).toEqual(full.digest);
    expect(await readFile(join(dir, PATHS.stars), 'utf8')).toBe(before);
  });

  it('still fails, and soon, when GitHub answers nothing at all', async () => {
    const gh = github(() => true);
    const { digest, fatal } = await run(gh.client);
    expect(fatal).toMatch(/HTTP 502/);
    expect(digest.cards).toEqual([]);
    expect(gh.calls()).toBeLessThanOrEqual(18);
    expect(gh.waited()).toBeLessThanOrEqual(120_000);
  });
});
