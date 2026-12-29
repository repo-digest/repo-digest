// Shared fixtures: the Android app's Kotlin port of these rules (apps/android/domain) runs the same files.
// This side is the reference: run with UPDATE_FIXTURES=1 to record what the TypeScript produces.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addSaved,
  lastRunOf,
  lessonProjects,
  lessonPrompt,
  lessonResultProject,
  listLessonProject,
  lessonRows,
  matchesLesson,
  matchesSearch,
  matchTags,
  mergeLessonOutcomes,
  parseLessonResults,
  parseRepoUrl,
  parseVerdicts,
  planLessonResults,
  planVerdicts,
  projectLabel,
  repoReportPath,
  setLessonOutcomes,
  stableStringify,
  starGain,
  starTrend,
  toProject,
  verdictOf,
  waitingRun,
  assessmentProgress,
  assessmentStage,
  type RunJob,
  withVerdictNote,
  type AssessmentRun,
  type LessonEdit,
  type LessonOutcomesFile,
  type LessonsFile,
  type Repository,
  type SavedFile,
  type SavedState,
  type Verdict,
} from '../src/index.js';
import { pickVariant } from '../src/seeded.js';

interface Fixture {
  cases: { input: never; expected: unknown }[];
}

const DIR = join(import.meta.dirname, '..', 'fixtures');
const update = process.env['UPDATE_FIXTURES'] === '1';

function savedOf(names: string[]): SavedFile {
  const saved: SavedFile['saved'] = {};
  names.forEach((name, i) => {
    const id = i + 1;
    const repo: Repository = {
      id,
      nodeId: `N${id}`,
      nameWithOwner: name,
      description: null,
      primaryLanguage: null,
      topics: [],
      dependencies: [],
      isArchived: false,
      stars: 10,
    };
    const at = '2026-12-15T00:00:00.000Z';
    saved[String(id)] = {
      repo,
      savedAt: at,
      origin: 'digest',
      note: { value: '', updatedAt: at },
      status: { value: 'to-try', updatedAt: at },
      removed: { value: false, updatedAt: at },
    };
  });
  return { version: 1, saved };
}

const RULES: Record<string, (input: never) => unknown> = {
  'stable-stringify': (input: unknown) => stableStringify(input),
  verdicts: (input: { text: string; saved: string[] }) => {
    const plan = planVerdicts(parseVerdicts(input.text), savedOf(input.saved));
    return { matched: plan.matched, unknown: plan.unknown, edits: plan.edits };
  },
  'verdict-note': (input: { note: string; verdict: Verdict; reason: string }) =>
    withVerdictNote(input.note, input.verdict, input.reason),
  'star-gain': (input: {
    history: { date: string; stars: number }[];
    today: string;
    starsToday: number;
  }) => starGain(input.history, input.today, input.starsToday),
  'star-trend': (input: {
    history: { date: string; stars: number }[] | null;
    starsAtSave: number;
  }) => starTrend(input.history ?? undefined, input.starsAtSave),
  'match-tags': (input: {
    repo: Pick<Repository, 'topics' | 'primaryLanguage' | 'dependencies'>;
    tags: string[];
  }) => matchTags(input.repo, input.tags),
  'repo-url': (input: { text: string }) => parseRepoUrl(input.text),
  'saved-add': (input: { state: SavedState; repo: Repository; now: string }) =>
    addSaved(input.state, input.repo, input.now),
  'waiting-run': (input: {
    runs: AssessmentRun[];
    handledAt: string | null;
    handled: string[];
    saved: string[];
    notes: Record<string, string>;
  }) => {
    const saved = savedOf(input.saved);
    for (const [id, value] of Object.entries(input.notes)) {
      const entry = saved.saved[id];
      if (entry) entry.note = { ...entry.note, value };
    }
    return waitingRun(
      { version: 1, runs: input.runs },
      input.handledAt,
      input.handled,
      saved,
    );
  },
  'assessment-progress': (input: {
    jobs: RunJob[] | null;
    repos: number;
    now: string;
  }) => {
    const stage = input.jobs && assessmentStage(input.jobs);
    return { stage, ...assessmentProgress(stage, input.repos, input.now) };
  },
  'saved-view': (input: {
    name: string;
    description: string | null;
    note: string;
    search: string;
    runs: AssessmentRun[];
  }) => {
    const entry = savedOf([input.name]).saved['1'];
    if (!entry) throw new Error('no entry');
    entry.repo.description = input.description;
    entry.note.value = input.note;
    const run = lastRunOf({ version: 1, runs: input.runs }, input.name);
    return {
      matches: matchesSearch(entry, input.search),
      verdict: verdictOf(input.note),
      report: run && repoReportPath(run.id, input.name),
    };
  },
  lessons: (input: {
    file: LessonsFile;
    outcomes: LessonOutcomesFile;
    project: string | null;
    search: string;
  }) => {
    const rows = lessonRows(input.file, input.outcomes, input.project);
    const projects = lessonProjects(input.outcomes);
    return {
      projects,
      labels: [...projects, '*', 'other/new'].map((p) =>
        projectLabel(p, projects),
      ),
      rows: rows.map((r) => ({
        id: r.lesson.id,
        results: r.results,
        shown: r.shown,
        tried: r.tried,
        mixed: r.mixed,
        evidence: r.evidence,
        repos: r.repos,
        matches: matchesLesson(r, input.search),
      })),
      prompt: lessonPrompt(rows, input.project),
    };
  },
  'lesson-results': (input: {
    text: string;
    file: LessonsFile;
    known: string[];
    typed: string | null;
  }) => {
    const { text, file, known, typed } = input;
    const results = parseLessonResults(text);
    const project =
      typed === null
        ? lessonResultProject(results, known)
        : toProject(typed, known);
    return { project, ...planLessonResults(results, file, known, project) };
  },
  'lesson-outcomes': (input: {
    file: LessonOutcomesFile;
    edits: LessonEdit[];
    now: string;
    other: LessonOutcomesFile;
    list: { project: string; listed: boolean } | null;
  }) => {
    const { file, list, now } = input;
    const edited = list
      ? listLessonProject(file, list.project, list.listed, now)
      : setLessonOutcomes(file, input.edits, now);
    const merged = mergeLessonOutcomes(edited ?? file, input.other);
    return {
      // Kotlin has no missing list of projects, only an empty one. The merged file always has it.
      edited: edited && { projects: {}, ...edited },
      merged,
      text: stableStringify(merged),
      projects: lessonProjects(merged),
    };
  },
  'pick-line': (input: { day: string; id: number; texts: string[] }) =>
    pickVariant(input.texts.length, input.day, input.id, input.texts[0] ?? ''),
};

describe('shared fixtures', () => {
  for (const [name, rule] of Object.entries(RULES)) {
    it(name, () => {
      const path = join(DIR, `${name}.json`);
      const fixture = JSON.parse(readFileSync(path, 'utf8')) as Fixture;
      const cases = fixture.cases.map((c) => ({
        input: c.input,
        expected: JSON.parse(JSON.stringify(rule(c.input))) as unknown,
      }));
      if (update)
        writeFileSync(path, JSON.stringify({ cases }, null, 2) + '\n');
      else
        for (const [i, c] of cases.entries())
          expect(c.expected, `${name} case ${i}`).toEqual(
            fixture.cases[i]?.expected,
          );
    });
  }
});
