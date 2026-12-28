// The data repo's assess/check.mjs: what it accepts from Claude, and the runs.json that the app reads.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PATHS,
  stableStringify,
  type AssessmentsFile,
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
    structured_output: { report: '# Report', handoff: 'Verify', ...output },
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
});
