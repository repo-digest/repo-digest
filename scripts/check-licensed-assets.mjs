// Fails when git's index holds a licensed Live2D file or a signing key. This repo is public, so
// such a file must never be committed (CLAUDE.md, apps/android/live2d-sdk.md). Runs as the
// pre-commit hook (.githooks/pre-commit) on what is about to be committed, and in CI as a backstop.
import { execFileSync } from 'node:child_process';

const RULES = [
  [/(^|\/)live2d-(sdk|assets)\//i, 'licensed Live2D SDK or model folder'],
  [/\.moc3$/i, 'Cubism model'],
  [
    /\.(model3|physics3|pose3|cdi3|exp3|motion3|userdata3)\.json$/i,
    'Cubism model data',
  ],
  [/(^|\/)live2dcubismcore[^/]*$/i, 'Cubism Core'],
  [/(^|\/)mao_pro[^/]*(\/|$)/i, 'Niziiro Mao model'],
  [/\.(jks|keystore)$/i, 'signing key'],
];

const git = (args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const found = new Map();
for (const path of git(['ls-files', '-z']).split('\0').filter(Boolean)) {
  const rule = RULES.find(([pattern]) => pattern.test(path));
  if (rule) found.set(path, rule[1]);
}

// A renamed model is still a model: Cubism .moc3 files start with "MOC3". git grep exits 1 on no match.
try {
  for (const path of git(['grep', '--cached', '-l', '-a', '-e', '^MOC3'])
    .split('\n')
    .filter(Boolean))
    if (!found.has(path)) found.set(path, 'Cubism model (MOC3 header)');
} catch (error) {
  if (error.status !== 1) throw error;
}

if (found.size > 0) {
  console.error(
    'Licensed or secret files are staged or tracked; this repo is public:',
  );
  for (const [path, why] of found) console.error(`  ${path}  (${why})`);
  console.error(
    'Unstage them with `git rm --cached <path>`; see apps/android/live2d-sdk.md.',
  );
  process.exit(1);
}
