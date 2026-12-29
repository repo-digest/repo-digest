// FR-021n: paste the results table of a lesson verification, look at what it matched, then apply it.
import { useId, useState } from 'react';
import {
  EVERYWHERE,
  lessonResultProject,
  parseLessonResults,
  planLessonResults,
  projectLabel,
  toProject,
} from '@repo-digest/domain';
import { editLessonOutcomes } from '../data/actions';
import { useAppState } from '../data/store';
import { plural } from '../plural';
import { ResultSeal } from './LessonItem';
import { Sheet } from './Sheet';

export function PasteLessonResults({
  project: chosen,
  projects,
  onClose,
}: {
  /** The one that the screen shows, or null for all of them. */
  project: string | null;
  projects: readonly string[];
  /** With the project that the user confirmed, if the table needed one. Null when the user cancelled. */
  onClose: (applied: { count: number; project: string | null } | null) => void;
}) {
  const lessons = useAppState((s) => s.lessons);
  const [text, setText] = useState('');
  /** Null until the user changes the name that the table or the screen gives. */
  const [typed, setTyped] = useState<string | null>(null);
  const known = useId();
  const results = parseLessonResults(text);
  const name = typed ?? lessonResultProject(results, projects) ?? chosen ?? '';
  const project = toProject(name, projects);
  const { matched, unknown, asks } = planLessonResults(
    results,
    lessons,
    projects,
    project,
  );
  const count = matched.length;
  // Two new projects can share the part of their name after the owner.
  const names = [
    ...new Set([...projects, ...matched.flatMap((m) => m.project ?? [])]),
  ].filter((n) => n !== EVERYWHERE);
  const added = names.filter((n) => !projects.includes(n));
  const ready = count > 0 && matched.every((m) => m.project !== null);

  return (
    <Sheet title="Paste results" onClose={() => onClose(null)}>
      <label className="verdicts-label">
        Paste the reply of the verification. Its table (lesson, project, result,
        reason) sets the result of each lesson.
        <textarea
          value={text}
          rows={5}
          autoFocus
          placeholder="| lesson | project | result | reason |"
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            // A corrected name belongs to the table that it corrected.
            if (
              lessonResultProject(parseLessonResults(next), projects) !==
              lessonResultProject(results, projects)
            )
              setTyped(null);
          }}
        />
      </label>
      {text.trim() !== '' && count === 0 && unknown.length === 0 && (
        <p className="verdicts-hint">
          No results table found. Paste a table with lesson, result and reason
          columns.
        </p>
      )}
      {asks && (
        <div className="verdicts-project">
          <label className="verdicts-label">
            Project
            <input
              type="text"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              list={known}
              value={name}
              placeholder="owner/name"
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <datalist id={known}>
            {projects.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <p className="verdicts-hint" aria-live="polite">
            {project === null
              ? 'Name the project that these results are for.'
              : projects.includes(project)
                ? ''
                : 'This project is new. Correct the name here if it is wrong.'}
          </p>
        </div>
      )}
      {!asks && added.length > 0 && (
        <p className="verdicts-hint">
          New: {added.join(', ')}. If a name is wrong, correct it in the table
          above.
        </p>
      )}
      {count > 0 && (
        <ul className="verdicts-list" aria-label="Matched results">
          {matched.map((m) => (
            <li key={`${m.id} ${m.project ?? ''}`}>
              <span className="verdicts-name">{m.text}</span>
              <ResultSeal result={m.result} />
              {m.project !== null && (!asks || m.project !== project) && (
                <span className="verdicts-where">
                  {projectLabel(m.project, names)}
                </span>
              )}
              {m.reason && <span className="verdicts-reason">{m.reason}</span>}
            </li>
          ))}
        </ul>
      )}
      {unknown.length > 0 && (
        <p className="verdicts-hint">
          Not in your lessons: {unknown.join(', ')}
        </p>
      )}
      <div className="verdicts-actions">
        <button type="button" className="btn" onClick={() => onClose(null)}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!ready}
          onClick={() => {
            editLessonOutcomes(
              matched.flatMap(({ id, project: target, result, reason }) =>
                target === null
                  ? []
                  : [{ id, project: target, outcome: { result, reason } }],
              ),
            );
            onClose({ count, project: asks ? project : null });
          }}
        >
          {count === 0 ? 'Apply results' : `Apply ${plural(count, 'result')}`}
        </button>
      </div>
    </Sheet>
  );
}
