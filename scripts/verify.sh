#!/usr/bin/env sh
# Every check that needs no device, as CI runs them: the pre-push hook runs it. Prints one PASS/FAIL
# line per step and, on a failure, the tail of that step's output.
# Usage: sh scripts/verify.sh [--ts | --android]   (default: both, side by side)

cd "$(dirname "$0")/.." || exit 1
LOGS="${TMPDIR:-/tmp}/repo-digest-verify"
mkdir -p "$LOGS"

step() {
  name="$1"
  dir="$2"
  shift 2
  log="$LOGS/$(echo "$name" | tr ' ' '-').log"
  if (cd "$dir" && "$@") >"$log" 2>&1; then
    echo "$name: PASS"
  else
    echo "$name: FAIL ($*)"
    tail -n 60 "$log"
    exit 1
  fi
}

# A JAVA_HOME that is already set (CI) wins over this computer's JDK.
[ -n "$JAVA_HOME" ] || export JAVA_HOME="/c/Program Files/Eclipse Adoptium/jdk-21.0.13.10002-hotspot"

mode="${1:-all}"

if [ "$mode" = "all" ]; then
  sh scripts/verify.sh --ts >"$LOGS/ts-half.log" 2>&1 &
  ts_half=$!
  sh scripts/verify.sh --android
  android_result=$?
  wait "$ts_half"
  ts_result=$?
  cat "$LOGS/ts-half.log"
  [ "$ts_result" -eq 0 ] && [ "$android_result" -eq 0 ]
  exit
fi

if [ "$mode" != "--android" ]; then
  step "licensed files" . npm run check:licensed
  step format . npm run format:check
  step "lint, types, tests" . npx nx run-many -t lint typecheck test
  step "web app in a browser" . npx nx run web:e2e # needs `npx playwright install chromium` once
  node scripts/check-data-repo.mjs # only warns
fi

if [ "$mode" != "--ts" ]; then
  # Without the variables that only this computer has, as in CI.
  step "phone guard" apps/android env -u LOCALAPPDATA -u ADB python e2e/check_guard.py
  step gradle apps/android sh ./gradlew --console=plain --continue :domain:test :app:testDebugUnitTest :app:verifyRoborazziDebug :app:lintDebug
fi
