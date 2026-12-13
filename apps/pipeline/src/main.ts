// T014: CLI entry. `digest` (US1) and `match` (US4, not in the MVP).
import { sgDate } from '@repo-digest/domain';
import { runDigest } from './digest.js';
import { GitHubClient } from './github.js';

interface Args {
  command: string | undefined;
  flags: Map<string, string | true>;
}

function parseArgs(argv: readonly string[]): Args {
  const flags = new Map<string, string | true>();
  let command: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) continue;
    if (arg.startsWith('--')) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags.set(arg.slice(2), next);
        i++;
      } else flags.set(arg.slice(2), true);
    } else command ??= arg;
  }
  return { command, flags };
}

function stringFlag(flags: Args['flags'], name: string): string | undefined {
  const value = flags.get(name);
  return typeof value === 'string' ? value : undefined;
}

const USAGE = `Usage:
  pipeline digest --data <dir> [--date YYYY-MM-DD] [--dry-run]
  pipeline match  --data <dir> --brief <id> --requested-at <iso>   (US4, not in the MVP)
Requires GITHUB_TOKEN.`;

async function main(): Promise<number> {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const dataDir = stringFlag(flags, 'data');
  const token = process.env['GITHUB_TOKEN'];
  if (!command || !dataDir) {
    console.error(USAGE);
    return 2;
  }
  if (!token) {
    console.error('GITHUB_TOKEN is not set.');
    return 2;
  }
  const github = new GitHubClient(token);

  if (command === 'digest') {
    const date = stringFlag(flags, 'date') ?? sgDate();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      console.error(`Invalid --date: ${date}`);
      return 2;
    }
    const dryRun = flags.get('dry-run') === true;
    const { digest, fatal } = await runDigest({
      dataDir,
      date,
      dryRun,
      github,
      fetch,
      now: new Date(),
      log: (m) => console.log(m),
    });
    console.log(
      `\nDigest ${digest.date}: ${digest.cards.length} cards + ${digest.extraCards?.length ?? 0} extra${dryRun ? ' (dry run, nothing written)' : ''}`,
    );
    for (const card of digest.cards) {
      const tags = card.isWildcard ? 'WILDCARD' : card.matchedTags.join(', ');
      console.log(
        `  ${card.repo.nameWithOwner}  [${tags}]  gain=${card.gain?.value ?? '?'}  ${card.summary}`,
      );
    }
    if (digest.failedSources.length)
      console.log(`Failed sources: ${digest.failedSources.join(', ')}`);
    return fatal ? 1 : 0;
  }
  if (command === 'match') {
    console.error('match is part of US4 and is not implemented in the MVP.');
    return 2;
  }
  console.error(`Unknown command: ${command}\n${USAGE}`);
  return 2;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
