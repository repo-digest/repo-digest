// R9: lowercase, spaces/underscores → "-".
export function normalise(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
}

/** Keys a dependency can match: its full name, plus the scope of a scoped package (@nestjs/core → nestjs). */
export function dependencyKeys(dependency: string): string[] {
  const name = normalise(dependency);
  if (!name.startsWith('@')) return [name];
  const scope = name.slice(1).split('/')[0];
  return scope ? [name, scope] : [name];
}
