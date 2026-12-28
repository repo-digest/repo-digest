import type { VerdictPlan } from '@repo-digest/domain';
import { plural } from '../plural';

export const applyLabel = (n: number) =>
  n === 0 ? 'Apply verdicts' : `Apply ${plural(n, 'verdict')}`;

/** What applying the plan changes: each matched repo with its verdict, then the names that match nothing. */
export function VerdictRows({ plan }: { plan: VerdictPlan }) {
  return (
    <>
      {plan.matched.length > 0 && (
        <ul className="verdicts-list" aria-label="Matched verdicts">
          {plan.matched.map((m) => (
            <li key={m.repoId}>
              <span className="verdicts-name">{m.name}</span>
              <span className={`verdict ${m.verdict.toLowerCase()}`}>
                {m.verdict}
              </span>
              {m.reason && <span className="verdicts-reason">{m.reason}</span>}
            </li>
          ))}
        </ul>
      )}
      {plan.unknown.length > 0 && (
        <p className="verdicts-hint">
          Not in your saved list: {plan.unknown.join(', ')}
        </p>
      )}
    </>
  );
}
