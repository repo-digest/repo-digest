// T040: read-only saved list for the MVP. Status filter and editing come in US2 (T042–T044).
import { useAppState } from '../data/store';

export function Saved() {
  const saved = useAppState((s) => s.saved.saved);
  const entries = Object.values(saved)
    .filter((e) => !e.removed.value)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));

  if (entries.length === 0)
    return (
      <p className="empty">
        Nothing saved yet. Swipe right on a card to save it.
      </p>
    );
  return (
    <>
      <header className="screen-header">
        <h1>Saved</h1>
      </header>
      <ul className="saved-list">
        {entries.map(({ repo }) => (
          <li key={repo.id} className="saved-item">
            <a
              href={`https://github.com/${repo.nameWithOwner}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              {repo.nameWithOwner}
            </a>
            <p>{repo.description ?? 'No description'}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
