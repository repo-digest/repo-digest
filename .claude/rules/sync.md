---
paths:
  - 'apps/web/src/data/**'
  - 'apps/android/app/src/main/kotlin/app/repodigest/data/**'
---

# Sync rules

- A sync step that the rest of the sync does not need must catch its own `GitHubError` and `AccessError`, in both apps.
  Otherwise its failure skips every later step on each sync, and an `AccessError` sends the user back to setup.
