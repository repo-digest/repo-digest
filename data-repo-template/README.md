# repo-digest-data

Private data for repo-digest. Files are written by the Android app and the daily pipeline (see the app repo's
`specs/001-repo-discovery-digest/contracts/data-repo-files.md`). Do not edit by hand while the app is syncing.

`assess.yml` runs Claude with this repo's secret `CLAUDE_CODE_OAUTH_TOKEN`, which belongs to the owner's Claude subscription.
Anyone who can push to this repo can use it, so do not add collaborators.
Each person who uses the app needs their own copy of this repo with their own token.
