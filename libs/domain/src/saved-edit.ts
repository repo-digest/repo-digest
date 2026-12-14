// FR-019, FR-020, FR-021a: edits to saved repos. Each field is its own LWW value, so only the
// fields that actually change get a new timestamp and edits on two devices merge per field (FR-017a).
import type { Iso, SavedEntry, SavedFile, Status } from './files.js';

export interface SavedEdit {
  note?: string;
  status?: Status;
  reviewed?: boolean;
}

/** Notes are stored trimmed, so stray whitespace never counts as an edit. */
export function normaliseNote(note: string): string {
  return note.trim();
}

/**
 * Apply edits keyed by repo id. Unknown repos and values equal to the current ones are skipped.
 * Returns null when nothing changed, so callers don't mark the outbox dirty for a no-op.
 */
export function editSaved(
  file: SavedFile,
  edits: Readonly<Record<string, SavedEdit>>,
  now: Iso,
): SavedFile | null {
  const saved = { ...file.saved };
  let changed = false;
  for (const [key, edit] of Object.entries(edits)) {
    const existing = saved[key];
    if (!existing) continue;
    const next: SavedEntry = { ...existing };
    if (edit.note !== undefined) {
      const note = normaliseNote(edit.note);
      if (note !== existing.note.value)
        next.note = { value: note, updatedAt: now };
    }
    if (edit.status !== undefined && edit.status !== existing.status.value)
      next.status = { value: edit.status, updatedAt: now };
    if (
      edit.reviewed !== undefined &&
      edit.reviewed !== (existing.reviewed?.value ?? false)
    )
      next.reviewed = { value: edit.reviewed, updatedAt: now };
    if (
      next.note !== existing.note ||
      next.status !== existing.status ||
      next.reviewed !== existing.reviewed
    ) {
      saved[key] = next;
      changed = true;
    }
  }
  return changed ? { version: 1, saved } : null;
}

export const STATUS_LABELS: Readonly<Record<Status, string>> = {
  'to-try': 'To try',
  tried: 'Tried',
  using: 'Using',
  dropped: 'Dropped',
};
