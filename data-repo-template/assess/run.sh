#!/usr/bin/env bash
# Run the assessment inside a prepared workspace. No shell, no page fetching, files confined to the workspace.
# Usage: assess/run.sh <workspace> <result.json>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
result="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
cd "$1"
claude -p --restricted --strict-mcp-config --no-session-persistence --permission-mode dontAsk \
  --tools "Read,Grep,Glob,WebSearch" --allowedTools "Read,Grep,Glob,WebSearch" \
  --model opus --output-format json --json-schema "$(cat "$here/schema.json")" \
  < "$here/prompt.md" > "$result"
