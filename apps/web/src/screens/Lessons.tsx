// FR-021l-o: the lessons of all assessments in one list, for one project or for all. The user picks some, copies one prompt that verifies them in
// Claude Code, and pastes the results back.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  LESSON_RESULT_LABELS,
  LESSON_RESULTS,
  lessonProjects,
  lessonPrompt,
  lessonRows,
  matchesLesson,
  projectLabel,
  toProject,
  triedProjects,
  type LessonResult,
  type LessonRow,
} from '@repo-digest/domain';
import { SkipIcon } from '../components/Icons';
import { LessonItem } from '../components/LessonItem';
import { Menu } from '../components/Menu';
import { NoticeSlip, type Notice } from '../components/NoticeSlip';
import { PasteLessonResults } from '../components/PasteLessonResults';
import { ProjectSwitcher } from '../components/ProjectSwitcher';
import { SearchBox } from '../components/SearchBox';
import { setLessonProject } from '../data/actions';
import { useAppState } from '../data/store';
import { plural } from '../plural';
import { lines } from '../receptionist/lines';
import { say } from '../receptionist/store';

// One project has one result per lesson. All projects together can have several, so there the results are not tabs.
type Filter = 'open' | LessonResult | 'tried' | 'mixed';
const IN_PROJECT: readonly Filter[] = ['open', ...LESSON_RESULTS];
const IN_ALL: readonly Filter[] = ['open', 'tried', 'mixed'];

function has(row: LessonRow, f: Filter): boolean {
  if (f === 'open') return !row.tried;
  if (f === 'tried') return row.tried;
  if (f === 'mixed') return row.mixed;
  return row.shown?.outcome.result === f;
}

export function Lessons() {
  const file = useAppState((s) => s.lessons);
  const outcomes = useAppState((s) => s.lessonResults);
  // Like the status filter of the saved list: in the URL, so it survives a reload and the back button.
  const [params, setParams] = useSearchParams();
  const chosen = useAppState((s) => s.lessonProject);
  const listed = lessonProjects(outcomes);
  // Another device can have spelled it differently.
  const project = chosen === null ? null : toProject(chosen, listed);
  // Another device can have removed it.
  const projects =
    project === null || listed.includes(project)
      ? listed
      : [project, ...listed];
  const filters = project === null ? IN_ALL : IN_PROJECT;
  const filter = filters.find((f) => f === params.get('result')) ?? null;
  const label = (f: Filter) => {
    if (f === 'open') return project === null ? 'Not tried' : 'To verify';
    if (f === 'tried') return 'Tried';
    if (f === 'mixed') return 'Mixed results';
    return LESSON_RESULT_LABELS[f];
  };
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const greeted = useRef(false);

  const all = lessonRows(file, outcomes, project);
  const found = all.filter((r) => matchesLesson(r, search));
  const rows = filter ? found.filter((r) => has(r, filter)) : found;
  // Picks outlive the search and the filter, as in the saved list.
  const picked = all.filter((r) => selected.has(r.lesson.id));
  const hidden = picked.filter((r) => !rows.includes(r)).length;
  const untried = rows.filter((r) => !r.tried);

  const open = all.filter((r) => !r.tried).length;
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
      await navigator.clipboard.writeText(lessonPrompt(picked, project));
      setNotice({
        text: `Copied a prompt for ${plural(picked.length, 'lesson')}. Paste it into Claude Code in ${project === null ? 'your project' : projectLabel(project, projects)}.`,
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
          project={project}
          projects={projects}
          onClose={(applied) => {
            setPasting(false);
            if (applied === null) return;
            // From one project to the other, so that the new results are on the screen.
            if (project !== null && applied.project !== null)
              setLessonProject(applied.project);
            setNotice({ text: `Applied ${plural(applied.count, 'result')}.` });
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
          <ProjectSwitcher
            project={project}
            projects={projects}
            tried={triedProjects(outcomes)}
            onChange={() => setNotice(null)}
          />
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
            {[null, ...filters].map((f) => {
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
            {untried.length > 0 && (
              <>
                <span>
                  {untried.length} {label('open').toLowerCase()}
                </span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => pick(untried.slice(0, 3))}
                >
                  {untried.length > 3 ? 'Select the top 3' : 'Select them'}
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
                  project={project}
                  projects={projects}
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
