// FR-021n: paste the results table of a lesson verification, look at what it matched, then apply it.
import { useState } from 'react';
import { parseLessonResults, planLessonResults } from '@repo-digest/domain';
import { editLessonOutcomes } from '../data/actions';
import { useAppState } from '../data/store';
import { plural } from '../plural';
import { ResultSeal } from './LessonItem';
import { Sheet } from './Sheet';

export function PasteLessonResults({
  onClose,
}: {
  onClose: (applied: number | null) => void;
}) {
  const lessons = useAppState((s) => s.lessons);
  const [text, setText] = useState('');
  const { matched, unknown } = planLessonResults(
    parseLessonResults(text),
    lessons,
  );
  const count = matched.length;

  return (
    <Sheet title="Paste results" onClose={() => onClose(null)}>
      <label className="verdicts-label">
        Paste the reply of the verification. Its table (lesson, result, reason)
        sets the result of each lesson.
        <textarea
          value={text}
          rows={5}
          autoFocus
          placeholder="| lesson | result | reason |"
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {text.trim() !== '' && count === 0 && unknown.length === 0 && (
        <p className="verdicts-hint">
          No results table found. Paste a table with lesson, result and reason
          columns.
        </p>
      )}
      {count > 0 && (
        <ul className="verdicts-list" aria-label="Matched results">
          {matched.map((m) => (
            <li key={m.id}>
              <span className="verdicts-name">{m.text}</span>
              <ResultSeal result={m.result} />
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
          disabled={count === 0}
          onClick={() => {
            editLessonOutcomes(
              Object.fromEntries(
                matched.map(({ id, result, reason }) => [
                  id,
                  { result, reason },
                ]),
              ),
            );
            onClose(count);
          }}
        >
          {count === 0 ? 'Apply results' : `Apply ${plural(count, 'result')}`}
        </button>
      </div>
    </Sheet>
  );
}
