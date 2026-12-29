# Quickstart: Personal Repo Discovery Digest

How to set up both repos and prove each user story works end to end.
Implementation detail lives in `tasks.md`. Data shapes are in [contracts/](./contracts/).

## Prerequisites

- A GitHub Free account
- Node 24 LTS and npm
- A phone with Safari or Chrome, for the offline checks

## One-time setup

1. Create a free GitHub organisation used only for this app, e.g. `<you>-digest` (R14).
2. In it, create the public repo `repo-digest`. Enable Pages (source: GitHub Actions). Set the Actions variable `VITE_DATA_REPO=<org>/repo-digest-data`.
3. Tag `pipeline-v1` so `release-pipeline.yml` attaches `pipeline.mjs` to the release.
4. In the org, create the private repo `repo-digest-data`, initialised with a README so `main` exists. Set the repo variables `PIPELINE_REF=pipeline-v1` and `APP_REPO=<org>/repo-digest`.
5. Copy `data-repo-template/.github/workflows/digest.yml` from the app repo into `repo-digest-data/.github/workflows/`. `match.yml` follows in US4 ([contracts/workflows.md](./contracts/workflows.md)).
6. Create a fine-grained PAT:
   - Resource owner: the org
   - Repository access: only `repo-digest-data`
   - Permissions: Contents read/write, Actions read/write
   - Expiry: 1 year
7. Open `https://<org>.github.io/repo-digest/`. Paste the token on the Setup screen. Add tags, e.g. `react`, `nestjs`, `typescript`, `ai-agents`.

### Optional: assessments (FR-021f)

You need a paid Claude plan and Claude Code on your computer.

1. Copy `data-repo-template/.github/workflows/assess.yml` and `data-repo-template/assess/` into `repo-digest-data`.
2. Describe your computer in `assess/user.md`.
3. Write your work rules in `assess/skill/references/org-constraints.md`, or replace `assess/skill/` with your own assessment skill.
4. Run `claude setup-token` and copy the token it prints.
5. Run `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R <org>/repo-digest-data` and paste the token at its prompt.

If you share the app with another person, they do this whole setup for themselves: their own data repo, their own app build (`-PdataRepo=<their org>/repo-digest-data`) and their own Claude token.
Your token stays an encrypted secret in your data repo. It is not in the app or in the public repo.
Do not add people to your data repo, because anyone who can push to it can use your token.

## Local checks

```bash
npx nx run-many -t lint typecheck test
npx nx run pipeline:bundle
node dist/apps/pipeline/pipeline.mjs digest --data ../repo-digest-data --date 2026-12-14 --dry-run
```

**Expected**: The tests pass. The dry run prints up to 10 cards and any failed sources, and writes nothing.

## Validation scenarios

| #   | Story / FR           | Steps                                                                          | Expected                                                                                                                                     |
| --- | -------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | US1, FR-001, FR-009a | Run `digest.yml` manually                                                      | `digests/<today>.json` is committed with ≤10 cards, at most 1 wildcard                                                                       |
| V2  | US1, FR-010–013      | Open the app                                                                   | Each card shows a summary, source badges, gain (or the source signal when unknown), matched tags and a GitHub link. The wildcard is labelled |
| V3  | US1, FR-015          | Swipe, wait 10 s (synced), tap Undo                                            | The card returns. After the next sync the swipe is `"none"` and other devices show it unswiped                                               |
| V4  | FR-016–017           | Airplane mode → swipe 5 cards → back online                                    | All 5 swipes land in one commit                                                                                                              |
| V5  | FR-017b              | Online: swipe 1 card, watch the data repo                                      | A commit appears within 1 min                                                                                                                |
| V6  | US2, FR-019–022      | Save, add a note, set "tried", reload on laptop                                | The note and status show on the laptop                                                                                                       |
| V7  | FR-017a              | Offline: phone sets status, laptop edits the note → both sync                  | Both changes survive                                                                                                                         |
| V8  | FR-019a              | Remove a saved repo                                                            | It leaves the list. `swipes.json` shows a skip with `gainAtSkip`                                                                             |
| V9  | US3, FR-024–025      | Save 3 digest cards that match `react`                                         | Settings shows `react` at 1.6. Reset → 1.0                                                                                                   |
| V10 | FR-024               | Skip 20 cards that match one tag                                               | The weight stops at 0.1                                                                                                                      |
| V11 | FR-024a              | Set `react` to 0. A repo matches `react` + `typescript`                        | The repo can still appear, via `typescript`                                                                                                  |
| V12 | FR-023               | Remove a tag on the phone, sync the laptop                                     | The tag stays removed                                                                                                                        |
| V13 | US4, FR-026–029      | Create brief "auth for NestJS" → Find matches → save one                       | Up to 10 results. "Still searching" shows meanwhile. The saved match leaves weights unchanged. No matches appear in Today                    |
| V14 | FR-009               | Break a source URL in a branch and run                                         | Digest is built. `failedSources` lists it. The app shows the note                                                                            |
| V15 | FR-009a              | Break all 4 sources and run                                                    | An empty digest is written. The app says no cards today. No fallback dispatch follows                                                        |
| V16 | FR-016               | Fetch the digest, go offline for 2 days, open                                  | The cards show "Digest from <date>"                                                                                                          |
| V17 | FR-030a              | Revoke the token, make a change, open the app                                  | Setup screen. The change syncs after a new token is pasted                                                                                   |
| V18 | R2 fallback          | Delete today's digest after 07:30 SGT and open the app twice                   | Exactly one `digest.yml` dispatch                                                                                                            |
| V19 | US2, FR-021f         | Select 2 saved repos → Assess → pick the rules → wait → apply                  | "2 verdicts ready" appears within a few minutes. Each note starts with its verdict line                                                      |
| V20 | US2, FR-021l–o       | Lessons → pick 2 → copy the prompt → run it in Claude Code → paste the results | Both lessons show their result and reason in that project, also on the other device                                                          |

## Success criteria tracking

SC-001 and SC-002 are checked by hand after 30 days:

- **SC-001**: days with at least one commit to `state/` (`git log --format=%ad --date=short -- state/ | sort -u`).
- **SC-002**: entries in `state/saved.json` by `savedAt` week.
