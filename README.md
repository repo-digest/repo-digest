# repo-digest

A personal PWA that shows up to 10 GitHub repos a day as swipe cards (9 matching your tags plus 1 wildcard).
A daily GitHub Actions job in a private data repo builds the digest. There is no server, database or LLM, and it costs $0.

- Spec, plan and tasks: `specs/001-repo-discovery-digest/`
- Setup and validation: `specs/001-repo-discovery-digest/quickstart.md`
- Data repo workflow to copy: `data-repo-template/`

```bash
npm ci
npx nx run-many -t lint typecheck test
VITE_DATA_REPO=<org>/repo-digest-data npx nx run web:serve   # local dev
npx nx run pipeline:bundle                                    # dist/apps/pipeline/pipeline.mjs
GITHUB_TOKEN=... node dist/apps/pipeline/pipeline.mjs digest --data ../repo-digest-data --dry-run
```
