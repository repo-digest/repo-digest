// FR-021l: one lesson. The short card shows the lesson, its evidence and its result. Opened, it shows where the lesson
// comes from and lets the user set the result by hand.
import { useId } from 'react';
import {
  LESSON_RESULT_LABELS,
  LESSON_RESULTS,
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
  selected,
  open,
  onToggleSelect,
  onToggleOpen,
}: {
  row: LessonRow;
  selected: boolean;
  open: boolean;
  onToggleSelect: () => void;
  onToggleOpen: () => void;
}) {
  const { lesson, outcome, evidence, repos } = row;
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
        <span className="saved-desc">{repos.join(', ')}</span>
        <span className="saved-marks">
          {outcome && <ResultSeal result={outcome.result} />}
          <span className="saved-status">{capital(evidence)}</span>
          <span>{capital(lesson.effort)} effort</span>
          <span className="lesson-id">{lesson.id}</span>
        </span>
        <ChevronIcon />
      </button>
      {open && (
        <div id={detailsId} className="saved-details">
          {outcome?.reason && <p className="saved-note">{outcome.reason}</p>}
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
          <div className="saved-controls">
            <label>
              Result
              <select
                aria-label={`Result of ${lesson.id}`}
                className="status-select"
                value={outcome?.result ?? ''}
                onChange={(e) => {
                  const result = LESSON_RESULTS.find(
                    (r) => r === e.target.value,
                  );
                  editLessonOutcomes({
                    [lesson.id]: result ? { result, reason: '' } : null,
                  });
                }}
              >
                <option value="">Not verified</option>
                {LESSON_RESULTS.map((r) => (
                  <option key={r} value={r}>
                    {LESSON_RESULT_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </li>
  );
}
