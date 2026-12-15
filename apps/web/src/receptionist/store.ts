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

/** How getting the Live2D receptionist on duty is going, shown on the Tags screen. */
export type Live2DStatus =
  | { kind: 'checking' }
  | { kind: 'downloading'; done: number; total: number }
  | { kind: 'ready' }
  | { kind: 'failed'; reason: string };

interface ReceptionistState {
  line: SpokenLine;
  minimized: boolean;
  avatar: AvatarKind;
  live2d: Live2DStatus;
  /** Bumped by a retry, to start the Live2D loading over. */
  live2dAttempt: number;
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
  live2d: { kind: 'checking' },
  live2dAttempt: 0,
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

export function getReceptionist(): ReceptionistState {
  return state;
}

export function setAvatar(avatar: AvatarKind, live2d?: Live2DStatus): void {
  if (state.avatar !== avatar || live2d)
    update({ avatar, ...(live2d && { live2d }) });
}

export function setLive2DStatus(live2d: Live2DStatus): void {
  update({ live2d });
}

/** Start getting the Live2D receptionist on duty over, e.g. after a failed download. */
export function retryLive2D(): void {
  update({
    avatar: 'checking',
    live2d: { kind: 'checking' },
    live2dAttempt: state.live2dAttempt + 1,
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReceptionist(): ReceptionistState {
  return useSyncExternalStore(subscribe, () => state);
}
