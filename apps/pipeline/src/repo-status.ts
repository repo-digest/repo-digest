// T041: meta/repo-status.json from the daily nodes(ids) refresh. Saved repos only (contract).
import type {
  Repository,
  RepoStatusFile,
  SavedFile,
} from '@repo-digest/domain';

/**
 * Archived comes from the refreshed repo. A saved repo whose node no longer resolves (deleted,
 * made private, or access lost) is unavailable; it keeps the archived flag it last had.
 * One that GitHub gave no answer for keeps the status it last had.
 */
export function buildRepoStatus(
  saved: SavedFile,
  refreshed: ReadonlyMap<string, Repository | null>,
  previous: RepoStatusFile,
): RepoStatusFile {
  const repos: RepoStatusFile['repos'] = {};
  for (const [id, entry] of Object.entries(saved.saved)) {
    if (entry.removed.value) continue;
    if (!refreshed.has(entry.repo.nodeId)) {
      const last = previous.repos[id];
      if (last) repos[id] = last;
      continue;
    }
    const repo = refreshed.get(entry.repo.nodeId);
    repos[id] = repo
      ? { isArchived: repo.isArchived, unavailable: false }
      : {
          isArchived: previous.repos[id]?.isArchived ?? entry.repo.isArchived,
          unavailable: true,
        };
  }
  return { version: 1, repos };
}
