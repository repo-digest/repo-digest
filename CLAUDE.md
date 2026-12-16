# repo-digest

## Deploying

- The app is the Android app in `apps/android` (Kotlin, `app.repodigest`); nothing is deployed on push.
  Build, test and install steps, including on the phone, are in the `run-repo-digest-android` skill: use it before any Gradle, emulator or phone step.
- A change under `apps/pipeline/` or `libs/domain/` that the pipeline uses goes live only after you tag the next `pipeline-v*` (`release-pipeline.yml` attaches `pipeline.mjs`) and point the data repo at it: `gh variable set PIPELINE_REF -R repo-digest/repo-digest-data --body pipeline-vN`.

## Shared logic

- The Android app's domain logic mirrors `libs/domain`, kept in step by the shared fixtures in `libs/domain/fixtures/`: change both sides together and re-record the fixtures from TS.
- The data repo's JSON must stay byte-identical to what the TS `stableStringify` writes; `DataRepoRoundTripTest` checks this against a local clone.
- In the Android app, anything that must finish after a screen goes away (sync, writes) runs in `app.scope`, never a composable's `rememberCoroutineScope`: leaving the screen cancels that scope and drops the work silently.

## Testing

- CI runs the screenshot tests on Linux against goldens recorded on Windows; every font is bundled, so only anti-aliasing differs.
  In E2E, assert structure (on screen, in order, not overlapped) rather than exact or font-dependent pixel positions.

## Licensed assets

- The receptionist's Live2D files (the Cubism SDK and the Niziiro Mao sample) are licensed and this repo is public: never commit them.
- Mao lives in the private data repo under `live2d/mao/`, which the app downloads per device, and locally in the gitignored `apps/android/live2d-assets/`.
  Update both copies together.
- The app compiles native Live2D only when the Cubism SDK for Java is in the gitignored `apps/android/live2d-sdk/` (see `apps/android/live2d-sdk.md`); without it a stub builds, which is what CI tests.
- E2E must pass both with and without the SDK and model (CI has neither); Live2D-only tests skip themselves when they're missing.
