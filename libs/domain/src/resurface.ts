// FR-007 / R12
import { RESURFACE_FACTOR, RESURFACE_FLOOR } from './constants.js';

export function shouldResurface(
  gainNow: number,
  gainAtSkip: number | null,
): boolean {
  return (
    gainNow >= Math.max(RESURFACE_FACTOR * (gainAtSkip ?? 0), RESURFACE_FLOOR)
  );
}
