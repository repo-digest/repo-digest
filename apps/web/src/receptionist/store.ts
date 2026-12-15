// The receptionist's current line, which character is on duty, and whether she's tucked away. Which variant of a line she says is picked by a
// seeded RNG: the same day and the same sequence of events always produce the same words.
import { sgDate } from '@repo-digest/domain';
import { useSyncExternalStore } from 'react';
import type { Line } from './lines';

export interface SpokenLine extends Line {
  /** Increments with every line, so the same text said twice still replays. */
  id: number;
}

/** Which receptionist is shown: the Live2D model when its licensed files are present, else the drawn one. */
export type AvatarKind = 'checking' | 'live2d' | 'svg';

interface ReceptionistState {
  line: SpokenLine;
  minimized: boolean;
  avatar: AvatarKind;
}

const MINIMIZED_KEY = 'repo-digest.receptionist.minimized';

/** FNV-1a: a stable 32-bit hash of a string, to seed the RNG. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small seeded PRNG returning floats in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readMinimized(): boolean {
  try {
    return localStorage.getItem(MINIMIZED_KEY) === '1';
  } catch {
    return false;
  }
}

let state: ReceptionistState = {
  line: { id: 0, text: 'Welcome to the guild hall!', mood: 'smile' },
  minimized: readMinimized(),
  avatar: 'checking',
};
const listeners = new Set<() => void>();

function update(patch: Partial<ReceptionistState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

/** Say one of the given variants, picked by the seeded RNG. */
export function say(variants: readonly Line[]): void {
  if (variants.length === 0) return;
  const id = state.line.id + 1;
  const random = seededRandom(
    hash(`${sgDate()}|${id}|${variants[0]?.text ?? ''}`),
  );
  const line = variants[Math.floor(random() * variants.length)];
  if (line) update({ line: { ...line, id } });
}

export function setMinimized(minimized: boolean): void {
  try {
    localStorage.setItem(MINIMIZED_KEY, minimized ? '1' : '0');
  } catch {
    // Private mode: the choice just doesn't persist.
  }
  update({ minimized });
}

export function setAvatar(avatar: AvatarKind): void {
  if (state.avatar !== avatar) update({ avatar });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReceptionist(): ReceptionistState {
  return useSyncExternalStore(subscribe, () => state);
}
