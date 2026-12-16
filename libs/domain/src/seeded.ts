// The receptionist's line picker, kept beside the other shared rules so the Android port can be checked
// against it (fixtures/pick-line.json). Deterministic: a day, a sequence number and the first variant's
// text always pick the same variant.

/** FNV-1a: a stable 32-bit hash of a string, to seed the RNG. */
export function hash(text: string): number {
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

/** Index of the variant to say, out of `count`. */
export function pickVariant(
  count: number,
  day: string,
  id: number,
  firstText: string,
): number {
  return Math.floor(seededRandom(hash(`${day}|${id}|${firstText}`))() * count);
}
