// FR-021l-n: the lessons of all assessments in one list. The user picks some, copies one prompt that verifies them in
// Claude Code, and pastes the results back.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  LESSON_RESULT_LABELS,
  LESSON_RESULTS,
  lessonPrompt,
  lessonRows,
  matchesLesson,
  type LessonResult,
  type LessonRow,
} from '@repo-digest/domain';
import { SkipIcon } from '../components/Icons';
import { LessonItem } from '../components/LessonItem';
import { Menu } from '../components/Menu';
import { NoticeSlip, type Notice } from '../components/NoticeSlip';
import { PasteLessonResults } from '../components/PasteLessonResults';
import { SearchBox } from '../components/SearchBox';
import { useAppState } from '../data/store';
import { plural } from '../plural';
import { lines } from '../receptionist/lines';
import { say } from '../receptionist/store';

type Filter = 'open' | LessonResult;
const FILTERS: readonly Filter[] = ['open', ...LESSON_RESULTS];
const label = (f: Filter) =>
  f === 'open' ? 'To verify' : LESSON_RESULT_LABELS[f];
const has = (row: LessonRow, f: Filter) =>
  (row.outcome?.result ?? 'open') === f;

export function Lessons() {
  const file = useAppState((s) => s.lessons);
  const outcomes = useAppState((s) => s.lessonOutcomes);
  // Like the status filter of the saved list: in the URL, so it survives a reload and the back button.
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.find((f) => f === params.get('result')) ?? null;
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const greeted = useRef(false);

  const all = lessonRows(file, outcomes);
  const found = all.filter((r) => matchesLesson(r, search));
  const rows = filter ? found.filter((r) => has(r, filter)) : found;
  // Picks outlive the search and the filter, as in the saved list.
  const picked = all.filter((r) => selected.has(r.lesson.id));
  const hidden = picked.filter((r) => !rows.includes(r)).length;
  const toVerify = rows.filter((r) => r.outcome === null);

  const open = all.filter((r) => r.outcome === null).length;
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    say(lines.lessons(all.length, open));
  }, [all.length, open]);

  const pick = (more: LessonRow[]) => {
    setSelected(new Set([...selected, ...more.map((r) => r.lesson.id)]));
    setNotice(null);
  };
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
    setNotice(null);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lessonPrompt(picked));
      setNotice({
        text: `Copied a prompt for ${plural(picked.length, 'lesson')}. Paste it into Claude Code in your project.`,
      });
      setSelected(new Set());
    } catch {
      setNotice({
        text: 'Could not copy. Allow clipboard access and try again.',
      });
    }
  };

  return (
    <>
      <header className="screen-header saved-header">
        <div>
          <span className="eyebrow">Field notes</span>
          <h1>Lessons</h1>
        </div>
        {all.length > 0 && (
          <button
            type="button"
            className="btn wood"
            onClick={() => {
              setPasting(true);
              setNotice(null);
            }}
          >
            Paste results
          </button>
        )}
      </header>
      {pasting && (
        <PasteLessonResults
          onClose={(applied) => {
            setPasting(false);
            if (applied !== null)
              setNotice({ text: `Applied ${plural(applied, 'result')}.` });
          }}
        />
      )}
      {all.length === 0 ? (
        <p className="empty">
          No lessons yet. Assess a saved repo, and what you can learn from it
          shows up here.
        </p>
      ) : (
        <>
          <SearchBox
            label="Search lessons"
            placeholder="Search lesson, use or repo"
            value={search}
            onChange={setSearch}
          />
          <div
            className="status-filter"
            role="group"
            aria-label="Filter by result"
          >
            {[null, ...FILTERS].map((f) => {
              const n = f
                ? found.filter((r) => has(r, f)).length
                : found.length;
              return (
                <button
                  key={f ?? 'all'}
                  type="button"
                  className="filter-ribbon"
                  aria-pressed={filter === f}
                  onClick={() => {
                    setParams(f ? { result: f } : {}, { replace: true });
                    setNotice(null);
                  }}
                >
                  {f ? label(f) : 'All'}{' '}
                  <span className="filter-count">{n}</span>
                </button>
              );
            })}
          </div>
          <div className="saved-line">
            {toVerify.length > 0 && (
              <>
                <span>{toVerify.length} to verify</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => pick(toVerify.slice(0, 3))}
                >
                  {toVerify.length > 3 ? 'Select the top 3' : 'Select them'}
                </button>
              </>
            )}
          </div>
          {rows.length === 0 && (
            <p className="empty filtered">
              {search.trim()
                ? `No lesson matches "${search.trim()}"${filter ? ` in ${label(filter)}` : ''}.`
                : `No lessons in ${filter ? label(filter) : 'All'}.`}
            </p>
          )}
          <ul className="saved-list">
            {rows.map((row) => {
              const { id } = row.lesson;
              return (
                <LessonItem
                  key={id}
                  row={row}
                  selected={selected.has(id)}
                  open={openId === id}
                  onToggleSelect={() => toggle(id)}
                  onToggleOpen={() => setOpenId(openId === id ? null : id)}
                />
              );
            })}
          </ul>
        </>
      )}
      <div className="saved-dock">
        <NoticeSlip notice={notice} onGone={() => setNotice(null)} />
        {picked.length > 0 && (
          <div
            className="pick-bar"
            role="region"
            aria-label="Actions for the picked lessons"
          >
            <button
              type="button"
              className="icon-btn"
              aria-label="Clear selection"
              onClick={() => setSelected(new Set())}
            >
              <SkipIcon />
            </button>
            <span className="pick-count" aria-live="polite">
              {picked.length} picked
              {hidden > 0 && <small> {hidden} not shown</small>}
            </span>
            <button
              type="button"
              className="btn primary"
              onClick={() => void copy()}
            >
              Copy prompt
            </button>
            <Menu
              up
              label="More for the picked lessons"
              items={[{ text: 'Select all shown', onClick: () => pick(rows) }]}
            />
          </div>
        )}
      </div>
    </>
  );
}
