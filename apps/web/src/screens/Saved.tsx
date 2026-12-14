// T040 + FR-021a–c: saved repos by stars (reviewed ones last) with their daily trend, a reviewed mark,
// and a JSON export of the picked repos for evaluation in a chat.
import { useEffect, useRef, useState } from 'react';
import {
  evaluationExport,
  starTrend,
  type SavedEntry,
  type StarTrend,
} from '@repo-digest/domain';
import { setReviewed } from '../data/actions';
import { nowIso, useAppState } from '../data/store';

interface Row {
  entry: SavedEntry;
  trend: StarTrend;
  reviewed: boolean;
}

const count = (n: number) => n.toLocaleString('en-US');

function Trend({ perDay }: { perDay: number | null }) {
  if (perDay === null) return null;
  const dir = perDay > 0 ? 'up' : perDay < 0 ? 'down' : 'flat';
  const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '▬';
  const sign = perDay > 0 ? '+' : '';
  const label =
    dir === 'flat'
      ? 'No change in stars since the last day'
      : `${dir === 'up' ? 'Up' : 'Down'} ${count(Math.abs(perDay))} stars per day`;
  return (
    <span className={`trend ${dir}`} title={label}>
      <span aria-hidden="true">{arrow}</span> {sign}
      {count(perDay)}/day
    </span>
  );
}

export function Saved() {
  const saved = useAppState((s) => s.saved.saved);
  const stars = useAppState((s) => s.stars);
  const tags = useAppState((s) => s.profile.tags);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const selectAll = useRef<HTMLInputElement>(null);

  const rows: Row[] = Object.values(saved)
    .filter((entry) => !entry.removed.value)
    .map((entry) => ({
      entry,
      trend: starTrend(
        stars?.repos[String(entry.repo.id)]?.history,
        entry.repo.stars,
      ),
      reviewed: entry.reviewed?.value ?? false,
    }))
    // Reviewed repos sink to the bottom; each group is by stars, highest first.
    .sort(
      (a, b) =>
        Number(a.reviewed) - Number(b.reviewed) ||
        b.trend.stars - a.trend.stars ||
        a.entry.repo.nameWithOwner.localeCompare(b.entry.repo.nameWithOwner),
    );
  const picked = rows.filter((r) => selected.has(r.entry.repo.id));
  const allPicked = rows.length > 0 && picked.length === rows.length;

  useEffect(() => {
    if (selectAll.current)
      selectAll.current.indeterminate = picked.length > 0 && !allPicked;
  }, [picked.length, allPicked]);

  if (rows.length === 0)
    return (
      <p className="empty">
        Nothing saved yet. Swipe right on a card to save it.
      </p>
    );

  const toggle = (id: number) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
    setNotice(null);
  };
  const pick = (ids: number[]) => {
    setSelected(new Set(ids));
    setNotice(null);
  };

  const copy = async () => {
    const interests = Object.entries(tags)
      .filter(([, t]) => !t.removed.value)
      .map(([name]) => name);
    const json = JSON.stringify(
      evaluationExport(picked, interests, nowIso()),
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(json);
      setNotice(
        `Copied ${picked.length} ${picked.length === 1 ? 'repo' : 'repos'} as JSON.`,
      );
    } catch {
      setNotice('Could not copy. Allow clipboard access and try again.');
    }
  };
  const markReviewed = () => {
    setReviewed(
      picked.map((r) => r.entry.repo.id),
      true,
    );
    setNotice(
      `Marked ${picked.length} ${picked.length === 1 ? 'repo' : 'repos'} as reviewed.`,
    );
    setSelected(new Set());
  };

  return (
    <>
      <header className="screen-header">
        <h1>Saved</h1>
      </header>
      <div className="saved-toolbar">
        <div className="saved-toolbar-row">
          <label className="select-all">
            <input
              ref={selectAll}
              type="checkbox"
              checked={allPicked}
              onChange={() =>
                pick(allPicked ? [] : rows.map((r) => r.entry.repo.id))
              }
            />
            {picked.length > 0 ? `${picked.length} selected` : 'Select all'}
          </label>
          <button
            type="button"
            className="link-btn"
            disabled={rows.every((r) => r.reviewed)}
            onClick={() =>
              pick(rows.filter((r) => !r.reviewed).map((r) => r.entry.repo.id))
            }
          >
            Select unreviewed
          </button>
        </div>
        <div className="saved-toolbar-row">
          <button
            type="button"
            className="btn primary"
            disabled={picked.length === 0}
            onClick={() => void copy()}
          >
            Copy JSON
          </button>
          <button
            type="button"
            className="btn"
            disabled={picked.length === 0 || picked.every((r) => r.reviewed)}
            onClick={markReviewed}
          >
            Mark reviewed
          </button>
        </div>
        <p className="saved-notice" aria-live="polite">
          {notice}
        </p>
      </div>
      <ul className="saved-list">
        {rows.map(({ entry: { repo }, trend, reviewed }) => (
          <li
            key={repo.id}
            className={`saved-item${reviewed ? ' reviewed' : ''}${selected.has(repo.id) ? ' selected' : ''}`}
          >
            <input
              type="checkbox"
              className="saved-check"
              aria-label={`Select ${repo.nameWithOwner}`}
              checked={selected.has(repo.id)}
              onChange={() => toggle(repo.id)}
            />
            <div className="saved-body">
              <div className="saved-head">
                <a
                  href={`https://github.com/${repo.nameWithOwner}`}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {repo.nameWithOwner}
                </a>
                <span className="saved-stars" title="Stars">
                  <span aria-hidden="true">★</span> {count(trend.stars)}
                </span>
              </div>
              <p>{repo.description ?? 'No description'}</p>
              <div className="saved-foot">
                <Trend perDay={trend.perDay} />
                <button
                  type="button"
                  className="reviewed-toggle"
                  aria-pressed={reviewed}
                  aria-label={`Reviewed ${repo.nameWithOwner}`}
                  onClick={() => setReviewed([repo.id], !reviewed)}
                >
                  <span aria-hidden="true">{reviewed ? '✓' : '○'}</span>{' '}
                  Reviewed
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
