import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PATHS, SOURCES, stableStringify } from '@repo-digest/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { runDigest } from '../src/digest.js';
import type { GitHubClient } from '../src/github.js';

const DATE = '2026-12-15';

describe('a run that fails outright (FR-009a)', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  /** A data repo whose profile can't be read, so the run fails before it collects anything. */
  async function brokenRepo(existingDigest?: unknown): Promise<string> {
    dir = await mkdtemp(join(tmpdir(), 'digest-fatal-'));
    await writeFile(join(dir, PATHS.profile), '{"version": 99}');
    if (existingDigest) {
      await mkdir(join(dir, 'digests'), { recursive: true });
      await writeFile(
        join(dir, PATHS.digest(DATE)),
        stableStringify(existingDigest),
      );
    }
    return dir;
  }

  const run = (dataDir: string) =>
    runDigest({
      dataDir,
      date: DATE,
      dryRun: false,
      github: {} as GitHubClient,
      fetch: async () => new Response(''),
      now: new Date('2026-12-15T15:00:00.000Z'),
    });

  it('writes an empty digest when the day has none', async () => {
    const { fatal, digest } = await run(await brokenRepo());
    expect(fatal).toBeTruthy();
    expect(digest.cards).toEqual([]);
    expect(digest.failedSources).toEqual([...SOURCES]);
    const written = JSON.parse(
      await readFile(join(dir, PATHS.digest(DATE)), 'utf8'),
    );
    expect(written).toEqual(digest);
  });

  it("keeps the day's digest when a rerun fails, rather than emptying it", async () => {
    const earlier = {
      version: 1,
      date: DATE,
      generatedAt: '2026-12-15T00:18:00.000Z',
      cards: [{ marker: 'from the earlier run' }],
      failedSources: [],
    };
    const { fatal, digest } = await run(await brokenRepo(earlier));
    expect(fatal).toBeTruthy();
    expect(digest).toEqual(earlier);
    const text = await readFile(join(dir, PATHS.digest(DATE)), 'utf8');
    expect(text).toBe(stableStringify(earlier));
  });
});
