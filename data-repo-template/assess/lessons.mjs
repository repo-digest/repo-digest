// The lessons of all assessments, in assessments/lessons.json. The app reads them; only check.mjs writes them.
import { existsSync, readFileSync } from 'node:fs';

const EVIDENCE = ['measured', 'observed', 'claimed'];
const EFFORT = ['low', 'medium', 'high'];
const MAX_LENGTH = 600;

export const readLessons = (path) =>
  existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : { version: 1, nextId: 1, lessons: [] };

/**
 * Add the lessons that a run found. One that repeats a known lesson becomes another source of it. A second try of a run
 * replaces what its first try found. A bad lesson is left out with a warning: it is not worth losing the verdicts for.
 * `commits` has the commit that was read, by repo name.
 */
export function addLessons(file, found, commits, runId) {
  const lessons = file.lessons.map((l) => ({
    ...l,
    sources: l.sources.filter((s) => s.runId !== runId),
  }));
  // Not the ones that this run adds: a wrong id could name one of those.
  const known = new Map(lessons.map((l) => [l.id, l]));
  let { nextId } = file;
  // A result from before lessons existed has none.
  if (!Array.isArray(found)) console.warn('the result has no lessons');
  for (const item of Array.isArray(found) ? found : []) {
    const [text, use, detail] = [item.text, item.use, item.detail].map(oneLine);
    const commit = commits.get(item.repo);
    if (
      !text ||
      !use ||
      !detail ||
      !commit ||
      !EVIDENCE.includes(item.evidence) ||
      !EFFORT.includes(item.effort)
    ) {
      console.warn(`left out a bad lesson: ${JSON.stringify(item)}`);
      continue;
    }
    const source = {
      runId,
      repo: item.repo,
      commit,
      evidence: item.evidence,
      detail,
    };
    const repeated = known.get(item.repeats);
    if (repeated) {
      repeated.sources.push(source);
      // Oldest first, also after a second try of an older run.
      repeated.sources.sort((a, b) => Number(a.runId) - Number(b.runId));
    } else {
      if (item.repeats)
        console.warn(`${item.repeats} is not a known lesson: added as new`);
      const id = `L${nextId++}`;
      lessons.push({ id, text, use, effort: item.effort, sources: [source] });
    }
  }
  return {
    version: 1,
    nextId,
    lessons: lessons.filter((l) => l.sources.length > 0),
  };
}

/** Empty when it is missing or too long. */
function oneLine(text) {
  const line = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > MAX_LENGTH ? '' : line;
}
