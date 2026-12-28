// Check Claude's result against the request, then add it to assessments/runs.json and assessments/lessons.json, which
// the app reads, and write the full report to assessments/<id>.md.
// Usage: node assess/check.mjs <request.json> <result.json> <id> <output folder>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addLessons, readLessons } from './lessons.mjs';

const VERDICTS = ['Adopt', 'Trial', 'Watch', 'Skip'];
const KEPT_RUNS = 20;
const [requestPath, resultPath, id, out] = process.argv.slice(2);
if (!/^[\w-]+$/.test(id ?? '') || !out)
  fail('usage: check.mjs <request.json> <result.json> <id> <output folder>');
const request = JSON.parse(readFileSync(requestPath, 'utf8'));
const result = JSON.parse(readFileSync(resultPath, 'utf8'));
if (result.is_error || !result.structured_output)
  fail(`Claude gave no result: ${result.subtype} ${result.result ?? ''}`);

const { verdicts, report, handoff, lessons } = result.structured_output;
const expected = new Map(request.repos.map((r) => [r.name, r]));
const seen = new Set();
for (const v of verdicts) {
  if (!expected.has(v.name))
    fail(`verdict for a repo that was not requested: ${v.name}`);
  if (seen.has(v.name)) fail(`two verdicts for ${v.name}`);
  if (!VERDICTS.includes(v.verdict))
    fail(`unknown verdict for ${v.name}: ${v.verdict}`);
  if (!v.reason.trim() || v.reason.length > 500 || /[\r\n|]/.test(v.reason))
    fail(`bad reason for ${v.name}: ${v.reason}`);
  seen.add(v.name);
}
for (const name of expected.keys())
  if (!seen.has(name)) fail(`no verdict for ${name}`);
if (!report.trim()) fail('the report is empty');
// Not worth losing the run for: the app's link then opens the top of the report.
for (const name of expected.keys())
  if (!report.split(/\r?\n/).includes(`### ${name}`))
    console.warn(`the report has no heading for ${name}`);
const needsHandoff = verdicts.some(
  (v) => v.verdict === 'Trial' || v.verdict === 'Watch',
);
if (needsHandoff !== (handoff.trim() !== ''))
  fail('the verification prompt does not match the verdicts');

mkdirSync(out, { recursive: true });
const runsPath = join(out, 'runs.json');
const earlier = existsSync(runsPath)
  ? JSON.parse(readFileSync(runsPath, 'utf8')).runs
  : [];
const run = {
  id,
  finishedAt: new Date().toISOString(),
  rules: request.rules,
  handoff: handoff.trim(),
  verdicts: verdicts.map((v) => ({
    name: v.name,
    commit: expected.get(v.name).commit,
    verdict: v.verdict,
    reason: v.reason.trim(),
  })),
};
// Oldest first. A second try of the same run replaces the first.
const runs = [...earlier.filter((r) => r.id !== id), run].slice(-KEPT_RUNS);
writeFileSync(runsPath, stableStringify({ version: 1, runs }));
const lessonsPath = join(out, 'lessons.json');
const commits = new Map(request.repos.map((r) => [r.name, r.commit]));
writeFileSync(
  lessonsPath,
  stableStringify(addLessons(readLessons(lessonsPath), lessons, commits, id)),
);
writeFileSync(join(out, `${id}.md`), `${report.trim()}\n`);
console.log(
  verdicts
    .map((v) => `${v.verdict.padEnd(6)} ${v.name} - ${v.reason}`)
    .join('\n'),
);
console.log(
  `minutes ${(result.duration_ms / 60000).toFixed(1)}, turns ${result.num_turns}, API-equivalent cost $${result.total_cost_usd?.toFixed(2)}`,
);

/** Keys in alphabetical order, like every other JSON file in this repo. */
function stableStringify(value) {
  const sorted = (_, v) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v;
  return `${JSON.stringify(value, sorted, 2)}\n`;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
