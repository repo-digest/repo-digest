# Contract: Workflows

## Data repo (`repo-digest-data`, private)

`digest.yml` and `match.yml` download `pipeline.mjs` from the public app repo's release `PIPELINE_REF`, a repo variable such as `pipeline-v1`. A second repo variable, `APP_REPO` (e.g. `<org>/repo-digest`), names the app repo (R1):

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

### `assess.yml`

Runs no pipeline code. Copy it with the `assess/` folder from `data-repo-template/`.

| Item        | Value                                                                                                                                                                                                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Triggers    | `workflow_dispatch`                                                                                                                                                                                                                                                                                                       |
| Inputs      | `repos` (1 to 10 `owner/name` from the saved list, separated by spaces), `rules` (`work` or `personal`)                                                                                                                                                                                                                   |
| Secret      | `CLAUDE_CODE_OAUTH_TOKEN`, made with `claude setup-token`                                                                                                                                                                                                                                                                 |
| Permissions | job `assess`: `contents: read`; job `save`: `contents: write`                                                                                                                                                                                                                                                             |
| Concurrency | group `assess`, `cancel-in-progress: false`                                                                                                                                                                                                                                                                               |
| Writes      | `assessments/runs.json`, `assessments/lessons.json` and `assessments/<run id>.md`                                                                                                                                                                                                                                         |
| Fails when  | a repo is not in the saved list or cannot be cloned; the result does not have exactly one valid verdict for each asked repo; a reason is empty, longer than 500 characters, or holds a line break or a pipe; the report is empty; the verification prompt is missing for a Trial or Watch verdict, or present without one |

The `assess` job reads untrusted repos. Claude has only tools that read files and search the web there, and the job cannot write to the data repo.
The `save` job checks the result before it commits.
Claude also gets the id and text of each known lesson, and names the id when a new lesson repeats one (FR-021l).
`assess/lessons.mjs` then adds a source to that lesson. Every other lesson gets a new id, and an id is never used again.
A bad lesson is left out with a warning, because it is not worth losing the verdicts for.
A report without a `### owner/name` heading for each repo only gives a warning, because the link then opens the top of the report.

The owner of a data repo keeps two parts of `assess/` to themselves: `skill/` (how to judge, with the work rules in `references/org-constraints.md`) and `user.md`.
`scripts/check-data-repo.mjs`, which `npm run verify` runs, warns when the other files differ from the template or when `skill/` differs from the synced plugin.

Each user has their own data repo with their own secret, so nobody uses another person's subscription.
Anyone who can push to a data repo can use its secret, so do not add collaborators to it.

## App repo (`<org>/repo-digest`, public)

| Workflow               | Trigger                                             | Does                                                             |
| ---------------------- | --------------------------------------------------- | ---------------------------------------------------------------- |
| `ci.yml`               | push, PR                                            | `nx affected -t lint typecheck test e2e`, and the Android checks |
| `pages.yml`            | push to `main` that changes the web app, or by hand | build `apps/web` → deploy to GitHub Pages                        |
| `release-pipeline.yml` | tag `pipeline-v*`                                   | `nx run pipeline:bundle` → attach `pipeline.mjs` to the release  |

## Calls from the apps

**Find matches**:

```http
POST /repos/{owner}/repo-digest-data/actions/workflows/match.yml/dispatches
{ "ref": "main", "inputs": { "briefId": "…", "requestedAt": "…" } }
```

The PWA polls `briefs/results/<briefId>.json` until `requestedAt` matches the value it sent.

**Digest fallback** (R2). Each app dispatches `digest.yml` only when all of these hold:

- today's digest is missing,
- it's after 07:30 Singapore time,
- `GET …/actions/workflows/digest.yml/runs?status=queued` and `?status=in_progress` both return no runs, and
- this device hasn't already dispatched today.

## Assessment calls from both apps

**Assess** (FR-021f). The app syncs first, because the workflow reads the saved list:

```http
POST /repos/{owner}/repo-digest-data/actions/workflows/assess.yml/dispatches
{ "ref": "main", "inputs": { "repos": "a/b c/d", "rules": "work" }, "return_run_details": true }
```

The answer holds `workflow_run_id`.
Every 10 seconds, and on each sync, the app reads `GET /repos/{owner}/repo-digest-data/actions/runs/{id}` and then `assessments/runs.json`.
Both apps also do this in the background, but a browser slows it down or stops it.
While the run has no `conclusion`, the app reads `.../actions/runs/{id}/jobs` too, for the progress bar (FR-021i).
The bar depends on the job name `assess` and the step name `Assess` in `assess.yml`: change them there and in `assessmentStage` together.
The run is done when `runs.json` holds its id. It failed when it has a `conclusion`, or no longer exists (404), and `runs.json` does not hold its id.
