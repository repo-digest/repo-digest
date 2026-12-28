// T043: one saved repo. The short card shows its stars and trend (FR-021b), verdict, status and reviewed mark
// (FR-021a). Opened (FR-021k), it edits the status and note (FR-019, FR-020), each saved as its own LWW field.
// Remove (T044, FR-019a) is handled by the list, which offers undo. Archived and unavailable badges (T042).
import { useId, useState } from 'react';
import {
  STATUS_LABELS,
  STATUSES,
  verdictOf,
  type SavedEntry,
  type StarTrend,
  type Status,
} from '@repo-digest/domain';
import { editSavedRepo, setReviewed } from '../data/actions';
import { ChevronIcon } from './Icons';
import { Seal } from './VerdictRows';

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

function NoteEditor({
  name,
  initial,
  onDone,
}: {
  name: string;
  initial: string;
  onDone: (note: string | null) => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <form
      className="note-editor"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(draft);
      }}
    >
      <textarea
        aria-label={`Note for ${name}`}
        value={draft}
        rows={3}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone(null);
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onDone(draft);
          }
        }}
      />
      <div className="note-editor-actions">
        <button type="button" className="btn" onClick={() => onDone(null)}>
          Cancel
        </button>
        <button type="submit" className="btn primary">
          Save note
        </button>
      </div>
    </form>
  );
}

export function SavedItem({
  entry,
  trend,
  reviewed,
  unavailable,
  selected,
  open,
  reportUrl,
  onToggleSelect,
  onToggleOpen,
  onRemove,
}: {
  entry: SavedEntry;
  trend: StarTrend;
  reviewed: boolean;
  /** T042: the repo no longer resolves on GitHub (deleted, private, or out of reach). */
  unavailable: boolean;
  selected: boolean;
  open: boolean;
  /** The newest assessment that judged this repo. */
  reportUrl: string | null;
  onToggleSelect: () => void;
  onToggleOpen: () => void;
  onRemove: () => void;
}) {
  const { repo } = entry;
  const name = repo.nameWithOwner;
  const verdict = verdictOf(entry.note.value);
  const detailsId = useId();

  return (
    <li
      className={`saved-item${open ? ' open' : ''}${selected ? ' selected' : ''}`}
    >
      <label className="saved-check">
        <input
          type="checkbox"
          aria-label={`Select ${name}`}
          checked={selected}
          onChange={onToggleSelect}
        />
      </label>
      <button
        type="button"
        className="saved-summary"
        aria-expanded={open}
        aria-controls={open ? detailsId : undefined}
        onClick={onToggleOpen}
      >
        <span className="saved-name">{name}</span>
        <span className="saved-stars" title="Stars">
          <span aria-hidden="true">★</span> {count(trend.stars)}
        </span>
        <span className="saved-desc">
          {repo.description ?? 'No description'}
        </span>
        <Trend perDay={trend.perDay} />
        <span className="saved-marks">
          {verdict && <Seal verdict={verdict} />}
          <span className="saved-status">
            {STATUS_LABELS[entry.status.value]}
          </span>
          {reviewed && <span className="stamp">Reviewed</span>}
          {repo.isArchived && (
            <span
              className="badge repo-state archived"
              title="Archived on GitHub: read-only, no longer maintained"
            >
              Archived
            </span>
          )}
          {unavailable && (
            <span
              className="badge repo-state unavailable"
              title="No longer on GitHub, or made private"
            >
              Unavailable
            </span>
          )}
        </span>
        <ChevronIcon />
      </button>
      {open && (
        <Details
          id={detailsId}
          entry={entry}
          reviewed={reviewed}
          reportUrl={reportUrl}
          onRemove={onRemove}
        />
      )}
    </li>
  );
}

/** The opened card: the whole note, and everything that changes the repo. */
function Details({
  id,
  entry,
  reviewed,
  reportUrl,
  onRemove,
}: {
  id: string;
  entry: SavedEntry;
  reviewed: boolean;
  reportUrl: string | null;
  onRemove: () => void;
}) {
  const { repo } = entry;
  const name = repo.nameWithOwner;
  const note = entry.note.value;
  const [editingNote, setEditingNote] = useState(false);
  return (
    <div id={id} className="saved-details">
      {editingNote ? (
        <NoteEditor
          name={name}
          initial={note}
          onDone={(next) => {
            if (next !== null) editSavedRepo(repo.id, { note: next });
            setEditingNote(false);
          }}
        />
      ) : (
        note && (
          <p className="saved-note" aria-label={`Note on ${name}`}>
            {note}
          </p>
        )
      )}
      <div className="saved-controls">
        <label>
          Status
          <select
            aria-label={`Status of ${name}`}
            className="status-select"
            value={entry.status.value}
            onChange={(e) =>
              editSavedRepo(repo.id, { status: e.target.value as Status })
            }
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            aria-label={`Reviewed ${name}`}
            checked={reviewed}
            onChange={() => setReviewed([repo.id], !reviewed)}
          />
          Reviewed
        </label>
      </div>
      <div className="saved-actions">
        <a
          className="link-btn"
          href={`https://github.com/${name}`}
          target="_blank"
          rel="noreferrer noopener"
        >
          Open on GitHub
        </a>
        {reportUrl && (
          <a
            className="link-btn"
            href={reportUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`Full assessment of ${name}`}
          >
            Full assessment
          </a>
        )}
        {!editingNote && (
          <button
            type="button"
            className="link-btn"
            aria-label={`${note ? 'Edit' : 'Add'} note on ${name}`}
            onClick={() => setEditingNote(true)}
          >
            {note ? 'Edit note' : 'Add note'}
          </button>
        )}
        <button
          type="button"
          className="link-btn danger"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
    </div>
  );
}
