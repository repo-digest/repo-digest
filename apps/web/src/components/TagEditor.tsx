// Tag picker with GitHub topic typeahead, plus the chosen tags as removable chips.
// Only real GitHub topics can be added, so a typo can't silently produce a tag that never matches.
import { isValidWildcard, normalise } from '@repo-digest/domain';
import { useEffect, useId, useState } from 'react';
import { addTags, removeTag } from '../data/actions';
import { DataRepoClient, type TopicHit } from '../data/github-client';
import { useAppState } from '../data/store';

const DEBOUNCE_MS = 250;

export function useActiveTags(): string[] {
  const tags = useAppState((s) => s.profile.tags);
  return Object.entries(tags)
    .filter(([, t]) => !t.removed.value)
    .map(([name]) => name)
    .sort();
}

/** Tags with no matching GitHub topic (typos, or tags added before the topic picker existed). */
function useUnknownTags(tags: readonly string[]): ReadonlySet<string> {
  const token = useAppState((s) => s.token);
  const [exists, setExists] = useState<Record<string, boolean>>({});
  const pending = tags.filter((t) => !(t in exists)).join(',');

  useEffect(() => {
    if (!token || !pending) return;
    const controller = new AbortController();
    const client = new DataRepoClient(token);
    for (const tag of pending.split(',')) {
      client
        .topicExists(tag, controller.signal)
        .then((found) => setExists((prev) => ({ ...prev, [tag]: found })))
        .catch((error: unknown) => {
          if (!controller.signal.aborted)
            console.warn('topic check failed', tag, error); // unknown stays unflagged
        });
    }
    return () => controller.abort();
  }, [pending, token]);

  return new Set(tags.filter((t) => exists[t] === false));
}

export function TagEditor() {
  const token = useAppState((s) => s.token);
  const active = useActiveTags();
  const unknown = useUnknownTags(active);
  const [query, setQuery] = useState('');
  // Results are keyed by the query that produced them, so stale ones never show for a newer query.
  const [result, setResult] = useState<{
    q: string;
    hits: TopicHit[] | 'error';
  } | null>(null);
  const listId = useId();

  useEffect(() => {
    const q = query.trim();
    if (!q || !token) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      new DataRepoClient(token)
        .searchTopics(q, controller.signal)
        .then((hits) => setResult({ q, hits }))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          console.warn('topic search failed', error);
          setResult({ q, hits: 'error' });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, token]);

  const current = result?.q === query.trim() ? result.hits : null;
  const choices = (Array.isArray(current) ? current : []).filter(
    (h) => !active.includes(normalise(h.name)),
  );
  // `nest*` is added as a pattern that matches every topic, language or dependency starting with "nest".
  const pattern = normalise(query);
  const patternOption =
    isValidWildcard(pattern) && !active.includes(pattern) ? pattern : null;
  const first = patternOption ?? choices[0]?.name;
  const pick = (name: string) => {
    addTags([name]);
    setQuery('');
  };

  return (
    <div className="tag-editor">
      <div className="tag-search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && first) {
              e.preventDefault();
              pick(first);
            }
          }}
          placeholder="Search topics, e.g. react or nest*"
          aria-label="Search topics"
          role="combobox"
          aria-expanded={query.trim() !== ''}
          aria-controls={listId}
          autoComplete="off"
        />
        {query.trim() !== '' && (
          <ul
            id={listId}
            className="tag-options"
            role="listbox"
            aria-label="Matching topics"
          >
            {patternOption && (
              <li role="option" aria-selected={false}>
                <button type="button" onClick={() => pick(patternOption)}>
                  <strong>Add pattern {patternOption}</strong>
                  <span>
                    Matches every topic, language or dependency of that shape
                  </span>
                </button>
              </li>
            )}
            {choices.map((hit) => (
              <li key={hit.name} role="option" aria-selected={false}>
                <button type="button" onClick={() => pick(hit.name)}>
                  <strong>{hit.name}</strong>
                  {hit.description && <span>{hit.description}</span>}
                </button>
              </li>
            ))}
            {choices.length === 0 && !patternOption && (
              <li className="tag-empty" role="presentation">
                {current === null
                  ? 'Searching…'
                  : current === 'error'
                    ? 'Could not search GitHub topics.'
                    : 'No matching topics.'}
              </li>
            )}
          </ul>
        )}
      </div>
      <ul className="chips" aria-label="Your tags">
        {active.map((name) => (
          <li
            key={name}
            className={`chip tag${unknown.has(name) ? ' unknown' : ''}`}
            title={
              unknown.has(name)
                ? 'No GitHub repo uses this topic, so it will never match. Remove it and pick one from the search.'
                : undefined
            }
          >
            {unknown.has(name) && <span aria-label="Unverified tag">⚠ </span>}
            {name}
            <button
              type="button"
              className="chip-remove"
              aria-label={`Remove ${name}`}
              onClick={() => removeTag(name)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
