// T012: data repo file I/O for the pipeline (reads any file, writes only pipeline-owned files).
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseFile, stableStringify } from '@repo-digest/domain';

export async function readData<T extends { version: number }>(
  dataDir: string,
  path: string,
  empty: () => T,
): Promise<T> {
  let text: string | null = null;
  try {
    text = await readFile(join(dataDir, path), 'utf8');
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  return parseFile(path, text, empty);
}

export async function dataExists(
  dataDir: string,
  path: string,
): Promise<boolean> {
  try {
    await access(join(dataDir, path));
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

export async function writeData(
  dataDir: string,
  path: string,
  value: unknown,
): Promise<void> {
  const target = join(dataDir, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, stableStringify(value), 'utf8');
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
