# repo-digest

## Deploying

- Pushing `main` deploys only the PWA (`pages.yml`).
  A change under `apps/pipeline/` or `libs/domain/` that the pipeline uses goes live only after you tag the next `pipeline-v*` (`release-pipeline.yml` attaches `pipeline.mjs`) and point the data repo at it: `gh variable set PIPELINE_REF -R repo-digest/repo-digest-data --body pipeline-vN`.

## Testing

- CI runs e2e on Linux, where the default sans font is about 15-20% wider than Segoe UI on Windows.
  A row that just fits locally can wrap in CI and on some phones.
  Leave room for wider fonts in the layout, and in tests assert structure (one line, edge to edge, no overflow) rather than exact or font-dependent pixel margins.

## Licensed assets

- The receptionist's Live2D files (Cubism Core and the Niziiro Mao sample) are licensed and this repo is public: never commit them.
  They live in the private data repo under `live2d/`, which the app downloads per device, and locally in the gitignored `apps/web/public/live2d/`.
  Update both copies together.
  Stay on Cubism Core 5.x: SDK 5-r.5 ships Core 6, which `@naari3/pixi-live2d-display` can't run.
- e2e must pass both with and without `apps/web/public/live2d/` (CI has no copy); Live2D-only tests skip themselves when it's missing.
