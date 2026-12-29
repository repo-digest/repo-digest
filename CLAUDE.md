# repo-digest

## Working here

- Work directly on `main` and push there when asked; no feature branches.
- `npm run verify` runs every check that needs no device (TS and Android, side by side).
  `.githooks/pre-push` runs it before each push; never bypass it with `--no-verify`.

## Deploying

- There are two apps over the same data repo: the Android app in `apps/android` (Kotlin, `app.repodigest`) and the web app in `apps/web` (React).
- Pushing `main` publishes the web app (`pages.yml`) when `apps/web`, `libs/domain/src` or the lockfile changed. The Tags screen shows the commit that a device runs.
- The Android app is not deployed on push.
  Build, test and install steps, including on the phone, are in the `run-repo-digest-android` skill: use it before any Gradle, emulator or phone step.
- A push updates only the web app, and the phone keeps its old app until you install a new one.
  When a synced file changes shape, give it a new file name, because a failed read stops the old app's whole sync.
  Install on the phone before you push.
- A change under `apps/pipeline/` or `libs/domain/` that the pipeline uses goes live only after you tag the next `pipeline-v*` (`release-pipeline.yml` attaches `pipeline.mjs`) and point the data repo at it: `gh variable set PIPELINE_REF -R repo-digest/repo-digest-data --body pipeline-vN`.
  Before switching `PIPELINE_REF`, run the new bundle for real without writing anything: `npx nx run pipeline:bundle`, then `GITHUB_TOKEN=$(gh auth token) node dist/apps/pipeline/pipeline.mjs digest --data ../repo-digest-data --dry-run` (about 2 min, mostly waiting out GitHub's search rate limit).
  Check `gh run list -R repo-digest/repo-digest-data` too: a failed daily run there has no other alarm.

- The data repo's `assess.yml` and `assess/` are copies of `data-repo-template/`: change both together. `assess/skill/` and `assess/user.md` differ on purpose.
  Before you push a change to `assess/`, copy it to the data repo clone and run `sh scripts/try-assessment.sh <owner/name of a saved repo>`.
  It writes only to a temporary folder, and uses the Claude subscription (about 2 min).
  The user's own skill holds their work rules and this repo is public: never copy it into the template.

## Shared logic

- The Android app's domain logic mirrors `libs/domain`, kept in step by the shared fixtures in `libs/domain/fixtures/`: change both sides together and re-record the fixtures from TS.
- The web app uses `libs/domain` directly. Add a user-facing feature to both apps, or note in `tasks.md` which one lacks it.
- Store anything that the user adds by hand, and keep it until the user removes it.
  Its test adds two and switches between them, because one item hides a replacement.
- The data repo's JSON must stay byte-identical to what the TS `stableStringify` writes; `DataRepoRoundTripTest` checks this against a local clone.

## Web app

- The service worker must keep `skipWaiting`, `clientsClaim` and `sw-claim.js`: without them a new version waits until every tab closes, and a hard refresh loses Mao. `e2e/updates.spec.ts` covers both.
- CI runs the browser tests on Linux with other fonts: assert structure (one line, no overflow), not font-dependent pixels.
- To retire the web app, first publish a last version whose `sw.js` unregisters itself and whose page says where the app went, and only then delete the code.
  Deleting `pages.yml` alone leaves the last build online, and taking the site down alone leaves the copies that browsers saved.

## Licensed assets

- The receptionist's Live2D files (the Cubism SDK and the Niziiro Mao sample) are licensed and this repo is public: never commit them.
- Mao lives in the private data repo under `live2d/mao/`, which the app downloads per device, and locally in the gitignored `apps/android/live2d-assets/` and `apps/web/public/live2d/`.
  Update all copies together.
- The web app also needs `live2d/live2dcubismcore.min.js`. Stay on Cubism Core 5.x, because `@naari3/pixi-live2d-display` cannot run Core 6.
- The app compiles native Live2D only when the Cubism SDK for Java is in the gitignored `apps/android/live2d-sdk/` (see `apps/android/live2d-sdk.md`); without it a stub builds, which is what CI tests.
- E2E must pass both with and without the SDK and model (CI has neither); Live2D-only tests skip themselves when they're missing.
- `.githooks/pre-commit` (enabled by `npm install` through the `prepare` script) and CI run `npm run check:licensed`, which fails if the index holds a Live2D file or a signing key.
  It also catches `git add -f`; never bypass it with `--no-verify`.

## Agents

- After a change touching `libs/domain`, `apps/android/domain`, `apps/pipeline`, `data-repo-template`, `specs/*/contracts` or either app's sync code (`apps/web/src/data`, the Android app's `data` package), and before tagging a `pipeline-v*`, dispatch `domain-parity-reviewer` once with the `git diff --stat` file list.
  Fix its must-fix findings together, add the follow-ups to the feature's `tasks.md` under "Review follow-ups", then re-review only the files the fixes touched.
- Use `Explore` for any search likely to read more than 3 files.
