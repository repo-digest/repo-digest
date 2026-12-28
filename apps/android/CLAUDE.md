# Android app

- Anything that must finish after a screen goes away (sync, writes) runs in `app.scope`, never a composable's `rememberCoroutineScope`: leaving the screen cancels that scope and drops the work silently.
- A step in `Syncer.run()` that the rest of the sync does not need must catch its own `GitHubError` and `AccessError`.
  Otherwise its failure skips every later step on each sync, and an `AccessError` sends the user back to setup.

## Testing

- CI runs the screenshot tests on Linux against goldens recorded on Windows; every font is bundled, so only anti-aliasing differs.
  In E2E, assert structure (on screen, in order, not overlapped) rather than exact or font-dependent pixel positions.
