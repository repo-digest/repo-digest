// R8: dependency names from manifests at HEAD. Deliberately simple line-based parsing.

export function packageJsonDeps(text: string): string[] {
  try {
    const pkg = JSON.parse(text) as Record<string, unknown>;
    const names = new Set<string>();
    for (const field of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
    ]) {
      const deps = pkg[field];
      if (deps && typeof deps === 'object')
        for (const name of Object.keys(deps)) names.add(name);
    }
    return [...names];
  } catch {
    return [];
  }
}

export function requirementsDeps(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('-'))
    .map((line) => line.split(/[<>=~!;[\s]/)[0] ?? '')
    .filter(Boolean);
}

export function pyprojectDeps(text: string): string[] {
  const names = new Set<string>();
  const arrayMatch = /^dependencies\s*=\s*\[([\s\S]*?)\]/m.exec(text);
  if (arrayMatch?.[1]) {
    for (const m of arrayMatch[1].matchAll(/["']([A-Za-z0-9._-]+)/g))
      if (m[1]) names.add(m[1]);
  }
  for (const name of tomlTableKeys(text, 'tool.poetry.dependencies'))
    if (name !== 'python') names.add(name);
  return [...names];
}

export function cargoDeps(text: string): string[] {
  return tomlTableKeys(text, 'dependencies');
}

export function goModDeps(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(
    /^\s*(?:require\s+)?([a-z0-9.-]+\.[a-z]+\/[^\s]+)\s+v[\d.]/gm,
  )) {
    const path = m[1];
    if (!path) continue;
    names.add(path);
    const last = path.split('/').pop();
    if (last) names.add(last);
  }
  return [...names];
}

function tomlTableKeys(text: string, table: string): string[] {
  const lines = text.split(/\r?\n/);
  const keys: string[] = [];
  let inTable = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inTable = line === `[${table}]`;
      continue;
    }
    if (!inTable) continue;
    const key = /^([A-Za-z0-9._-]+)\s*=/.exec(line)?.[1];
    if (key) keys.push(key);
  }
  return keys;
}
