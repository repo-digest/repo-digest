# repo-digest

## Deploying

- Pushing `main` deploys only the PWA (`pages.yml`).
  A change under `apps/pipeline/` or `libs/domain/` that the pipeline uses goes live only after you tag the next `pipeline-v*` (`release-pipeline.yml` attaches `pipeline.mjs`) and point the data repo at it: `gh variable set PIPELINE_REF -R repo-digest/repo-digest-data --body pipeline-vN`.

## Testing

- CI runs e2e on Linux, where the default sans font is about 15-20% wider than Segoe UI on Windows.
  A row that just fits locally can wrap in CI and on some phones.
  Leave room for wider fonts in the layout, and in tests assert structure (one line, edge to edge, no overflow) rather than exact or font-dependent pixel margins.
