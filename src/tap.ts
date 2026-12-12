/**
 * Tells a tap from a stroke, and a double tap from two taps. A double tap on the
 * score title opens the rename dialog. Distances are page units (mm), times are ms.
 */
export type Tap = { time: number; x: number; y: number };

const TAP_MAX_MS = 350;
const TAP_MAX_TRAVEL = 2;
const DOUBLE_TAP_MAX_GAP_MS = 450;
const DOUBLE_TAP_MAX_DISTANCE = 10;

/** `travel`: the largest distance that the pointer moved away from where it landed. */
export function isTap(durationMs: number, travel: number): boolean {
  return durationMs <= TAP_MAX_MS && travel <= TAP_MAX_TRAVEL;
}

export function isDoubleTap(first: Tap | null, second: Tap): boolean {
  return (
    first !== null &&
    second.time - first.time <= DOUBLE_TAP_MAX_GAP_MS &&
    Math.hypot(second.x - first.x, second.y - first.y) <= DOUBLE_TAP_MAX_DISTANCE
  );
}
