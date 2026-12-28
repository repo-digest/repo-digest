# repo-digest

A personal Android and web app that shows up to 10 GitHub repos a day as swipe cards (9 matching your tags plus 1 wildcard).
A daily GitHub Actions job in a private data repo builds the digest. There is no server or database, and it costs $0.
Optionally, Claude assesses saved repos in the same data repo, on your own Claude subscription (see the spec's `quickstart.md`).

- Android app: `apps/android` (Kotlin, Jetpack Compose); setup of the licensed Live2D receptionist in `apps/android/live2d-sdk.md`
- Web app: `apps/web` (React, installable), published to GitHub Pages
- Daily pipeline: `apps/pipeline`; shared domain logic: `libs/domain`
- Spec, plan and tasks: `specs/001-repo-discovery-digest/`
- Data repo workflow to copy: `data-repo-template/`

```bash
npm ci
npx nx run-many -t lint typecheck test                        # pipeline, domain and web app
VITE_DATA_REPO=<org>/repo-digest-data npx nx run web:serve    # web app, local dev
npx nx run web:e2e                                            # web app in a browser
npx nx run pipeline:bundle                                    # dist/apps/pipeline/pipeline.mjs
GITHUB_TOKEN=... node dist/apps/pipeline/pipeline.mjs digest --data ../repo-digest-data --dry-run

cd apps/android
./gradlew :domain:test :app:testDebugUnitTest :app:verifyRoborazziDebug :app:assembleDebug
```
