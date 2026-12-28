// Warns when the local clone of the private data repo is behind: its assess files against data-repo-template/, and
// its copy of the assessment skill against the one that Claude Code synced from the user's account.
// Never fails: CI and other computers have neither. Usage: node scripts/check-data-repo.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = 'tool-adoption-assessment';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const template = join(root, 'data-repo-template');
const clone = process.env.DATA_REPO_CLONE ?? join(root, '../repo-digest-data');
const synced =
  process.env.SYNCED_PLUGINS ?? join(homedir(), '.claude/plugins/synced');

const text = (path) =>
  existsSync(path) ? readFileSync(path, 'utf8').replaceAll('\r\n', '\n') : null;
const files = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => relative(dir, join(e.parentPath, e.name)))
    : [];
const different = (from, to, names) =>
  names.filter((n) => text(join(from, n)) !== text(join(to, n)));
const report = (names, message) => {
  if (names.length > 0) console.log(`WARNING: ${message}: ${names.join(', ')}`);
};

if (existsSync(join(clone, 'assess'))) {
  // The skill and user.md are the owner's own; the template only has examples of them.
  const shared = files(join(template, 'assess'))
    .filter((n) => n !== 'user.md' && !n.startsWith('skill'))
    .map((n) => join('assess', n));
  report(
    different(template, clone, [
      ...shared,
      join('.github', 'workflows', 'assess.yml'),
    ]),
    'the data repo differs from data-repo-template/',
  );

  // Claude Code can keep the plugin under a suffixed folder, such as tool-adoption-assessment~g2.
  const skills = files(synced)
    .filter((n) => n.endsWith(join('skills', SKILL, 'SKILL.md')))
    .map((n) => dirname(join(synced, n)));
  const copy = join(clone, 'assess', 'skill');
  const behind = skills.map((s) => [
    ...new Set(different(s, copy, [...new Set([...files(s), ...files(copy)])])),
  ]);
  if (behind.length > 0 && behind.every((b) => b.length > 0))
    report(
      behind[0],
      `the data repo has another version of the ${SKILL} skill`,
    );
}
