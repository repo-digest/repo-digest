// Tag picker with GitHub topic typeahead, plus the chosen tags as removable chips.
// Only real GitHub topics can be added, so a typo can't silently produce a tag that never matches.
import { isValidWildcard, isWildcard, normalise } from '@repo-digest/domain';
import { useEffect, useId, useRef, useState } from 'react';
import { addTags, removeTag } from '../data/actions';
import {
  DataRepoClient,
  GitHubError,
  type TopicHit,
} from '../data/github-client';
import { getTopicExists, setTopicExists } from '../data/topic-cache';
import { useAppState } from '../data/store';

const DEBOUNCE_MS = 400;
const MIN_QUERY_LENGTH = 2;

export function useActiveTags(): string[] {
  const tags = useAppState((s) => s.profile.tags);
  return Object.entries(tags)
    .filter(([, t]) => !t.removed.value)
    .map(([name]) => name)
    .sort();
}

/**
 * Tags with no matching GitHub topic (typos, or tags added before the topic picker existed).
 * Checks run one at a time, are cached, and stop at the first failure (e.g. a rate limit), so
 * a tag we could not check is never flagged.
 */
function useUnknownTags(tags: readonly string[]): ReadonlySet<string> {
  const token = useAppState((s) => s.token);
  const [version, setVersion] = useState(0);
  const pending = tags.filter((t) => getTopicExists(t) === undefined).join(',');

  useEffect(() => {
    if (!token || !pending) return;
    const controller = new AbortController();
    const client = new DataRepoClient(token);
    void (async () => {
      for (const tag of pending.split(',')) {
        try {
          setTopicExists(tag, await client.topicExists(tag, controller.signal));
          setVersion((v) => v + 1);
        } catch (error) {
          if (!controller.signal.aborted)
            console.warn('topic check failed', tag, error);
          return;
        }
      }
    })();
    return () => controller.abort();
  }, [pending, token]);

  void version; // re-read the cache after each check lands
  return new Set(tags.filter((t) => getTopicExists(t) === false));
}

const searchCache = new Map<string, TopicHit[]>();

function describeFailure(error: unknown): string {
  if (
    error instanceof GitHubError &&
    (error.status === 403 || error.status === 429)
  ) {
    return 'GitHub search rate limit reached. Try again in a minute.';
  }
  return 'Could not search GitHub topics.';
}

export function TagEditor() {
  const token = useAppState((s) => s.token);
  const active = useActiveTags();
  const unknown = useUnknownTags(active);
  const [query, setQuery] = useState('');
  // The list closes on an outside click or Escape and reopens when the user types or refocuses.
  const [open, setOpen] = useState(true);
  const searchRef = useRef<HTMLDivElement>(null);
  // Results are keyed by the query that produced them, so stale ones never show for a newer query.
  const [result, setResult] = useState<{
    q: string;
    hits: TopicHit[] | { error: string };
  } | null>(null);
  const listId = useId();

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY_LENGTH || !token) return;
    if (searchCache.has(q)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      new DataRepoClient(token)
        .searchTopics(q, controller.signal)
        .then((hits) => {
          searchCache.set(q, hits);
          setResult({ q, hits });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          console.warn('topic search failed', error);
          setResult({ q, hits: { error: describeFailure(error) } });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, token]);

  const trimmed = query.trim();
  const current =
    searchCache.get(trimmed) ?? (result?.q === trimmed ? result.hits : null);
  const choices = (Array.isArray(current) ? current : []).filter(
    (h) => !active.includes(normalise(h.name)),
  );
  // `nest*` is added as a pattern that matches every topic, language or dependency starting with "nest".
  const pattern = normalise(query);
  const patternOption =
    isValidWildcard(pattern) && !active.includes(pattern) ? pattern : null;
  const first = patternOption ?? choices[0]?.name;
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const showList = open && trimmed !== '';
  const pick = (name: string) => {
    if (!isWildcard(normalise(name))) setTopicExists(normalise(name), true);
    addTags([name]);
    setQuery('');
  };

  return (
    <div className="tag-editor">
      <div className="tag-search" ref={searchRef}>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'Enter' && first && showList) {
              e.preventDefault();
              pick(first);
            }
          }}
          placeholder="Search topics, e.g. react or nest*"
          aria-label="Search topics"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          autoComplete="off"
        />
        {showList && (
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
                {trimmed.length < MIN_QUERY_LENGTH
                  ? 'Keep typing…'
                  : current === null
                    ? 'Searching…'
                    : 'error' in current
                      ? current.error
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
