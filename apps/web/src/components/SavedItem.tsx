// T043: one saved repo row. Stars and trend (FR-021b), the reviewed mark (FR-021a), and inline
// editing of its status and note (FR-019, FR-020), each saved as its own LWW field through the outbox.
// Remove (T044, FR-019a) is handled by the list, which offers undo. Archived and unavailable badges (T042).
import { useId, useState } from 'react';
import {
  STATUS_LABELS,
  STATUSES,
  type SavedEntry,
  type StarTrend,
  type Status,
} from '@repo-digest/domain';
import { editSavedRepo, setReviewed } from '../data/actions';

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
  onToggleSelect,
  onRemove,
}: {
  entry: SavedEntry;
  trend: StarTrend;
  reviewed: boolean;
  /** T042: the repo no longer resolves on GitHub (deleted, private, or out of reach). */
  unavailable: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onRemove: () => void;
}) {
  const { repo } = entry;
  const name = repo.nameWithOwner;
  const note = entry.note.value;
  const status = entry.status.value;
  const [editingNote, setEditingNote] = useState(false);
  const statusId = useId();

  return (
    <li
      className={`saved-item${reviewed ? ' reviewed' : ''}${selected ? ' selected' : ''}`}
    >
      <input
        type="checkbox"
        className="saved-check"
        aria-label={`Select ${name}`}
        checked={selected}
        onChange={onToggleSelect}
      />
      <div className="saved-body">
        <div className="saved-head">
          <div className="saved-title">
            <a
              href={`https://github.com/${name}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              {name}
            </a>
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
          </div>
          <span className="saved-stars" title="Stars">
            <span aria-hidden="true">★</span> {count(trend.stars)}
          </span>
        </div>
        <p className="saved-desc">{repo.description ?? 'No description'}</p>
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
        <div className="saved-foot">
          <Trend perDay={trend.perDay} />
          <div className="saved-controls">
            <label className="visually-hidden" htmlFor={statusId}>
              Status of {name}
            </label>
            <select
              id={statusId}
              className={`status-select ${status}`}
              value={status}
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
            <button
              type="button"
              className="reviewed-toggle"
              aria-pressed={reviewed}
              aria-label={`Reviewed ${name}`}
              onClick={() => setReviewed([repo.id], !reviewed)}
            >
              <span aria-hidden="true">{reviewed ? '✓' : '○'}</span> Reviewed
            </button>
          </div>
        </div>
        {!editingNote && (
          <div className="saved-actions">
            <button
              type="button"
              className="link-btn"
              aria-label={`${note ? 'Edit' : 'Add'} note on ${name}`}
              onClick={() => setEditingNote(true)}
            >
              {note ? 'Edit note' : 'Add note'}
            </button>
            <button
              type="button"
              className="link-btn danger"
              aria-label={`Remove ${name}`}
              onClick={onRemove}
            >
              Remove
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
