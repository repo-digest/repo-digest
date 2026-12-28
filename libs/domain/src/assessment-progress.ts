// FR-021i: how far a running assessment is. GitHub reports its steps; the time inside a step is an estimate.
import type { Iso } from './files.js';

/** The parts of GitHub's "list jobs for a workflow run" answer that are read. */
export interface RunJob {
  name: string;
  status: string;
  conclusion?: string | null;
  started_at?: Iso | null;
  completed_at?: Iso | null;
  steps?: { name: string; status: string; started_at?: Iso | null }[];
}

export type StageName = 'queued' | 'preparing' | 'reading' | 'saving';

export interface AssessmentStage {
  name: StageName;
  /** When the stage began, by GitHub's clock. Null when that is not known. */
  since: Iso | null;
}

export interface AssessmentProgress {
  /** 2 to 99: only the verdicts themselves mean that it is done. */
  percent: number;
  text: string;
}

/** The names in assess.yml: the job and the step in which Claude reads the repos. */
const ASSESS_JOB = 'assess';
const ASSESS_STEP = 'Assess';

const ORDER: readonly StageName[] = [
  'queued',
  'preparing',
  'reading',
  'saving',
];

const TEXT: Record<StageName, string> = {
  queued: 'Waiting for GitHub to start.',
  preparing: 'Getting the code ready.',
  reading: 'Claude is reading the code.',
  saving: 'Saving the verdicts.',
};

/** Usual seconds per stage, measured on real runs. Claude reads the repos of one run in one go. */
const usualSeconds = (stage: StageName, repos: number): number =>
  ({ queued: 10, preparing: 20, reading: 80 + 40 * repos, saving: 20 })[stage];

export function assessmentStage(jobs: readonly RunJob[]): AssessmentStage {
  const job = jobs.find((j) => j.name === ASSESS_JOB);
  // A job that waits for a machine can have a `started_at` already.
  const begun = job?.status === 'in_progress' || job?.status === 'completed';
  if (!begun || !job.started_at) return { name: 'queued', since: null };
  if (job.conclusion === 'success')
    return { name: 'saving', since: job.completed_at ?? null };
  const step = job.steps?.find((s) => s.name === ASSESS_STEP);
  if (
    step?.started_at &&
    (step.status === 'in_progress' || step.status === 'completed')
  )
    return { name: 'reading', since: step.started_at };
  return { name: 'preparing', since: job.started_at };
}

/** A null stage means that GitHub was not asked yet. */
export function assessmentProgress(
  stage: AssessmentStage | null,
  repos: number,
  now: Iso,
): AssessmentProgress {
  const name = stage?.name ?? 'queued';
  const at = ORDER.indexOf(name);
  const sum = (stages: readonly StageName[]) =>
    stages.reduce((n, s) => n + usualSeconds(s, repos), 0);
  const usual = usualSeconds(name, repos);
  // Never negative: this device's clock can be behind GitHub's.
  const spent = stage?.since
    ? Math.max(
        0,
        Math.floor((Date.parse(now) - Date.parse(stage.since)) / 1000),
      )
    : 0;
  // Up to 90% of the stage in its usual time, then ever slower, so the bar never stops or runs ahead.
  const part =
    spent <= usual ? (0.9 * spent) / usual : 0.99 - (0.09 * usual) / spent;
  const percent = Math.floor(
    (100 * (sum(ORDER.slice(0, at)) + part * usual)) / sum(ORDER),
  );
  const left = Math.max(0, usual - spent) + sum(ORDER.slice(at + 1));
  const time =
    name === 'queued'
      ? '' // Nobody knows: another run can be in front.
      : name === 'saving'
        ? ' Almost done.'
        : spent > 1.5 * usual
          ? ' This takes longer than usual.'
          : left >= 90
            ? ` About ${Math.floor((left + 30) / 60)} min left.`
            : ' About a minute left.';
  return {
    percent: Math.min(99, Math.max(2, percent)),
    text: `${TEXT[name]}${time}`,
  };
}
