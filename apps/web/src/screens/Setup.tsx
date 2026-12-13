// T019 (token) + T035 (tags) / FR-030, FR-030a
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { addTags } from '../data/actions';
import {
  AccessError,
  DATA_REPO,
  DataRepoClient,
  GitHubError,
} from '../data/github-client';
import { getState, setState, useAppState } from '../data/store';
import { syncNow } from '../data/sync';

export function Setup() {
  const token = useAppState((s) => s.token);
  return token ? <TagStep /> : <TokenStep />;
}

function TokenStep() {
  const accessExpired = useAppState((s) => s.accessExpired);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await new DataRepoClient(value.trim()).checkAccess();
      setState({ token: value.trim(), accessExpired: false });
      void syncNow(); // pushes anything kept while access was expired
    } catch (e) {
      if (e instanceof AccessError)
        setError('That token was rejected. Check it and try again.');
      else if (e instanceof GitHubError && e.status === 404)
        setError(`That token can't see ${DATA_REPO}.`);
      else setError('Could not reach GitHub. Check your connection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="setup" onSubmit={submit}>
      <h1>{accessExpired ? 'Access expired' : 'Set up this device'}</h1>
      {accessExpired && (
        <p className="note">
          Paste a new token. Changes made meanwhile are kept and will sync.
        </p>
      )}
      <p>
        Paste a fine-grained token limited to <strong>{DATA_REPO}</strong>, with
        Contents and Actions set to read and write.
      </p>
      <label>
        Token
        <input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required
        />
      </label>
      {error && <p className="error">{error}</p>}
      <button
        type="submit"
        className="btn save"
        disabled={busy || !value.trim()}
      >
        {busy ? 'Checking…' : 'Continue'}
      </button>
    </form>
  );
}

function TagStep() {
  const tags = useAppState((s) => s.profile.tags);
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const active = Object.entries(tags)
    .filter(([, t]) => !t.removed.value)
    .map(([name]) => name);

  const add = (event: FormEvent) => {
    event.preventDefault();
    addTags(value.split(','));
    setValue('');
  };

  return (
    <div className="setup">
      <h1>Your interests</h1>
      <p>
        Add the tags you care about, e.g. react, nestjs, typescript, ai-agents.
        Cards show which ones match.
      </p>
      <form onSubmit={add} className="row">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="react, nestjs"
          aria-label="Tags"
        />
        <button type="submit" className="btn" disabled={!value.trim()}>
          Add
        </button>
      </form>
      <ul className="chips">
        {active.map((name) => (
          <li key={name} className="chip tag">
            {name}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn save"
        disabled={active.length === 0}
        onClick={() => {
          if (getState().dirty) void syncNow();
          void navigate('/');
        }}
      >
        Done
      </button>
    </div>
  );
}
