# Contract: Workflows

## Data repo (`repo-digest-data`, private)

Both workflows download `pipeline.mjs` from the public app repo's release `PIPELINE_REF`, a repo variable such as `pipeline-v1`. A second repo variable, `APP_REPO` (e.g. `<org>/repo-digest`), names the app repo (R1):

```bash
curl -fsSL -o pipeline.mjs \
  "https://github.com/${APP_REPO}/releases/download/${PIPELINE_REF}/pipeline.mjs"
```

Both push with retry:

```bash
for i in 1 2 3; do git pull --rebase && git push && break; sleep 5; done
```

### `digest.yml`

| Item        | Value                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| Triggers    | `schedule: cron "37 20 * * *"` (04:37 SGT), `workflow_dispatch`                                              |
| Inputs      | `date` (optional, `YYYY-MM-DD`, default today in Singapore)                                                  |
| Permissions | `contents: write`                                                                                            |
| Concurrency | group `digest`, `cancel-in-progress: false`                                                                  |
| Command     | `node pipeline.mjs digest --data . --date <date>`                                                            |
| Writes      | `digests/<date>.json` (always, even if empty), `snapshots/stars.json`, `meta/repo-status.json`               |
| Idempotent  | Yes. A re-run for the same date overwrites that digest, unless the re-run fails or lacks answers from GitHub |

### `match.yml`

| Item        | Value                                                                             |
| ----------- | --------------------------------------------------------------------------------- |
| Triggers    | `workflow_dispatch`                                                               |
| Inputs      | `briefId` (required), `requestedAt` (required, ISO)                               |
| Permissions | `contents: write`                                                                 |
| Concurrency | group `match-<briefId>`, `cancel-in-progress: true`                               |
| Command     | `node pipeline.mjs match --data . --brief <briefId> --requested-at <requestedAt>` |
| Writes      | `briefs/results/<briefId>.json`                                                   |

## App repo (`<org>/repo-digest`, public)

| Workflow               | Trigger           | Does                                                            |
| ---------------------- | ----------------- | --------------------------------------------------------------- |
| `ci.yml`               | push, PR          | `nx affected -t lint typecheck test`                            |
| `pages.yml`            | push to `main`    | build `apps/web` → deploy to GitHub Pages                       |
| `release-pipeline.yml` | tag `pipeline-v*` | `nx run pipeline:bundle` → attach `pipeline.mjs` to the release |

## Calls from the PWA

**Find matches**:

```http
POST /repos/{owner}/repo-digest-data/actions/workflows/match.yml/dispatches
{ "ref": "main", "inputs": { "briefId": "…", "requestedAt": "…" } }
```

The PWA polls `briefs/results/<briefId>.json` until `requestedAt` matches the value it sent.

**Digest fallback** (R2). The PWA dispatches `digest.yml` only when all of these hold:

- today's digest is missing,
- it's after 07:30 Singapore time,
- `GET …/actions/workflows/digest.yml/runs?status=queued` and `?status=in_progress` both return no runs, and
- this device hasn't already dispatched today.
