// T020: fixture test for the GitHub Trending parser.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseGitHubTrending } from '../src/sources/github-trending.js';

const html = readFileSync(
  join(import.meta.dirname, 'fixtures/github-trending.html'),
  'utf8',
);

describe('parseGitHubTrending', () => {
  it('extracts owner/name and the stars-today signal, skipping non-repo links', () => {
    expect(parseGitHubTrending(html)).toEqual([
      {
        nameWithOwner: 'acme/rocket-cli',
        sighting: {
          source: 'github-trending',
          signal: { kind: 'stars-today', value: 1234 },
        },
      },
      {
        nameWithOwner: 'jane-doe/tiny.lib',
        sighting: {
          source: 'github-trending',
          signal: { kind: 'stars-today', value: 87 },
        },
      },
    ]);
  });

  it('throws when nothing parses, so the source is reported as failed (FR-009)', () => {
    expect(() =>
      parseGitHubTrending('<html><body>Page redesigned</body></html>'),
    ).toThrow(/no repositories parsed/);
  });
});
