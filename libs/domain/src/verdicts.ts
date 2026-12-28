// FR-021d: read the verdict table an evaluation chat returns (FR-021c) and turn it into saved-repo edits.
import type { SavedFile } from './files.js';
import { cells, isRule, plain } from './markdown-table.js';
import type { SavedEdit } from './saved-edit.js';

export type Verdict = 'Adopt' | 'Trial' | 'Watch' | 'Skip';
export const VERDICTS: readonly Verdict[] = ['Adopt', 'Trial', 'Watch', 'Skip'];

export interface ParsedVerdict {
  /** owner/name as written in the table. */
  name: string;
  verdict: Verdict;
  /** One line, without Markdown emphasis. Empty when the table has no reason. */
  reason: string;
}

const NAME = /(?:github\.com\/)?([\w.-]+\/[\w.-]+)/i;
export const VERDICT_LINE = /^verdict:\s*(adopt|trial|watch|skip)\b/i;

function toVerdict(cell: string): Verdict | null {
  // A cell may carry decoration, e.g. "✅ **Adopt**" or "Trial (medium)".
  const word = plain(cell).match(/\b(adopt|trial|watch|skip)\b/i)?.[1];
  if (!word) return null;
  return VERDICTS.find((v) => v.toLowerCase() === word.toLowerCase()) ?? null;
}

function toName(cell: string): string | null {
  // Raw cell first, so a link's URL still yields owner/name when its text is just the name.
  // A name holds no * or ~, so what is left of them is emphasis on a part of it: acme/**rocket**.
  const match =
    plain(cell).replace(/[*~]/g, '').match(NAME) ?? cell.match(NAME);
  return match?.[1]?.replace(/\.git$/, '') ?? null;
}

/**
 * Every Markdown table row naming a repo and a verdict. Columns are found by header
 * (name/repo, verdict, reason/why) when there is one, otherwise by content.
 * A repo listed twice keeps its last row.
 */
export function parseVerdicts(text: string): ParsedVerdict[] {
  const found = new Map<string, ParsedVerdict>();
  let columns: { name: number; verdict: number; reason: number } | null = null;
  for (const line of text.split(/\r?\n/)) {
    const row = cells(line);
    if (!row) {
      columns = null; // a table ended
      continue;
    }
    if (row.length < 2 || isRule(row)) continue;
    const headers = row.map((c) => plain(c).toLowerCase());
    const verdictCol = headers.findIndex((h) => /^verdict\b/.test(h));
    if (verdictCol >= 0) {
      columns = {
        verdict: verdictCol,
        name: headers.findIndex((h) =>
          /^(name|repo|repository|project)\b/.test(h),
        ),
        reason: headers.findIndex((h) =>
          /^(reason|why|rationale|summary)\b/.test(h),
        ),
      };
      continue;
    }
    const verdictAt =
      columns && columns.verdict < row.length
        ? columns.verdict
        : row.findIndex((c) => toVerdict(c) !== null);
    const verdict = verdictAt >= 0 ? toVerdict(row[verdictAt] ?? '') : null;
    if (!verdict) continue;
    const nameAt =
      columns && columns.name >= 0
        ? columns.name
        : row.findIndex((c, i) => i !== verdictAt && toName(c) !== null);
    const name = nameAt >= 0 ? toName(row[nameAt] ?? '') : null;
    if (!name) continue;
    let reason = '';
    if (columns && columns.reason >= 0)
      reason = plain(row[columns.reason] ?? '');
    else
      for (const [i, c] of row.entries())
        if (i !== verdictAt && i !== nameAt && plain(c).length > reason.length)
          reason = plain(c);
    found.delete(name.toLowerCase()); // so that it takes the place of its last row
    found.set(name.toLowerCase(), { name, verdict, reason });
  }
  return [...found.values()];
}

/** The note's verdict line, replacing an earlier one and keeping the rest of the note. */
export function withVerdictNote(
  note: string,
  verdict: Verdict,
  reason: string,
): string {
  const line = reason
    ? `Verdict: ${verdict} - ${reason}`
    : `Verdict: ${verdict}`;
  const rest = note
    .split('\n')
    .filter((l) => !VERDICT_LINE.test(l.trim()))
    .join('\n')
    .trim();
  return rest ? `${line}\n${rest}` : line;
}

export interface VerdictPlan {
  /** Rows that name a saved repo, keyed for display, in table order. */
  matched: (ParsedVerdict & { repoId: number })[];
  /** Names in the table that are not in the saved list. */
  unknown: string[];
  /** Ready for editSaved(): verdict note line, reviewed, and dropped for Skip. */
  edits: Record<string, SavedEdit>;
}

export function planVerdicts(
  verdicts: readonly ParsedVerdict[],
  saved: SavedFile,
): VerdictPlan {
  const byName = new Map<string, number>();
  for (const entry of Object.values(saved.saved))
    if (!entry.removed.value)
      byName.set(entry.repo.nameWithOwner.toLowerCase(), entry.repo.id);
  const plan: VerdictPlan = { matched: [], unknown: [], edits: {} };
  for (const v of verdicts) {
    const repoId = byName.get(v.name.toLowerCase());
    const entry =
      repoId === undefined ? undefined : saved.saved[String(repoId)];
    if (repoId === undefined || !entry) {
      plan.unknown.push(v.name);
      continue;
    }
    plan.matched.push({ ...v, name: entry.repo.nameWithOwner, repoId });
    plan.edits[String(repoId)] = {
      note: withVerdictNote(entry.note.value, v.verdict, v.reason),
      reviewed: true,
      ...(v.verdict === 'Skip' ? { status: 'dropped' as const } : {}),
    };
  }
  return plan;
}
