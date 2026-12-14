// T040 + FR-021a–c: saved repos by stars (reviewed ones last) with their daily trend, a reviewed mark,
// and a JSON export of the picked repos for evaluation in a chat. Rows edit inline (T043, SavedItem),
// and the chat's verdicts paste back in (FR-021d, PasteVerdicts).
import { useEffect, useRef, useState } from 'react';
import {
  evaluationExport,
  starTrend,
  type SavedEntry,
  type StarTrend,
} from '@repo-digest/domain';
import { PasteVerdicts } from '../components/PasteVerdicts';
import { SavedItem } from '../components/SavedItem';
import { setReviewed } from '../data/actions';
import { nowIso, useAppState } from '../data/store';

interface Row {
  entry: SavedEntry;
  trend: StarTrend;
  reviewed: boolean;
}

export function Saved() {
  const saved = useAppState((s) => s.saved.saved);
  const stars = useAppState((s) => s.stars);
  const tags = useAppState((s) => s.profile.tags);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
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
      <header className="screen-header saved-header">
        <h1>Saved</h1>
        {!pasting && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setPasting(true);
              setNotice(null);
            }}
          >
            Paste verdicts
          </button>
        )}
      </header>
      {pasting && (
        <PasteVerdicts
          onClose={(applied) => {
            setPasting(false);
            if (applied !== null)
              setNotice(
                `Applied ${applied} ${applied === 1 ? 'verdict' : 'verdicts'}.`,
              );
          }}
        />
      )}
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
        {rows.map(({ entry, trend, reviewed }) => (
          <SavedItem
            key={entry.repo.id}
            entry={entry}
            trend={trend}
            reviewed={reviewed}
            selected={selected.has(entry.repo.id)}
            onToggleSelect={() => toggle(entry.repo.id)}
          />
        ))}
      </ul>
    </>
  );
}
