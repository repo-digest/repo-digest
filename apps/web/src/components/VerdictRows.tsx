import type { Verdict, VerdictPlan } from '@repo-digest/domain';
import { plural } from '../plural';

export const applyLabel = (n: number) =>
  n === 0 ? 'Apply verdicts' : `Apply ${plural(n, 'verdict')}`;

/** A wax seal. It always says the verdict, so the color is never the only sign. */
export const Seal = ({ verdict }: { verdict: Verdict }) => (
  <span className={`seal ${verdict.toLowerCase()}`}>{verdict}</span>
);

/** What applying the plan changes: each matched repo with its verdict, then the names that match nothing. */
export function VerdictRows({
  plan,
  reportUrl,
}: {
  plan: VerdictPlan;
  /** Where to read the full assessment of a repo, if there is one. */
  reportUrl?: (name: string) => string;
}) {
  return (
    <>
      {plan.matched.length > 0 && (
        <ul className="verdicts-list" aria-label="Matched verdicts">
          {plan.matched.map((m) => (
            <li key={m.repoId}>
              <span className="verdicts-name">{m.name}</span>
              <Seal verdict={m.verdict} />
              {m.reason && <span className="verdicts-reason">{m.reason}</span>}
              {reportUrl && (
                <a
                  className="link-btn"
                  href={reportUrl(m.name)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Full assessment of ${m.name}`}
                >
                  Full assessment
                </a>
              )}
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
