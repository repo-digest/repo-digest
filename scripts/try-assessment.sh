#!/usr/bin/env sh
# Run one real assessment on this computer, with the assess/ files of the data repo clone, as assess.yml does. Writes
# only to a temporary folder. Uses the Claude subscription (about 2 min).
# Usage: sh scripts/try-assessment.sh <owner/name of a saved repo>

set -eu
[ $# -eq 1 ] || { echo "usage: sh scripts/try-assessment.sh <owner/name of a saved repo>" >&2; exit 1; }
cd "${DATA_REPO_CLONE:-$(dirname "$0")/../../repo-digest-data}"
RUN=99999999999 # no real run has this id, so its lessons stand out
out="$(mktemp -d)"
echo "output: $out"

GITHUB_TOKEN="$(gh auth token)" RULES=personal node assess/prepare.mjs "$out/workspace" "$1"
bash assess/run.sh "$out/workspace" "$out/result.json"
mkdir "$out/assessments"
cp assessments/runs.json assessments/lessons.json "$out/assessments/"
node assess/check.mjs "$out/workspace/request.json" "$out/result.json" "$RUN" "$out/assessments"

# Each lesson that this run gave: L16 (4 sources) when it repeats a known one, or a new id with 1 source.
node -e '
  const [file, run] = process.argv.slice(1);
  for (const l of JSON.parse(require("fs").readFileSync(file, "utf8")).lessons)
    if (l.sources.some((s) => s.runId === run)) console.log(`${l.id} (${l.sources.length} sources): ${l.text}`);
' "$out/assessments/lessons.json" "$RUN"
