import { describe, expect, it } from 'vitest';
import { GitHubClient } from '../src/github.js';

const NOW_MS = 1_800_000_000_000;

type Answer =
  number | Error | { status: number; headers: Record<string, string> };

/** A fetch that gives the answers in turn (a thrown Error stands for a dropped connection). */
function replies(...answers: Answer[]) {
  const calls: string[] = [];
  const fetch = async (url: string) => {
    calls.push(url);
    const next = answers.shift() ?? 200;
    if (next instanceof Error) throw next;
    const { status, headers } =
      typeof next === 'number' ? { status: next, headers: {} } : next;
    return new Response(JSON.stringify({ full_name: 'acme/rocket' }), {
      status,
      headers,
    });
  };
  const waits: number[] = [];
  const sleep = async (ms: number) => {
    waits.push(ms);
  };
  return {
    calls,
    waits,
    client: new GitHubClient('t', fetch, sleep, () => NOW_MS),
  };
}

/** GitHub's answer when a rate limit is spent: it resets `inSeconds` from now. */
const limited = (inSeconds: number): Answer => ({
  status: 403,
  headers: {
    'x-ratelimit-remaining': '0',
    'x-ratelimit-reset': String(NOW_MS / 1000 + inSeconds),
  },
});

describe('GitHubClient retries what GitHub fails only for a moment', () => {
  it('a 502, then succeeds', async () => {
    const { calls, waits, client } = replies(502, 200);
    expect(await client.currentName('acme/rocket')).toBe('acme/rocket');
    expect(calls).toHaveLength(2);
    expect(waits).toEqual([2_000]);
  });

  it('a dropped connection, then succeeds', async () => {
    const { calls, client } = replies(new TypeError('fetch failed'), 200);
    expect(await client.currentName('acme/rocket')).toBe('acme/rocket');
    expect(calls).toHaveLength(2);
  });

  it('gives up after three tries', async () => {
    const { calls, waits, client } = replies(503, 502, 504);
    await expect(client.currentName('acme/rocket')).rejects.toThrow(/HTTP 504/);
    expect(calls).toHaveLength(3);
    expect(waits).toEqual([2_000, 8_000]);
  });

  it('not an answer that will not change: 404 and 401 go straight through', async () => {
    const notFound = replies(404);
    expect(await notFound.client.currentName('acme/gone')).toBeNull();
    expect(notFound.calls).toHaveLength(1);
    const denied = replies(401);
    await expect(denied.client.currentName('acme/rocket')).rejects.toThrow(
      /HTTP 401/,
    );
    expect(denied.calls).toHaveLength(1);
  });
});

describe('GitHubClient waits out a spent rate limit', () => {
  it('the per-minute search limit: waits until it resets, then succeeds', async () => {
    const { calls, waits, client } = replies(limited(20), 200);
    expect(await client.currentName('acme/rocket')).toBe('acme/rocket');
    expect(calls).toHaveLength(2);
    expect(waits).toEqual([21_000]);
  });

  it('a secondary limit: waits as long as retry-after says', async () => {
    const { waits, client } = replies(
      { status: 429, headers: { 'retry-after': '5' } },
      200,
    );
    expect(await client.currentName('acme/rocket')).toBe('acme/rocket');
    expect(waits).toEqual([5_000]);
  });

  it('not the hourly limit, which resets too far off: fails at once', async () => {
    const { calls, waits, client } = replies(limited(30 * 60));
    await expect(client.currentName('acme/rocket')).rejects.toThrow(/HTTP 403/);
    expect(calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('not a 403 that is about permissions', async () => {
    const { calls, client } = replies(403);
    await expect(client.currentName('acme/rocket')).rejects.toThrow(/HTTP 403/);
    expect(calls).toHaveLength(1);
  });

  it('gives up after five waits', async () => {
    const { calls, client } = replies(...Array(6).fill(limited(10)));
    await expect(client.currentName('acme/rocket')).rejects.toThrow(/HTTP 403/);
    expect(calls).toHaveLength(6);
  });
});
