---
name: run-repo-digest-android
description: Build, test (JVM, screenshots, E2E on the emulator) and install the repo-digest Android app, including on the user's phone. Use before any Gradle, emulator, E2E or phone step under apps/android.
---

# Running the repo-digest Android app

All commands run from `apps/android`.

- Every `./gradlew` call needs `export JAVA_HOME="/c/Program Files/Eclipse Adoptium/jdk-21.0.13.10002-hotspot"` first.
- JVM checks (no emulator): `./gradlew :domain:test :app:testDebugUnitTest :app:verifyRoborazziDebug`.
  After an intended UI change, `./gradlew :app:recordRoborazziDebug`, then look at every changed PNG in `app/src/test/screenshots/` before keeping it.
- `-PdataRepoClone=../../../repo-digest-data` also round-trips every file of a local clone of the real data repo byte for byte (`DataRepoRoundTripTest`).
  `-PdataRepo=<owner/name>` is a different property: it sets the data repo that the built app syncs with.
- The domain logic is shared with the TS pipeline through `libs/domain/fixtures/*.json`: after changing TS domain code, re-record with `UPDATE_FIXTURES=1 npx vitest run --config libs/domain/vitest.config.ts` (from the repo root), then run `:domain:test`.

## Emulator

- Use the dedicated AVD `repodigest_api36`, not the goals app's: its notifications cover the screen.
- Start it in the background with the memory cap, or Claude Code reaps it under memory pressure mid-run:
  `"$LOCALAPPDATA/Android/Sdk/emulator/emulator.exe" -avd repodigest_api36 -port 5556 -no-window -no-audio -no-snapshot-save -gpu swiftshader_indirect -memory 2048`
  Keep the port: 5554 is the default, and the goals app's emulator can hold it. The E2E suite stops if the emulator is not this AVD, but `installDebug` does not check.
- Always `export ANDROID_SERIAL=emulator-5556` before `installDebug` or E2E.
  Without it, if the emulator has died and the phone is connected, `installDebug` silently installs the debug build on the phone.
  The E2E suite and `fresh_start` refuse to run unless it names an emulator, because they erase the app's data; never weaken that guard (`require_emulator` in `e2e/device.py`).
- E2E: `./gradlew :app:installDebug`, then `PYTHONIOENCODING=utf-8 uv run --no-project --with pytest --with uiautomator2 python -m pytest e2e -q -p no:cacheprovider` (about 2.5 min, so run it in the background).
  It turns the emulator's animations off for the run and restores them after.
- `--animated` runs only the tests marked `animated` (`e2e/test_animations.py`), with animations on.
  Ask the user before running it, even after a change to animations: it is opt-in on purpose.
- Running E2E on two emulators with pytest-xdist was tried and turned down: it was only 39% faster (155 s to 94 s), since the emulators compete for CPU, at about 4.4 GB of RAM each.
  Don't propose it again unless the suite grows a lot.
- Logs: `adb logcat -d -s RepoDigest:W` shows sync and search failures with stack traces.

## E2E harness

- When a test covers a size, a time or a rule, also run it once with a wrong value and make sure that it fails.
  A check that passes for every value proves nothing.
- To find the cause of a failure, run only the failing test (`-k <name>`) and look at its screenshot, not the whole suite again.
- `e2e/fake_github.py` is a fake GitHub on port 8787, which the emulator reaches as `10.0.2.2` (not `adb reverse`: that tunnel vanishes whenever adb reconnects); the debug build's `DebugReceiver` points the app at it and sets the clock (`api`, `now`, `token`, `sync`, `clip` extras).
- `set_up` (in `e2e/flows.py`) skips the setup screens: `fresh_start(token=...)` stores the token and syncs before the app opens.
  Only the setup tests drive those screens.
- `seed(gh, {path: json})` resets the data repo; pass real paths like `meta/repo-status.json`.
- Uppercased headings (Cinzel eyebrows) appear uppercased in the dump: match them with `(?i)`.
- `enabled` comes from the clickable ancestor (a Compose button), and `device.nodes()` inherits it.
- After `scroll_to`, call `scroll_to_top()` before tapping something near the top, or a same-named control further down may match first.
- Receptionist lines are picked per day by a seeded RNG: assert any variant, not one exact line.

## The user's phone

- After an app change passes its checks, install it on the phone and wait for the user's OK before you offer to commit or push.
- Install with `sh install-phone.sh` in the background: it stops while the data repo has unpushed work, builds the **release** app, waits for the phone and installs it.
  Never install the debug APK on the phone.
- If the phone is not paired, run `uv run --no-project --with "qrcode[pil]" python ../../../goals-app/scripts/pair-phone.py` in the background.
  The user scans its QR code from Wireless debugging > "Pair device with QR code".
- The release keystore lives in the gitignored `apps/android/keystore/`. Never regenerate it: a new key can't update the installed app.
  Its backup is `~/projects/repo-digest-keystore.zip` (same layout as `goals-app-keystore.zip`); restore by unzipping into `apps/android/`.

## Live2D

- Native Live2D compiles only when the licensed SDK is in `apps/android/live2d-sdk/` (see `apps/android/live2d-sdk.md`); otherwise the `nolive2d` stub builds and the crest stands in.
- Test both: CI builds without the SDK.
- `e2e/test_mao_is_downloaded_and_drawn` seeds Mao from the local model copy into the fake data repo and checks she is really drawn by counting colours in the portrait (Mao is hundreds, the crest about 80); it skips when the SDK or model is missing.
- The vendored Framework is excluded from lint in `app/lint.xml`: never edit it.
