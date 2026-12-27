// FR-021e: adding a repo to the saved list by its GitHub URL, without a digest card.
import type { Iso, Repository } from './files.js';
import type { SavedState } from './saved-remove.js';

const REPO_URL =
  /^(?:(?:https?|ssh|git):\/\/)?(?:git@)?(?:www\.)?github\.com[/:]([a-z0-9_-]+)\/([a-z0-9._-]+)(?:[/?#].*)?$/i;
const SHORTHAND = /^([a-z0-9_-]+)\/([a-z0-9._-]+)$/i;

/**
 * owner/name from any link into a repo (a file, an issue, a clone address) or from plain owner/name.
 * null when the text is something else, including a link to another site.
 */
export function parseRepoUrl(text: string): string | null {
  const trimmed = text.trim();
  const match = REPO_URL.exec(trimmed) ?? SHORTHAND.exec(trimmed);
  const owner = match?.[1];
  const name = match?.[2]?.replace(/\.git$/i, '');
  if (!owner || !name || name === '.' || name === '..') return null;
  return `${owner}/${name}`;
}

/**
 * Returns null when the repo is already in the saved list. One that was removed comes back with its note,
 * status and reviewed mark. The save swipe takes the repo off the board and replaces an earlier skip. It has
 * no tags, so it adds no tag weight of its own.
 */
export function addSaved(
  state: SavedState,
  repo: Repository,
  now: Iso,
): SavedState | null {
  const key = String(repo.id);
  const existing = state.saved.saved[key];
  if (existing && !existing.removed.value) return null;
  return {
    saved: {
      version: 1,
      saved: {
        ...state.saved.saved,
        [key]: {
          note: { value: '', updatedAt: now },
          status: { value: 'to-try', updatedAt: now },
          ...existing,
          repo,
          savedAt: now,
          origin: 'manual',
          removed: { value: false, updatedAt: now },
        },
      },
    },
    swipes: {
      version: 1,
      swipes: {
        ...state.swipes.swipes,
        [key]: { action: 'save', at: now, matchedTags: [], gainAtSkip: null },
      },
    },
  };
}
