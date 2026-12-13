// data-model.md "Constants"
export const DEFAULT_WEIGHT = 1.0;
export const MIN_WEIGHT = 0.1;
export const MAX_WEIGHT = 5.0;
export const SAVE_DELTA = 0.2;
export const SKIP_DELTA = -0.1;
export const RESURFACE_FACTOR = 2;
export const RESURFACE_FLOOR = 20;
export const TAG_SLOTS = 9;
export const WILDCARD_SLOTS = 1;
/** Cards per batch: the digest, and each extra batch the user can ask for (FR-005b). */
export const BATCH_SIZE = TAG_SLOTS + WILDCARD_SLOTS;
export const SNAPSHOT_WINDOW_DAYS = 8;
export const TIME_ZONE = 'Asia/Singapore';
