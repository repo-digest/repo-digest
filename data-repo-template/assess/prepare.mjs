// Build the workspace that Claude reads: request.json, lessons.json, user.md, the skill, and per repo a shallow clone and
// facts.json.
// Usage: GITHUB_TOKEN=... RULES=work|personal node assess/prepare.mjs <workspace> <owner/name> [<owner/name> ...]
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLessons } from './lessons.mjs';

const MAX_REPOS = 10;
const rules = process.env.RULES;
const here = dirname(fileURLToPath(import.meta.url));
const [workspace, ...names] = process.argv.slice(2);
if (!workspace || names.length === 0)
  fail('usage: prepare.mjs <workspace> <owner/name> ...');
if (rules !== 'work' && rules !== 'personal')
  fail('RULES must be work or personal');
if (names.length > MAX_REPOS) fail(`at most ${MAX_REPOS} repos per run`);

const readJson = (path) =>
  JSON.parse(readFileSync(join(here, '..', path), 'utf8'));
const entries = Object.values(readJson('state/saved.json').saved).filter(
  (e) => !e.removed.value,
);
const byName = new Map(
  entries.map((e) => [e.repo.nameWithOwner.toLowerCase(), e]),
);
const picked = [...new Set(names.map((n) => n.toLowerCase()))].map(
  (n) => byName.get(n) ?? fail(`not in the saved list: ${n}`),
);

mkdirSync(workspace, { recursive: true });
cpSync(join(here, 'skill'), join(workspace, 'skill'), { recursive: true });
cpSync(join(here, 'user.md'), join(workspace, 'user.md'));

const interests = Object.entries(readJson('profile.json').tags)
  .filter(([, t]) => !t.removed.value)
  .map(([name]) => name)
  .sort();
const repos = await Promise.all(picked.map(prepareRepo));
write('request.json', { rules, context: { interests }, repos });
write(
  'lessons.json',
  readLessons(join(here, '../assessments/lessons.json')).lessons.map(
    ({ id, text }) => ({ id, text }),
  ),
);
console.log(
  `prepared ${repos.length} repos: ${repos.map((r) => `${r.name}@${r.commit.slice(0, 7)}`).join(', ')}`,
);

async function prepareRepo({ repo, note, savedAt, status }) {
  const name = repo.nameWithOwner;
  if (!/^[\w.-]+\/[\w.-]+$/.test(name)) fail(`bad repo name: ${name}`);
  const folder = `repos/${name.replace('/', '__')}`;
  const source = join(workspace, folder, 'source');
  mkdirSync(dirname(source), { recursive: true });
  // Untrusted content: no symlinks, no submodules, no LFS downloads, and no git metadata left behind.
  try {
    execFileSync(
      'git',
      [
        '-c',
        'core.symlinks=false',
        'clone',
        '--quiet',
        '--depth',
        '1',
        `https://github.com/${name}.git`,
        source,
      ],
      {
        env: {
          ...process.env,
          GITHUB_TOKEN: '',
          GIT_LFS_SKIP_SMUDGE: '1',
          GIT_TERMINAL_PROMPT: '0',
        },
      },
    );
  } catch {
    fail(`cannot clone ${name}, see the error above`);
  }
  const commit = execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  rmSync(join(source, '.git'), { recursive: true, force: true });
  defuse(source);

  const [meta, releases, commits, contributors, issues, pulls] =
    await Promise.all([
      api(`/repos/${name}`),
      api(`/repos/${name}/releases?per_page=10`),
      api(`/repos/${name}/commits?per_page=30`),
      api(`/repos/${name}/contributors?per_page=10`),
      api(`/repos/${name}/issues?state=all&sort=updated&per_page=40`),
      api(
        `/repos/${name}/pulls?state=all&sort=updated&direction=desc&per_page=30`,
      ),
    ]);
  write(`${folder}/facts.json`, {
    readAt: new Date().toISOString(),
    commit,
    createdAt: meta?.created_at,
    pushedAt: meta?.pushed_at,
    archived: meta?.archived,
    stars: meta?.stargazers_count,
    forks: meta?.forks_count,
    openIssuesAndPulls: meta?.open_issues_count,
    license: meta?.license?.spdx_id ?? null,
    releases: releases?.map((r) => ({
      tag: r.tag_name,
      at: r.published_at,
      prerelease: r.prerelease,
      notes: cut(r.body, 600),
    })),
    commits: commits?.map((c) => ({
      at: c.commit.author?.date,
      by: c.author?.login ?? c.commit.author?.name,
      message: cut(c.commit.message, 160),
    })),
    contributors: contributors?.map((c) => ({
      login: c.login,
      commits: c.contributions,
    })),
    issues: issues
      ?.filter((i) => !i.pull_request)
      .map((i) => ({
        ...thread(i),
        comments: i.comments,
        body: cut(i.body, 500),
      })),
    pulls: pulls?.map((p) => ({ ...thread(p), mergedAt: p.merged_at })),
  });
  return {
    name,
    folder,
    commit,
    description: repo.description,
    language: repo.primaryLanguage,
    topics: repo.topics,
    savedAt,
    status: status.value,
    note: ownNote(note.value),
  };
}

/** The user's own words only: an earlier verdict line would steer the new one. */
function ownNote(note) {
  return note
    .split('\n')
    .filter((l) => !/^\s*verdict:/i.test(l))
    .join('\n')
    .trim();
}

function thread(t) {
  return {
    number: t.number,
    title: t.title,
    state: t.state,
    by: t.user?.login,
    createdAt: t.created_at,
    closedAt: t.closed_at,
  };
}

/** Rename files that Claude Code would load as instructions, so that they are only data to read. */
function defuse(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const isDir = lstatSync(path).isDirectory();
    if (isDir) defuse(path);
    if (/^(claude(\.local)?\.md|agents\.md|\.mcp\.json|\.claude)$/i.test(entry))
      renameSync(path, join(dir, `_untrusted_${entry}`));
  }
}

/** Null when GitHub refuses the request, for example when issues are turned off: the report says "not checked". */
async function api(path) {
  const token = process.env.GITHUB_TOKEN;
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'assess-workflow',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    console.warn(`GitHub ${res.status} for ${path}`);
    return null;
  }
  return res.json();
}

function cut(text, max) {
  const t = (text ?? '').trim();
  return t.length > max ? `${t.slice(0, max)}...` : t;
}

function write(path, value) {
  writeFileSync(join(workspace, path), JSON.stringify(value, null, 2));
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
