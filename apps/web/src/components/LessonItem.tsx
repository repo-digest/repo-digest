// FR-021l: one lesson. The short card shows the lesson, its evidence and its result in the chosen project, or in each
// project. Opened, it lists every result, which the user can set by hand, and shows where the lesson comes from.
import { useId } from 'react';
import {
  EVERYWHERE,
  LESSON_RESULT_LABELS,
  LESSON_RESULTS,
  projectLabel,
  repoReportPath,
  type LessonResult,
  type LessonRow,
} from '@repo-digest/domain';
import { editLessonOutcomes } from '../data/actions';
import { dataRepoUrl } from './Assessment';
import { ChevronIcon } from './Icons';

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** A wax seal, like the one of a verdict. */
export const ResultSeal = ({ result }: { result: LessonResult }) => (
  <span className={`seal ${result}`}>{LESSON_RESULT_LABELS[result]}</span>
);

export function LessonItem({
  row,
  project,
  projects,
  selected,
  open,
  onToggleSelect,
  onToggleOpen,
}: {
  row: LessonRow;
  /** The chosen one, or null for all of them. */
  project: string | null;
  projects: readonly string[];
  selected: boolean;
  open: boolean;
  onToggleSelect: () => void;
  onToggleOpen: () => void;
}) {
  const { lesson, results, shown, evidence, repos } = row;
  const detailsId = useId();
  return (
    <li
      className={`saved-item lesson${open ? ' open' : ''}${selected ? ' selected' : ''}`}
    >
      <label className="saved-check">
        <input
          type="checkbox"
          aria-label={`Select ${lesson.id}`}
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
        <span className="lesson-text">{lesson.text}</span>
        <span className="saved-desc">From {repos.join(', ')}</span>
        {project === null && results.length > 0 && (
          <span className="lesson-results">
            {results.map((r) => (
              <span key={r.project}>
                {projectLabel(r.project, projects)}{' '}
                <ResultSeal result={r.outcome.result} />
              </span>
            ))}
          </span>
        )}
        <span className="saved-marks">
          {shown && <ResultSeal result={shown.outcome.result} />}
          {shown?.project === EVERYWHERE && <span>Everywhere</span>}
          <span className="saved-status">{capital(evidence)}</span>
          <span>{capital(lesson.effort)} effort</span>
          <span className="lesson-id">{lesson.id}</span>
        </span>
        <ChevronIcon />
      </button>
      {open && (
        <div id={detailsId} className="saved-details">
          <Results row={row} project={project} projects={projects} />
          <p className="lesson-use">
            <b>Possible use:</b> {lesson.use}
          </p>
          <ul className="lesson-sources" aria-label={`Sources of ${lesson.id}`}>
            {lesson.sources.map((s) => (
              <li key={`${s.runId} ${s.repo} ${s.detail}`}>
                <b>{s.repo}</b> ({s.evidence}): {s.detail}
                <span className="lesson-links">
                  <a
                    className="link-btn"
                    href={`https://github.com/${s.repo}/tree/${s.commit}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={`Code of ${s.repo} that was read`}
                  >
                    Code
                  </a>
                  <a
                    className="link-btn"
                    href={dataRepoUrl(repoReportPath(s.runId, s.repo))}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Assessment of ${s.repo}`}
                  >
                    Assessment
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/** The chosen project, then every other one with a result, then all of them together. */
function Results({
  row: { lesson, results },
  project,
  projects,
}: {
  row: LessonRow;
  project: string | null;
  projects: readonly string[];
}) {
  const names = new Set([
    ...(project === null ? [] : [project]),
    ...results.map((r) => r.project),
  ]);
  names.delete(EVERYWHERE);
  const shared = results.some((r) => r.project === EVERYWHERE);
  return (
    <ul className="lesson-outcomes" aria-label={`Results of ${lesson.id}`}>
      {[...names, EVERYWHERE].map((name) => {
        const outcome = results.find((r) => r.project === name)?.outcome;
        return (
          <li key={name}>
            <label>
              <span>{projectLabel(name, projects)}</span>
              <select
                aria-label={`Result of ${lesson.id} ${name === EVERYWHERE ? 'everywhere' : `in ${name}`}`}
                className="status-select"
                value={outcome?.result ?? ''}
                onChange={(e) => {
                  const result = LESSON_RESULTS.find(
                    (r) => r === e.target.value,
                  );
                  editLessonOutcomes([
                    {
                      id: lesson.id,
                      project: name,
                      outcome: result ? { result, reason: '' } : null,
                    },
                  ]);
                }}
              >
                <option value="">
                  {shared && name !== EVERYWHERE
                    ? 'Same as everywhere'
                    : 'Not verified'}
                </option>
                {LESSON_RESULTS.map((r) => (
                  <option key={r} value={r}>
                    {LESSON_RESULT_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
            {outcome?.reason && <p className="saved-note">{outcome.reason}</p>}
          </li>
        );
      })}
    </ul>
  );
}
