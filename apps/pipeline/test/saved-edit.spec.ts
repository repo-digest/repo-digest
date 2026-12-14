import {
  editSaved,
  mergeSaved,
  STATUS_LABELS,
  STATUSES,
  type SavedEntry,
  type SavedFile,
} from '@repo-digest/domain';
import { describe, expect, it } from 'vitest';

const t0 = '2026-12-01T00:00:00.000Z';
const t1 = '2026-12-02T00:00:00.000Z';
const t2 = '2026-12-03T00:00:00.000Z';

const entry = (id: number, over: Partial<SavedEntry> = {}): SavedEntry => ({
  repo: {
    id,
    nodeId: `n${id}`,
    nameWithOwner: `acme/r${id}`,
    description: null,
    primaryLanguage: null,
    topics: [],
    dependencies: [],
    isArchived: false,
    stars: 1,
  },
  savedAt: t0,
  origin: 'digest',
  note: { value: '', updatedAt: t0 },
  status: { value: 'to-try', updatedAt: t0 },
  removed: { value: false, updatedAt: t0 },
  ...over,
});

const file = (...entries: SavedEntry[]): SavedFile => ({
  version: 1,
  saved: Object.fromEntries(entries.map((e) => [String(e.repo.id), e])),
});

describe('editSaved (FR-019, FR-020)', () => {
  it('sets the note and status as separate LWW fields', () => {
    const out = editSaved(
      file(entry(1)),
      { '1': { note: 'try for the CLI', status: 'tried' } },
      t1,
    );
    expect(out?.saved['1']).toMatchObject({
      note: { value: 'try for the CLI', updatedAt: t1 },
      status: { value: 'tried', updatedAt: t1 },
      removed: { value: false, updatedAt: t0 },
    });
  });

  it('only stamps the fields whose value changes', () => {
    const out = editSaved(
      file(entry(1)),
      { '1': { note: 'x', status: 'to-try' } },
      t1,
    );
    expect(out?.saved['1']?.note.updatedAt).toBe(t1);
    expect(out?.saved['1']?.status.updatedAt).toBe(t0);
    expect(out?.saved['1']).not.toHaveProperty('reviewed');
  });

  it('trims notes, so whitespace alone is not an edit', () => {
    const start = file(entry(1, { note: { value: 'keep', updatedAt: t0 } }));
    expect(editSaved(start, { '1': { note: '  keep \n' } }, t1)).toBeNull();
    expect(
      editSaved(start, { '1': { note: '  new\nline  ' } }, t1)?.saved['1']?.note
        .value,
    ).toBe('new\nline');
  });

  it('clearing a note is an edit', () => {
    const start = file(entry(1, { note: { value: 'old', updatedAt: t0 } }));
    expect(
      editSaved(start, { '1': { note: '' } }, t1)?.saved['1']?.note,
    ).toEqual({ value: '', updatedAt: t1 });
  });

  it('returns null for no-ops and unknown repos, and never mutates its input', () => {
    const start = file(entry(1));
    const before = JSON.stringify(start);
    expect(editSaved(start, { '1': { status: 'to-try' } }, t1)).toBeNull();
    expect(editSaved(start, { '9': { note: 'x' } }, t1)).toBeNull();
    expect(editSaved(start, {}, t1)).toBeNull();
    editSaved(start, { '1': { note: 'x', status: 'using' } }, t1);
    expect(JSON.stringify(start)).toBe(before);
  });

  it('treats a missing reviewed mark as false (FR-021a)', () => {
    expect(editSaved(file(entry(1)), { '1': { reviewed: false } }, t1)).toBe(
      null,
    );
    expect(
      editSaved(file(entry(1)), { '1': { reviewed: true } }, t1)?.saved['1']
        ?.reviewed,
    ).toEqual({ value: true, updatedAt: t1 });
  });

  it('edits several repos at once and leaves the rest alone', () => {
    const start = file(entry(1), entry(2), entry(3));
    const out = editSaved(
      start,
      { '1': { status: 'dropped' }, '3': { note: 'n' } },
      t1,
    );
    expect(out?.saved['1']?.status.value).toBe('dropped');
    expect(out?.saved['2']).toBe(start.saved['2']);
    expect(out?.saved['3']?.note.value).toBe('n');
  });
});

describe('note and status edits on two devices (FR-017a, FR-022)', () => {
  it('a status change on one device and a note edit on the other both survive', () => {
    const base = file(entry(1));
    const phone = editSaved(base, { '1': { status: 'using' } }, t1);
    const laptop = editSaved(base, { '1': { note: 'great docs' } }, t2);
    if (!phone || !laptop) throw new Error('edits were no-ops');
    for (const merged of [mergeSaved(phone, laptop), mergeSaved(laptop, phone)])
      expect(merged.saved['1']).toMatchObject({
        status: { value: 'using' },
        note: { value: 'great docs' },
      });
  });

  it('the later edit to the same field wins', () => {
    const base = file(entry(1));
    const older = editSaved(base, { '1': { note: 'older' } }, t1);
    const newer = editSaved(base, { '1': { note: 'newer' } }, t2);
    if (!older || !newer) throw new Error('edits were no-ops');
    expect(mergeSaved(older, newer).saved['1']?.note.value).toBe('newer');
    expect(mergeSaved(newer, older).saved['1']?.note.value).toBe('newer');
  });
});

describe('STATUS_LABELS', () => {
  it('labels every status', () => {
    expect(STATUSES.map((s) => STATUS_LABELS[s])).toEqual([
      'To try',
      'Tried',
      'Using',
      'Dropped',
    ]);
  });
});
