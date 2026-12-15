// T040 + FR-021a–c: saved repos by stars (reviewed ones last) with their daily trend, a reviewed mark,
// and a JSON export of the picked repos for evaluation in a chat. Rows edit inline (T043, SavedItem),
// and the chat's verdicts paste back in (FR-021d, PasteVerdicts).
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  evaluationExport,
  starTrend,
  STATUS_LABELS,
  STATUSES,
  type SavedEntry,
  type StarTrend,
  type Status,
} from '@repo-digest/domain';
import { PasteVerdicts } from '../components/PasteVerdicts';
import { SavedItem } from '../components/SavedItem';
import {
  removeSavedRepo,
  setReviewed,
  undoRemoveSavedRepo,
} from '../data/actions';
import { nowIso, useAppState } from '../data/store';
import { lines } from '../receptionist/lines';
import { say } from '../receptionist/store';

interface Notice {
  text: string;
  undo?: () => void;
}

interface Row {
  /** With `repo.isArchived` overlaid from meta/repo-status.json, so the badge and export agree. */
  entry: SavedEntry;
  trend: StarTrend;
  reviewed: boolean;
  unavailable: boolean;
}

const isStatus = (v: string | null): v is Status =>
  STATUSES.includes(v as Status);

function NoticeLine({
  notice,
  centered = false,
}: {
  notice: Notice | null;
  centered?: boolean;
}) {
  return (
    <p
      className={`saved-notice${centered ? ' centered' : ''}`}
      aria-live="polite"
    >
      {notice?.text}
      {notice?.undo && (
        <>
          {' '}
          <button type="button" className="link-btn" onClick={notice.undo}>
            Undo
          </button>
        </>
      )}
    </p>
  );
}

export function Saved() {
  const saved = useAppState((s) => s.saved.saved);
  const stars = useAppState((s) => s.stars);
  const repoStatus = useAppState((s) => s.repoStatus);
  const tags = useAppState((s) => s.profile.tags);
  // FR-021: the status filter lives in the URL, so it survives a reload and the back button.
  const [params, setParams] = useSearchParams();
  const raw = params.get('status');
  const filter = isStatus(raw) ? raw : null;
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pasting, setPasting] = useState(false);
  const selectAll = useRef<HTMLInputElement>(null);
  const greeted = useRef(false);

  const all: Row[] = Object.values(saved)
    .filter((entry) => !entry.removed.value)
    .map((entry) => {
      const key = String(entry.repo.id);
      const status = repoStatus?.repos[key];
      return {
        entry: status
          ? { ...entry, repo: { ...entry.repo, isArchived: status.isArchived } }
          : entry,
        trend: starTrend(stars?.repos[key]?.history, entry.repo.stars),
        reviewed: entry.reviewed?.value ?? false,
        unavailable: status?.unavailable ?? false,
      };
    })
    // Reviewed repos sink to the bottom; each group is by stars, highest first.
    .sort(
      (a, b) =>
        Number(a.reviewed) - Number(b.reviewed) ||
        b.trend.stars - a.trend.stars ||
        a.entry.repo.nameWithOwner.localeCompare(b.entry.repo.nameWithOwner),
    );
  const rows = filter
    ? all.filter((r) => r.entry.status.value === filter)
    : all;
  const picked = rows.filter((r) => selected.has(r.entry.repo.id));
  const allPicked = rows.length > 0 && picked.length === rows.length;

  const unreviewed = all.filter((r) => !r.reviewed).length;
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    say(lines.saved(all.length, unreviewed));
  }, [all.length, unreviewed]);

  useEffect(() => {
    if (selectAll.current)
      selectAll.current.indeterminate = picked.length > 0 && !allPicked;
  }, [picked.length, allPicked]);

  if (all.length === 0)
    return (
      <>
        <p className="empty">
          Nothing saved yet. Swipe right on a card to save it.
        </p>
        {notice?.undo && <NoticeLine notice={notice} centered />}
      </>
    );

  const toggle = (id: number) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
    setNotice(null);
  };
  const setFilter = (next: Status | null) => {
    setParams(next ? { status: next } : {}, { replace: true });
    setSelected(new Set());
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
      setNotice({
        text: `Copied ${picked.length} ${picked.length === 1 ? 'repo' : 'repos'} as JSON.`,
      });
    } catch {
      setNotice({
        text: 'Could not copy. Allow clipboard access and try again.',
      });
    }
  };
  const remove = ({ repo }: SavedEntry) => {
    const removed = removeSavedRepo(repo.id);
    if (!removed) return;
    const next = new Set(selected);
    next.delete(repo.id);
    setSelected(next);
    setNotice({
      text: `Removed ${repo.nameWithOwner}.`,
      undo: () => {
        undoRemoveSavedRepo(repo.id, removed.previous);
        setNotice({ text: `Restored ${repo.nameWithOwner}.` });
      },
    });
  };
  const markReviewed = () => {
    setReviewed(
      picked.map((r) => r.entry.repo.id),
      true,
    );
    setNotice({
      text: `Marked ${picked.length} ${picked.length === 1 ? 'repo' : 'repos'} as reviewed.`,
    });
    setSelected(new Set());
  };

  return (
    <>
      <header className="screen-header saved-header">
        <div>
          <span className="eyebrow">Treasure ledger</span>
          <h1>Saved</h1>
        </div>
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
              setNotice({
                text: `Applied ${applied} ${applied === 1 ? 'verdict' : 'verdicts'}.`,
              });
          }}
        />
      )}
      <div className="saved-toolbar">
        <div
          className="status-filter"
          role="group"
          aria-label="Filter by status"
        >
          {[null, ...STATUSES].map((s) => {
            const n = s
              ? all.filter((r) => r.entry.status.value === s).length
              : all.length;
            return (
              <button
                key={s ?? 'all'}
                type="button"
                className="filter-chip"
                aria-pressed={filter === s}
                onClick={() => setFilter(s)}
              >
                {s ? STATUS_LABELS[s] : 'All'}{' '}
                <span className="filter-count">{n}</span>
              </button>
            );
          })}
        </div>
        <div className="saved-toolbar-row">
          <label className="select-all">
            <input
              ref={selectAll}
              type="checkbox"
              checked={allPicked}
              disabled={rows.length === 0}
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
        <NoticeLine notice={notice} />
      </div>
      {rows.length === 0 && filter && (
        <p className="empty filtered">
          No repos are marked {STATUS_LABELS[filter].toLowerCase()}.
        </p>
      )}
      <ul className="saved-list">
        {rows.map(({ entry, trend, reviewed, unavailable }) => (
          <SavedItem
            key={entry.repo.id}
            entry={entry}
            trend={trend}
            reviewed={reviewed}
            unavailable={unavailable}
            selected={selected.has(entry.repo.id)}
            onToggleSelect={() => toggle(entry.repo.id)}
            onRemove={() => remove(entry)}
          />
        ))}
      </ul>
    </>
  );
}
