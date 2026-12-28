// The data repo's assess/check.mjs: what it accepts from Claude, and the runs.json and lessons.json that the app reads.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PATHS,
  stableStringify,
  type AssessmentsFile,
  type LessonsFile,
} from '@repo-digest/domain';

const SCRIPT = join(
  import.meta.dirname,
  '../../../data-repo-template/assess/check.mjs',
);
const rocket = { name: 'acme/rocket', verdict: 'Trial', reason: 'Solid' };
const drill = { name: 'acme/drill', verdict: 'Skip', reason: 'Stale' };

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assess-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function check(id: string, output: object, extra: object = {}): void {
  const request = {
    rules: 'work',
    repos: [
      { name: 'acme/rocket', commit: 'c1' },
      { name: 'acme/drill', commit: 'c2' },
    ],
  };
  const result = {
    duration_ms: 60_000,
    num_turns: 3,
    total_cost_usd: 1,
    structured_output: {
      report: '# Report',
      handoff: 'Verify',
      lessons: [],
      ...output,
    },
    ...extra,
  };
  const at = (name: string) => join(dir, name);
  writeFileSync(at('request.json'), JSON.stringify(request));
  writeFileSync(at('result.json'), JSON.stringify(result));
  execFileSync(
    process.execPath,
    [SCRIPT, at('request.json'), at('result.json'), id, at('assessments')],
    { stdio: 'pipe' },
  );
}

const runsText = () => readFileSync(join(dir, PATHS.assessments), 'utf8');
const lessonsText = () => readFileSync(join(dir, PATHS.lessons), 'utf8');
const lessons = () => JSON.parse(lessonsText()) as LessonsFile;
const lesson = {
  text: 'Keep the error text',
  use: 'Hooks',
  effort: 'low',
  repo: 'acme/rocket',
  evidence: 'observed',
  detail: 'hook.sh:3',
  repeats: '',
};
const runs = () => JSON.parse(runsText()) as AssessmentsFile;

describe('assess/check.mjs', () => {
  it('adds each run to runs.json, byte-identical to stableStringify', () => {
    check('1', { verdicts: [rocket, drill] });
    check('2', { verdicts: [drill, rocket] });
    expect(runs().runs.map((r) => r.id)).toEqual(['1', '2']);
    expect(runs().runs[0]).toMatchObject({
      rules: 'work',
      handoff: 'Verify',
      verdicts: [
        { ...rocket, commit: 'c1' },
        { ...drill, commit: 'c2' },
      ],
    });
    expect(runsText()).toBe(stableStringify(runs()));
    expect(readFileSync(join(dir, 'assessments', '1.md'), 'utf8')).toBe(
      '# Report\n',
    );
  });

  it('replaces a run that is tried again, and keeps the latest 20', () => {
    for (let i = 1; i <= 21; i++)
      check(String(i), { verdicts: [rocket, drill] });
    check('21', { verdicts: [rocket, drill] });
    const ids = runs().runs.map((r) => r.id);
    expect(ids).toHaveLength(20);
    expect([ids[0], ids[19]]).toEqual(['2', '21']);
  }, 30_000);

  const other = (change: object) => [rocket, { ...drill, ...change }];
  it.each([
    ['a missing repo', { verdicts: [rocket] }],
    [
      'a repo that was not requested',
      { verdicts: [rocket, drill, { ...drill, name: 'evil/x' }] },
    ],
    ['two verdicts for one repo', { verdicts: [rocket, rocket] }],
    ['an unknown verdict', { verdicts: other({ verdict: 'Buy' }) }],
    ['a pipe in a reason', { verdicts: other({ reason: 'a | b' }) }],
    ['an empty report', { verdicts: [rocket, drill], report: ' ' }],
    ['a Trial with no handoff', { verdicts: [rocket, drill], handoff: '' }],
  ])('refuses %s', (_, output) => {
    expect(() => {
      check('1', output);
    }).toThrow();
    expect(runsText).toThrow();
  });

  it('refuses a result that Claude marked as an error', () => {
    expect(() => {
      check('1', { verdicts: [rocket, drill] }, { is_error: true });
    }).toThrow();
  });

  describe('lessons (FR-021l)', () => {
    const both = [rocket, drill];

    it('adds new lessons, and a repeated one as another source', () => {
      check('1', {
        verdicts: both,
        lessons: [lesson, { ...lesson, text: 'Pin\n versions ' }],
      });
      check('2', {
        verdicts: both,
        lessons: [
          {
            ...lesson,
            text: 'Never drop errors',
            repo: 'acme/drill',
            evidence: 'measured',
            repeats: 'L1',
          },
          { ...lesson, text: 'Third' },
        ],
      });
      const source = { runId: '1', commit: 'c1', detail: 'hook.sh:3' };
      expect(lessons()).toMatchObject({
        nextId: 4,
        lessons: [
          {
            id: 'L1',
            text: 'Keep the error text',
            use: 'Hooks',
            effort: 'low',
            sources: [
              { ...source, repo: 'acme/rocket', evidence: 'observed' },
              {
                runId: '2',
                commit: 'c2',
                repo: 'acme/drill',
                evidence: 'measured',
              },
            ],
          },
          { id: 'L2', text: 'Pin versions' },
          { id: 'L3', text: 'Third' },
        ],
      });
      expect(lessonsText()).toBe(stableStringify(lessons()));
    });

    it('replaces what the first try of a run found, and never uses an id again', () => {
      check('1', { verdicts: both, lessons: [lesson] });
      const again = { ...lesson, text: 'Repeated', repeats: 'L1' };
      check('2', {
        verdicts: both,
        lessons: [again, { ...lesson, text: 'Gone' }],
      });
      check('2', {
        verdicts: both,
        lessons: [again, { ...lesson, text: 'New' }],
      });
      expect(
        lessons().lessons.map((l) => [l.id, l.text, l.sources.length]),
      ).toEqual([
        ['L1', 'Keep the error text', 2],
        ['L3', 'New', 1],
      ]);
    });

    it('keeps the oldest source first when an older run is tried again', () => {
      const again = { ...lesson, repeats: 'L1' };
      check('9', { verdicts: both, lessons: [lesson] });
      check('10', { verdicts: both, lessons: [again] });
      check('9', { verdicts: both, lessons: [again] });
      expect(lessons().lessons[0]?.sources.map((s) => s.runId)).toEqual([
        '9',
        '10',
      ]);
    });

    it('does not take a lesson of the same run for a known one', () => {
      check('1', {
        verdicts: both,
        lessons: [lesson, { ...lesson, text: 'Other', repeats: 'L1' }],
      });
      expect(lessons().lessons.map((l) => l.text)).toEqual([
        'Keep the error text',
        'Other',
      ]);
    });

    it('keeps the verdicts of a result from before lessons existed', () => {
      check('1', { verdicts: both, lessons: undefined });
      expect(runs().runs).toHaveLength(1);
      expect(lessons().lessons).toEqual([]);
    });

    it('leaves out a bad lesson but keeps the verdicts', () => {
      check('1', {
        verdicts: both,
        lessons: [
          { ...lesson, repo: 'evil/x' },
          { ...lesson, text: ' ' },
          { ...lesson, detail: 'x'.repeat(601) },
          { ...lesson, evidence: 'proven' },
          { ...lesson, text: 'Unknown id', repeats: 'L50' },
        ],
      });
      expect(runs().runs).toHaveLength(1);
      expect(lessons().lessons.map((l) => [l.id, l.text])).toEqual([
        ['L1', 'Unknown id'],
      ]);
    });
  });
});
