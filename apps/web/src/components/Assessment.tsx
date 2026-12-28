// FR-021f: start an assessment of the picked repos, follow it, and look at its verdicts before applying them.
import { useEffect, useState, type ReactNode } from 'react';
import {
  assessmentProgress,
  MAX_ASSESSED_REPOS,
  PATHS,
  planRun,
  repoReportPath,
  waitingRun,
  type AssessmentRun,
  type VerdictPlan,
} from '@repo-digest/domain';
import {
  assessmentHandled,
  dismissAssessmentFailure,
  editSavedRepos,
  setAssessmentRules,
} from '../data/actions';
import { DATA_REPO } from '../data/github-client';
import { askToNotify } from '../data/notify';
import { nowIso, useAppState } from '../data/store';
import { startAssessment } from '../data/sync';
import { plural } from '../plural';
import { Sheet } from './Sheet';
import { applyLabel, VerdictRows } from './VerdictRows';

/** A file in the data repo, as GitHub shows it. */
export const dataRepoUrl = (path: string) =>
  `https://github.com/${DATA_REPO}/blob/main/${path}`;

const RULES = [
  {
    key: 'work',
    label: 'Work rules',
    hint: 'A tool that breaks your work rules is marked down.',
  },
  {
    key: 'personal',
    label: 'Personal rules',
    hint: 'Your work rules are left out.',
  },
] as const;

/** The run to show: the one that waits for the user, else the latest. */
export function useAssessment(): {
  run: AssessmentRun;
  plan: VerdictPlan;
  waiting: boolean;
} | null {
  const assessments = useAppState((s) => s.assessments);
  const handledAt = useAppState((s) => s.assessmentHandledAt);
  const handled = useAppState((s) => s.assessmentsHandled);
  const saved = useAppState((s) => s.saved);
  const waiting = waitingRun(assessments, handledAt, handled, saved);
  const run = waiting ?? assessments?.runs.at(-1);
  return run
    ? { run, plan: planRun(run, saved), waiting: waiting !== null }
    : null;
}

/** FR-021i: a bar with GitHub's own steps. In between, it moves by the time that such a run usually takes. */
function Progress({ repos }: { repos: number }) {
  const stage = useAppState((s) => s.assessmentStage);
  const [now, setNow] = useState(nowIso);
  useEffect(() => {
    const timer = setInterval(() => setNow(nowIso()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { percent, text } = assessmentProgress(stage, repos, now);
  return (
    <>
      <p>Assessing {plural(repos, 'repo')}. You can leave the app.</p>
      <progress aria-label="Assessment progress" max={100} value={percent} />
      <p className="assessment-stage">{text}</p>
    </>
  );
}

/** The one line above the list: where the latest assessment stands, or else what there is left to review. */
export function AssessmentLine({
  onOpen,
  children,
}: {
  onOpen: () => void;
  /** Shown when no assessment needs the line. */
  children: ReactNode;
}) {
  const assessing = useAppState((s) => s.assessing);
  const failed = useAppState((s) => s.assessmentFailed);
  const latest = useAssessment();
  return (
    <div className="assessment-line" aria-live="polite">
      {assessing ? (
        <Progress repos={assessing.repos} />
      ) : failed ? (
        <>
          <p>The assessment failed. Nothing changed in your list.</p>
          <div className="verdicts-links">
            <a
              className="link-btn"
              href={`https://github.com/${DATA_REPO}/actions/runs/${failed.runId}`}
              target="_blank"
              rel="noreferrer"
            >
              Open the run
            </a>
            <button
              type="button"
              className="link-btn"
              onClick={dismissAssessmentFailure}
            >
              Dismiss
            </button>
          </div>
        </>
      ) : latest?.waiting ? (
        <div className="saved-line">
          <span>{plural(latest.plan.matched.length, 'verdict')} ready</span>
          <button type="button" className="link-btn" onClick={onOpen}>
            Look at them
          </button>
        </div>
      ) : (
        children
      )}
    </div>
  );
}

/** The last look before an assessment starts: how many repos, and by which rules. */
export function StartAssessment({
  repos,
  gone,
  onClose,
}: {
  repos: string[];
  /** The picked repos that are no longer on GitHub. */
  gone: string[];
  onClose: (started: boolean) => void;
}) {
  const rules = useAppState((s) => s.assessmentRules);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = repos.length;
  const blocked =
    n === 0
      ? 'Close this and select the repos to assess.'
      : n > MAX_ASSESSED_REPOS
        ? `Select ${MAX_ASSESSED_REPOS} repos at most. You have ${n}.`
        : gone.length > 0
          ? `No longer on GitHub: ${gone.join(', ')}. Unselect it first.`
          : null;

  const start = async () => {
    askToNotify();
    setBusy(true);
    setError(null);
    const problem = await startAssessment(repos, rules);
    setBusy(false);
    if (problem === null) onClose(true);
    else setError(problem);
  };

  return (
    <Sheet title="Assess repos" onClose={() => onClose(false)}>
      <p className="verdicts-label">
        Claude reads each repo&apos;s code, issues and releases, and gives a
        verdict. Each run uses your Claude subscription.
      </p>
      <fieldset className="rules" disabled={busy}>
        <legend className="visually-hidden">Judge by</legend>
        {RULES.map(({ key, label }) => (
          <label key={key}>
            <input
              type="radio"
              name="rules"
              checked={rules === key}
              onChange={() => setAssessmentRules(key)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <p className="verdicts-hint">
        {RULES.find((r) => r.key === rules)?.hint}
      </p>
      <p className="verdicts-hint problem" aria-live="polite">
        {error ?? blocked}
      </p>
      <div className="verdicts-actions">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => onClose(false)}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || blocked !== null}
          onClick={() => void start()}
        >
          {busy
            ? 'Starting…'
            : n === 0
              ? 'Assess'
              : `Assess ${plural(n, 'repo')}`}
        </button>
      </div>
    </Sheet>
  );
}

/** A finished run. While it waits it can be applied or discarded; afterwards it only offers its report and prompt. */
export function AssessedVerdicts({
  onClose,
}: {
  onClose: (notice: string | null) => void;
}) {
  // The run that was opened: one that finishes meanwhile must not take its place under the user's finger.
  const [opened] = useState(useAssessment());
  const saved = useAppState((s) => s.saved);
  const [copied, setCopied] = useState<string | null>(null);
  if (!opened) return null;
  const { run, waiting } = opened;
  const plan = planRun(run, saved);
  const count = plural(plan.matched.length, 'verdict');

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(run.handoff);
      setCopied('Copied. Paste it into Claude Code.');
    } catch {
      setCopied('Could not copy. Allow clipboard access and try again.');
    }
  };

  return (
    <Sheet
      title={waiting ? `${count} ready` : 'Last assessment'}
      onClose={() => onClose(null)}
    >
      <p className="verdicts-label">
        Assessed{' '}
        {new Date(run.finishedAt).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}{' '}
        by your {run.rules} rules.
        {waiting &&
          " Applying writes each verdict in the repo's note, marks it reviewed, and drops the ones to skip."}
      </p>
      <VerdictRows
        plan={plan}
        reportUrl={(name) => dataRepoUrl(repoReportPath(run.id, name))}
      />
      <div className="verdicts-links">
        <a
          className="link-btn"
          href={dataRepoUrl(PATHS.report(run.id))}
          target="_blank"
          rel="noreferrer"
        >
          Whole report
        </a>
        {run.handoff && (
          <button
            type="button"
            className="link-btn"
            onClick={() => void copyPrompt()}
          >
            Copy verification prompt
          </button>
        )}
        {waiting && (
          <button
            type="button"
            className="link-btn danger"
            onClick={() => {
              assessmentHandled(run);
              onClose(`Discarded ${count}.`);
            }}
          >
            Discard
          </button>
        )}
      </div>
      <p className="verdicts-hint" aria-live="polite">
        {copied}
      </p>
      <div className="verdicts-actions">
        <button type="button" className="btn" onClick={() => onClose(null)}>
          {waiting ? 'Later' : 'Close'}
        </button>
        {waiting && (
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              editSavedRepos(plan.edits);
              assessmentHandled(run);
              onClose(`Applied ${count}.`);
            }}
          >
            {applyLabel(plan.matched.length)}
          </button>
        )}
      </div>
    </Sheet>
  );
}
