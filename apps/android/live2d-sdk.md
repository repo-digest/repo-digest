# Live2D SDK for the Android app

The receptionist, Mao, is rendered natively with the Cubism SDK for Java.
The SDK's Core and the Niziiro Mao model are licensed by Live2D Inc. and this repo is public, so neither is committed.

## What goes where

- `apps/android/live2d-sdk/` (gitignored) holds the SDK the app compiles against:
  - `Core/android/Live2DCubismCore.aar` from the Cubism SDK for Java 5-r.5 zip, downloaded from Live2D's site after accepting its license.
  - `Framework/` with the Cubism Java Framework at tag `5-r.5` (public on GitHub: `Live2D/CubismJavaFramework`).
- The model is not bundled: each device downloads it from the private data repo's `live2d/mao/` into its own storage.
  Locally the same files live in the gitignored `apps/android/live2d-assets/mao/`, which the E2E tests seed into the fake data repo; update both copies together.

## Build switch

`app/build.gradle.kts` checks for both the Core `.aar` and the Framework sources.

- With both present it compiles `src/live2d/kotlin` (`MaoModel`, `Live2D.Portrait`) plus the Framework sources and shaders, and sets `BuildConfig.LIVE2D = true`.
- Otherwise it compiles `src/nolive2d/kotlin`, a stub, and the dock shows the guild crest instead.
  CI always takes the second path, so every test must pass without the SDK.

## Setting it up on a new machine

1. Accept the Live2D Proprietary Software License, then download the SDK: `curl -L -o sdk.zip https://cubism.live2d.com/sdk-java/bin/CubismSdkForJava-5-r.5.zip` into an empty folder and unzip it.
2. Copy its `Core/` to `apps/android/live2d-sdk/Core/` and its `Framework/` to `apps/android/live2d-sdk/Framework/` (the zip's Framework is identical to tag `5-r.5` of `Live2D/CubismJavaFramework`).
3. `./gradlew :app:assembleDebug` now compiles the renderer, and `test_mao_is_downloaded_and_drawn` runs instead of skipping.

The zip ships Cubism Core 6 (the log says `Core Version 6.0.1`), which the Java Framework 5-r.5 is built for.
The Core 5.x pin in CLAUDE.md is about the web plugin only.
