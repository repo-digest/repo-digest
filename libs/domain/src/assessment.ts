// FR-021f: which finished assessment is waiting for the user, and what applying it changes.
import type { AssessmentsFile, Iso, SavedFile } from './files.js';
import { planVerdicts, type VerdictPlan } from './verdicts.js';

/** The workflow's own limit (assess/prepare.mjs). */
export const MAX_ASSESSED_REPOS = 10;

export type AssessmentRun = AssessmentsFile['runs'][number];

export const planRun = (run: AssessmentRun, saved: SavedFile): VerdictPlan =>
  planVerdicts(
    run.verdicts.map(({ name, verdict, reason }) => ({
      name,
      verdict,
      reason,
    })),
    saved,
  );

/**
 * The oldest run that the user has neither applied nor discarded, without its verdicts on repos that a later run
 * judged again: applying those would put an old verdict over a newer one. `handledAt` is when the last handled run
 * finished. A run whose verdicts are all in the notes already is not waiting: another device applied it.
 */
export function waitingRun(
  file: AssessmentsFile | null,
  handledAt: Iso | null,
  saved: SavedFile,
): AssessmentRun | null {
  const runs = file?.runs ?? [];
  for (const [i, run] of runs.entries()) {
    if (handledAt !== null && run.finishedAt <= handledAt) continue;
    const judgedLater = new Set(
      runs.slice(i + 1).flatMap((r) => r.verdicts.map((v) => v.name)),
    );
    const open = {
      ...run,
      verdicts: run.verdicts.filter((v) => !judgedLater.has(v.name)),
    };
    const changes = Object.entries(planRun(open, saved).edits).some(
      ([id, edit]) => saved.saved[id]?.note.value !== edit.note,
    );
    if (changes) return open;
  }
  return null;
}
