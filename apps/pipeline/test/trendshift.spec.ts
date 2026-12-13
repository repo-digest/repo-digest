// T021: fixture test for the Trendshift parser.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTrendshift } from '../src/sources/trendshift.js';

const html = readFileSync(
  join(import.meta.dirname, 'fixtures/trendshift.html'),
  'utf8',
);

describe('parseTrendshift', () => {
  it('extracts owner/name in rank order, de-duplicated', () => {
    expect(parseTrendshift(html)).toEqual([
      {
        nameWithOwner: 'acme/rocket-cli',
        sighting: { source: 'trendshift', signal: { kind: 'rank', value: 1 } },
      },
      {
        nameWithOwner: 'jane-doe/tiny.lib',
        sighting: { source: 'trendshift', signal: { kind: 'rank', value: 2 } },
      },
    ]);
  });

  it('throws when nothing parses, so the source is reported as failed (FR-009)', () => {
    expect(() =>
      parseTrendshift('<html><body>Maintenance</body></html>'),
    ).toThrow(/no repositories parsed/);
  });
});
