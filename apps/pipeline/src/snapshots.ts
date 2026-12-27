// T031 / FR-008 / R19
import {
  addDays,
  SNAPSHOT_WINDOW_DAYS,
  type DigestDate,
  type Repository,
  type StarsFile,
} from '@repo-digest/domain';

/**
 * Record today's star count for every repo given (an earlier run's count of today stays for the others), keep only dates inside the 8-calendar-day window,
 * and drop repos with no history left unless they are saved or skipped (their nodeId is needed for refresh).
 */
export function updateSnapshots(
  stars: StarsFile,
  today: DigestDate,
  repos: readonly Repository[],
  keepIds: ReadonlySet<number>,
): StarsFile {
  const oldest = addDays(today, -(SNAPSHOT_WINDOW_DAYS - 1));
  const next: StarsFile = { version: 1, repos: {} };
  for (const [id, entry] of Object.entries(stars.repos)) {
    next.repos[id] = {
      nodeId: entry.nodeId,
      history: entry.history.filter((p) => p.date >= oldest && p.date <= today),
    };
  }
  for (const repo of repos) {
    const key = String(repo.id);
    const entry = next.repos[key] ?? { nodeId: repo.nodeId, history: [] };
    entry.nodeId = repo.nodeId;
    entry.history = [
      ...entry.history.filter((p) => p.date !== today),
      { date: today, stars: repo.stars },
    ].sort((a, b) => a.date.localeCompare(b.date));
    next.repos[key] = entry;
  }
  const kept = Object.entries(next.repos).filter(
    ([id, entry]) => entry.history.length > 0 || keepIds.has(Number(id)),
  );
  return { version: 1, repos: Object.fromEntries(kept) };
}
