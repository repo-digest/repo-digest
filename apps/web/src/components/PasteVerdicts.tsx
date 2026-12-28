// T043a / FR-021d: paste the verdict table from an evaluation chat, preview what it matched, then
// apply each verdict to its saved repo (note verdict line, reviewed, and dropped for Skip).
import { useState } from 'react';
import { parseVerdicts, planVerdicts } from '@repo-digest/domain';
import { editSavedRepos } from '../data/actions';
import { useAppState } from '../data/store';
import { applyLabel, VerdictRows } from './VerdictRows';

export function PasteVerdicts({
  onClose,
}: {
  onClose: (applied: number | null) => void;
}) {
  const saved = useAppState((s) => s.saved);
  const [text, setText] = useState('');
  const plan = planVerdicts(parseVerdicts(text), saved);
  const count = plan.matched.length;

  return (
    <section className="verdicts" aria-label="Paste verdicts">
      <label className="verdicts-label">
        Paste the chat&apos;s reply. Its verdict table (name, verdict, reason)
        fills in each repo&apos;s note, marks it reviewed, and drops the ones to
        skip.
        <textarea
          value={text}
          rows={5}
          autoFocus
          placeholder="| name | verdict | reason |"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose(null);
          }}
        />
      </label>
      {text.trim() !== '' && count === 0 && plan.unknown.length === 0 && (
        <p className="verdicts-hint">
          No verdict table found. Paste a table with name, verdict and reason
          columns.
        </p>
      )}
      <VerdictRows plan={plan} />
      <div className="verdicts-actions">
        <button type="button" className="btn" onClick={() => onClose(null)}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={count === 0}
          onClick={() => {
            editSavedRepos(plan.edits);
            onClose(count);
          }}
        >
          {applyLabel(count)}
        </button>
      </div>
    </section>
  );
}
