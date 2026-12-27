---
paths:
  - 'apps/pipeline/**'
---

# Pipeline rules

- No answer from GitHub never means that a repo is gone: leave its key out of the result, and keep its earlier status and star counts.
- A refused token, a spent limit or a wrong query fails the run, because a failed run is the only alarm.
- Test a new GitHub call against each kind of failure: a 5xx status, a 200 with `errors`, a body that is cut off, and a rerun over the day's digest.
