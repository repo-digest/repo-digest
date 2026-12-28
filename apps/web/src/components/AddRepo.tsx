// FR-021e: add a repo to the saved list by pasting its GitHub URL.
import { useRef, useState, type FormEvent } from 'react';
import { parseRepoUrl } from '@repo-digest/domain';
import { addSavedRepo } from '../data/actions';
import {
  AccessError,
  DataRepoClient,
  GitHubError,
} from '../data/github-client';
import { useAppState } from '../data/store';

function lookupError(error: unknown, name: string): string {
  if (error instanceof AccessError) return `GitHub refused to look up ${name}.`;
  if (error instanceof GitHubError)
    return error.status === 403 || error.status === 429
      ? "GitHub's rate limit is reached. Try again later."
      : `GitHub said no (HTTP ${error.status}). Try again.`;
  return 'Could not reach GitHub. Check your connection.';
}

export function AddRepo({
  onClose,
}: {
  /** With the added repo's name, or null when the user cancelled. */
  onClose: (added: string | null) => void;
}) {
  const token = useAppState((s) => s.token);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const name = parseRepoUrl(text);
  const problem =
    error ??
    (text.trim() !== '' && !name
      ? "That isn't a link to a GitHub repo."
      : null);

  const cancel = () => {
    lookup.current?.abort();
    onClose(null);
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!name || busy) return;
    const request = new AbortController();
    lookup.current = request;
    setBusy(true);
    setError(null);
    try {
      const repo = await new DataRepoClient(token ?? '').findPublicRepo(
        name,
        request.signal,
      );
      if (request.signal.aborted) return;
      if (!repo) setError(`No public repo at ${name}.`);
      else if (addSavedRepo(repo)) onClose(repo.nameWithOwner);
      else setError(`${repo.nameWithOwner} is already saved.`);
    } catch (e) {
      if (!request.signal.aborted) setError(lookupError(e, name));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="verdicts" aria-label="Add a repo">
      <form onSubmit={(e) => void add(e)}>
        <label className="verdicts-label">
          Paste a link to any public GitHub repo.
          <input
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            value={text}
            readOnly={busy}
            placeholder="github.com/owner/name"
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') cancel();
            }}
          />
        </label>
        <p
          className={`verdicts-hint${error ? ' problem' : ''}`}
          aria-live="polite"
        >
          {problem}
        </p>
        <div className="verdicts-actions">
          <button type="button" className="btn" onClick={cancel}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn primary"
            disabled={!name || busy}
          >
            {busy ? 'Looking…' : 'Add to saved'}
          </button>
        </div>
      </form>
    </section>
  );
}
