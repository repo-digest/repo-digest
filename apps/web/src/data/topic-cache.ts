// GitHub search allows ~30 requests a minute, so what we learn about topics is kept between visits.
const KEY = 'repo-digest:topic-exists:v1';
const DAY_MS = 86_400_000;
const TTL_FOUND_MS = 30 * DAY_MS;
const TTL_MISSING_MS = DAY_MS; // a new topic can appear, so "missing" is rechecked sooner

type Entry = { exists: boolean; at: number };

function read(): Record<string, Entry> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<
      string,
      Entry
    >;
  } catch {
    return {};
  }
}

export function getTopicExists(
  tag: string,
  now = Date.now(),
): boolean | undefined {
  const entry = read()[tag];
  if (!entry) return undefined;
  const ttl = entry.exists ? TTL_FOUND_MS : TTL_MISSING_MS;
  return now - entry.at < ttl ? entry.exists : undefined;
}

export function setTopicExists(
  tag: string,
  exists: boolean,
  now = Date.now(),
): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...read(), [tag]: { exists, at: now } }),
    );
  } catch {
    // storage full or unavailable: the check just repeats next time
  }
}
