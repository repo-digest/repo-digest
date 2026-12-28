// FR-021f: which finished assessment is waiting for the user, and what applying it changes.
import type { AssessmentsFile, Iso, SavedFile } from './files.js';
import { planVerdicts, type VerdictPlan } from './verdicts.js';

/** The workflow's own limit (assess/prepare.mjs). */
export const MAX_ASSESSED_REPOS = 10;

export type AssessmentRun = AssessmentsFile['runs'][number];

/** One attempt of a run: a run repeated on GitHub keeps its id, and its new verdicts wait again. */
export const runKey = (run: AssessmentRun): string =>
  `${run.id}@${run.finishedAt}`;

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
 * The newest run that the user has neither applied nor discarded, so the answer to the last request comes first.
 * It leaves out verdicts on repos that a later run judged again: applying those would put an old verdict over a
 * newer one. `handled` has the `runKey` of each run handled on this device, and every run up to `handledAt` counts as handled too.
 * A run whose verdicts are all in the notes already is not waiting: another device applied it.
 */
export function waitingRun(
  file: AssessmentsFile | null,
  handledAt: Iso | null,
  handled: readonly string[],
  saved: SavedFile,
): AssessmentRun | null {
  const judgedLater = new Set<string>();
  for (const run of [...(file?.runs ?? [])].reverse()) {
    const open = {
      ...run,
      verdicts: run.verdicts.filter(
        (v) => !judgedLater.has(v.name.toLowerCase()),
      ),
    };
    for (const v of run.verdicts) judgedLater.add(v.name.toLowerCase());
    if (handled.includes(runKey(run))) continue;
    if (handledAt !== null && run.finishedAt <= handledAt) continue;
    const changes = Object.entries(planRun(open, saved).edits).some(
      ([id, edit]) => saved.saved[id]?.note.value !== edit.note,
    );
    if (changes) return open;
  }
  return null;
}
