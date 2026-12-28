// FR-021j-k: what the saved list derives for each repo: whether it matches the search, its verdict, and its assessment.
import type { AssessmentRun } from './assessment.js';
import { PATHS, type AssessmentsFile, type SavedEntry } from './files.js';
import { VERDICT_LINE, VERDICTS, type Verdict } from './verdicts.js';

/** Every word of the search is somewhere in the repo's name, description or note. An empty search matches all. */
export function matchesSearch(
  { repo, note }: Pick<SavedEntry, 'repo' | 'note'>,
  search: string,
): boolean {
  const text =
    `${repo.nameWithOwner}\n${repo.description ?? ''}\n${note.value}`.toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The verdict on the note's verdict line, if it has one. */
export function verdictOf(note: string): Verdict | null {
  for (const line of note.split('\n')) {
    const word = VERDICT_LINE.exec(line.trim())?.[1]?.toLowerCase();
    if (word) return VERDICTS.find((v) => v.toLowerCase() === word) ?? null;
  }
  return null;
}

/** The newest assessment that judged this repo. */
export function lastRunOf(
  file: AssessmentsFile | null,
  name: string,
): AssessmentRun | null {
  const key = name.toLowerCase();
  const judged = file?.runs.filter((run) =>
    run.verdicts.some((v) => v.name.toLowerCase() === key),
  );
  return judged?.at(-1) ?? null;
}

/**
 * The report's path in the data repo, at the repo's own heading (assess/prompt.md asks for `### owner/name`).
 * The anchor is the one that GitHub gives that heading. A report without it opens at its top.
 */
export const repoReportPath = (runId: string, name: string): string =>
  `${PATHS.report(runId)}#${name.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
