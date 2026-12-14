import {
  EVALUATION_INSTRUCTIONS,
  evaluationExport,
  mergeSaved,
  starTrend,
  type SavedEntry,
} from '@repo-digest/domain';
import { describe, expect, it } from 'vitest';

const entry = (over: Partial<SavedEntry> = {}): SavedEntry => ({
  repo: {
    id: 1,
    nodeId: 'n1',
    nameWithOwner: 'acme/one',
    description: 'One',
    primaryLanguage: 'Rust',
    topics: ['cli'],
    dependencies: [],
    isArchived: false,
    stars: 100,
  },
  savedAt: '2026-12-01T00:00:00.000Z',
  origin: 'digest',
  note: { value: '', updatedAt: '2026-12-01T00:00:00.000Z' },
  status: { value: 'to-try', updatedAt: '2026-12-01T00:00:00.000Z' },
  removed: { value: false, updatedAt: '2026-12-01T00:00:00.000Z' },
  ...over,
});

describe('starTrend (FR-021b)', () => {
  it('falls back to the count at save time when there is no snapshot', () => {
    expect(starTrend(undefined, 100)).toEqual({ stars: 100, perDay: null });
    expect(starTrend([], 100)).toEqual({ stars: 100, perDay: null });
  });

  it('uses the latest snapshot, with no trend from a single point', () => {
    expect(starTrend([{ date: '2026-12-10', stars: 150 }], 100)).toEqual({
      stars: 150,
      perDay: null,
    });
  });

  it('gives the change between the two latest snapshots, in any order', () => {
    const history = [
      { date: '2026-12-12', stars: 500 },
      { date: '2026-12-10', stars: 100 },
      { date: '2026-12-11', stars: 380 },
    ];
    expect(starTrend(history, 0)).toEqual({ stars: 500, perDay: 120 });
  });

  it('reports a loss as a negative trend', () => {
    const history = [
      { date: '2026-12-11', stars: 500 },
      { date: '2026-12-12', stars: 497 },
    ];
    expect(starTrend(history, 0).perDay).toBe(-3);
  });

  it('spreads a gap between snapshots over its days', () => {
    const history = [
      { date: '2026-12-09', stars: 100 },
      { date: '2026-12-12', stars: 400 },
    ];
    expect(starTrend(history, 0).perDay).toBe(100);
  });
});

describe('reviewed mark (FR-021a)', () => {
  const at = (iso: string, value: boolean) => ({ value, updatedAt: iso });
  const file = (e: SavedEntry) => ({ version: 1 as const, saved: { '1': e } });

  it('latest edit wins across devices', () => {
    const a = entry({ reviewed: at('2026-12-02T00:00:00.000Z', true) });
    const b = entry({ reviewed: at('2026-12-03T00:00:00.000Z', false) });
    expect(mergeSaved(file(a), file(b)).saved['1']?.reviewed?.value).toBe(
      false,
    );
    expect(mergeSaved(file(b), file(a)).saved['1']?.reviewed?.value).toBe(
      false,
    );
  });

  it('a mark survives a merge with a file written before the field existed', () => {
    const marked = entry({ reviewed: at('2026-12-02T00:00:00.000Z', true) });
    expect(
      mergeSaved(file(entry()), file(marked)).saved['1']?.reviewed?.value,
    ).toBe(true);
    expect(
      mergeSaved(file(marked), file(entry())).saved['1']?.reviewed?.value,
    ).toBe(true);
  });

  it('older files stay without the field', () => {
    expect(
      mergeSaved(file(entry()), file(entry())).saved['1'],
    ).not.toHaveProperty('reviewed');
  });
});

describe('evaluationExport (FR-021c)', () => {
  it('lists the picked repos in order with current stars and trend', () => {
    const second = entry({
      repo: { ...entry().repo, id: 2, nameWithOwner: 'acme/two' },
      note: { value: '  maybe for the CLI  ', updatedAt: '' },
    });
    const out = evaluationExport(
      [
        { entry: entry(), trend: { stars: 900, perDay: 12 } },
        { entry: second, trend: { stars: 50, perDay: null } },
      ],
      ['rust', 'cli'],
      '2026-12-14T00:00:00.000Z',
    );
    expect(out).toEqual({
      instructions: EVALUATION_INSTRUCTIONS,
      context: {
        exportedAt: '2026-12-14T00:00:00.000Z',
        interests: ['cli', 'rust'],
      },
      repos: [
        {
          name: 'acme/one',
          url: 'https://github.com/acme/one',
          description: 'One',
          language: 'Rust',
          topics: ['cli'],
          stars: 900,
          starsPerDay: 12,
          archived: false,
          savedAt: '2026-12-01T00:00:00.000Z',
          status: 'to-try',
        },
        expect.objectContaining({
          name: 'acme/two',
          stars: 50,
          starsPerDay: null,
          note: 'maybe for the CLI',
        }),
      ],
    });
    expect(out.repos[0]).not.toHaveProperty('note');
  });
});

describe('evaluation instructions (FR-021c)', () => {
  const text = EVALUATION_INSTRUCTIONS.join('\n');

  it('covers every assessment area and the verdict scale', () => {
    for (const area of [
      'Claims',
      'Usefulness',
      'Functionality and maturity',
      'Health and trust',
      'Fit',
    ])
      expect(text).toContain(`${area}:`);
    for (const verdict of ['Adopt', 'Trial', 'Watch', 'Skip'])
      expect(text).toContain(verdict);
  });

  it('only refers to fields the export actually has', () => {
    const referenced = [...text.matchAll(/`([\w.]+)`/g)].map((m) => m[1]);
    const out = evaluationExport(
      [{ entry: entry(), trend: { stars: 1, perDay: 1 } }],
      [],
      '',
    );
    const repo = { ...out.repos[0], note: '' };
    for (const field of referenced) {
      const [head, sub] = (field ?? '').split('.');
      if (sub) expect(out).toHaveProperty([head ?? '', sub]);
      else expect({ ...out, ...repo }).toHaveProperty(head ?? '');
    }
  });
});
