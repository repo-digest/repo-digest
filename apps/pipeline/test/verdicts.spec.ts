import {
  editSaved,
  parseVerdicts,
  planVerdicts,
  withVerdictNote,
  type SavedEntry,
  type SavedFile,
} from '@repo-digest/domain';
import { describe, expect, it } from 'vitest';

const t0 = '2026-12-01T00:00:00.000Z';

const entry = (
  id: number,
  name: string,
  over: Partial<SavedEntry> = {},
): SavedEntry => ({
  repo: {
    id,
    nodeId: `n${id}`,
    nameWithOwner: name,
    description: null,
    primaryLanguage: null,
    topics: [],
    dependencies: [],
    isArchived: false,
    stars: 1,
  },
  savedAt: t0,
  origin: 'digest',
  note: { value: '', updatedAt: t0 },
  status: { value: 'to-try', updatedAt: t0 },
  removed: { value: false, updatedAt: t0 },
  ...over,
});

const file = (...entries: SavedEntry[]): SavedFile => ({
  version: 1,
  saved: Object.fromEntries(entries.map((e) => [String(e.repo.id), e])),
});

/** Shaped like a real chat reply: prose, a per-repo section, then the summary table. */
const reply = `
Here is my evaluation.

### acme/rocket
Looks great. **Verdict: Adopt**

## Summary

| Name | Verdict | Reason |
|------|:-------:|--------|
| \`acme/rocket\` | **Adopt** | Mature, well tested, fits your React work |
| [Acme/Sled](https://github.com/acme/sled) | Trial | Promising \\| but young |
| acme/hype | ❌ Skip | Star spike, no releases |

acme/rocket and acme/sled overlap; pick one.
`;

describe('parseVerdicts (FR-021d)', () => {
  it('reads name, verdict and reason from a chat reply table', () => {
    expect(parseVerdicts(reply)).toEqual([
      {
        name: 'acme/rocket',
        verdict: 'Adopt',
        reason: 'Mature, well tested, fits your React work',
      },
      { name: 'Acme/Sled', verdict: 'Trial', reason: 'Promising | but young' },
      { name: 'acme/hype', verdict: 'Skip', reason: 'Star spike, no releases' },
    ]);
  });

  it('finds columns by header in any order, with extra columns', () => {
    const text = [
      '| # | Verdict | Confidence | Why | Repository |',
      '|---|---|---|---|---|',
      '| 1 | Watch | low | Not ready yet | https://github.com/acme/later |',
    ].join('\n');
    expect(parseVerdicts(text)).toEqual([
      { name: 'acme/later', verdict: 'Watch', reason: 'Not ready yet' },
    ]);
  });

  it('works without a header or outer pipes, taking the longest other cell as the reason', () => {
    const text =
      'acme/one | Trial | low\nacme/two | skip | abandoned since 2024';
    expect(parseVerdicts(text)).toEqual([
      { name: 'acme/one', verdict: 'Trial', reason: 'low' },
      { name: 'acme/two', verdict: 'Skip', reason: 'abandoned since 2024' },
    ]);
  });

  it('keeps the last row when a repo appears twice', () => {
    const text = '| acme/a | Trial | first |\n| ACME/A | Adopt | second |';
    expect(parseVerdicts(text)).toEqual([
      { name: 'ACME/A', verdict: 'Adopt', reason: 'second' },
    ]);
  });

  it('ignores prose, rules, and rows without a verdict or name', () => {
    expect(
      parseVerdicts(
        'No table here.\n| Name | Verdict | Reason |\n|---|---|---|\n| acme/x | maybe | ? |\n| — | Adopt | no name |',
      ),
    ).toEqual([]);
  });

  it('drops a .git suffix from repo URLs', () => {
    expect(
      parseVerdicts('| https://github.com/acme/x.git | Adopt | ok |')[0]?.name,
    ).toBe('acme/x');
  });
});

describe('withVerdictNote (FR-021d)', () => {
  it('adds the verdict line to an empty note', () => {
    expect(withVerdictNote('', 'Trial', 'try it small')).toBe(
      'Verdict: Trial - try it small',
    );
    expect(withVerdictNote('', 'Adopt', '')).toBe('Verdict: Adopt');
  });

  it('puts the verdict first and keeps the rest of the note', () => {
    expect(withVerdictNote('for the side project', 'Watch', 'not ready')).toBe(
      'Verdict: Watch - not ready\nfor the side project',
    );
  });

  it('replaces an earlier verdict line wherever it is', () => {
    const note = 'mine\nVerdict: Trial - old reason\nmore of mine';
    expect(withVerdictNote(note, 'Skip', 'dead')).toBe(
      'Verdict: Skip - dead\nmine\nmore of mine',
    );
    expect(
      withVerdictNote(withVerdictNote(note, 'Skip', 'dead'), 'Adopt', 'back'),
    ).toBe('Verdict: Adopt - back\nmine\nmore of mine');
  });

  it('leaves lines that merely mention a verdict alone', () => {
    expect(withVerdictNote('My verdict: unsure', 'Trial', 'r')).toBe(
      'Verdict: Trial - r\nMy verdict: unsure',
    );
  });
});

describe('planVerdicts (FR-021d)', () => {
  const saved = file(
    entry(1, 'acme/rocket', { note: { value: 'from HN', updatedAt: t0 } }),
    entry(2, 'acme/sled', { status: { value: 'using', updatedAt: t0 } }),
    entry(3, 'acme/hype', { status: { value: 'tried', updatedAt: t0 } }),
    entry(4, 'acme/gone', { removed: { value: true, updatedAt: t0 } }),
  );

  it('matches saved repos case-insensitively and lists the rest as unknown', () => {
    const plan = planVerdicts(
      [
        ...parseVerdicts(reply),
        { name: 'acme/gone', verdict: 'Adopt', reason: '' },
        { name: 'other/repo', verdict: 'Trial', reason: '' },
      ],
      saved,
    );
    expect(plan.matched.map((m) => [m.repoId, m.name, m.verdict])).toEqual([
      [1, 'acme/rocket', 'Adopt'],
      [2, 'acme/sled', 'Trial'],
      [3, 'acme/hype', 'Skip'],
    ]);
    // A removed repo is not in the saved list either.
    expect(plan.unknown).toEqual(['acme/gone', 'other/repo']);
  });

  it('writes the verdict note and reviewed mark, and drops only on Skip', () => {
    const plan = planVerdicts(parseVerdicts(reply), saved);
    expect(plan.edits).toEqual({
      '1': {
        note: 'Verdict: Adopt - Mature, well tested, fits your React work\nfrom HN',
        reviewed: true,
      },
      '2': { note: 'Verdict: Trial - Promising | but young', reviewed: true },
      '3': {
        note: 'Verdict: Skip - Star spike, no releases',
        reviewed: true,
        status: 'dropped',
      },
    });
    const out = editSaved(saved, plan.edits, '2026-12-14T00:00:00.000Z');
    // Status records what the user did, so non-Skip verdicts leave it alone.
    expect(out?.saved['2']?.status).toEqual({ value: 'using', updatedAt: t0 });
    expect(out?.saved['3']?.status.value).toBe('dropped');
  });

  it('applying the same verdicts again changes nothing', () => {
    const plan = planVerdicts(parseVerdicts(reply), saved);
    const once = editSaved(saved, plan.edits, '2026-12-14T00:00:00.000Z');
    if (!once) throw new Error('first apply was a no-op');
    const again = planVerdicts(parseVerdicts(reply), once);
    expect(editSaved(once, again.edits, '2026-12-15T00:00:00.000Z')).toBeNull();
  });
});
