// Pure FLIP-origin transform geometry for smoothly enlarging a clicked
// calendar tile into a centered detail modal (no React, no DOM, unit tested).

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlipTransform {
  /** Horizontal offset (px) from modal center to origin tile center. */
  dx: number;
  /** Vertical offset (px) from modal center to origin tile center. */
  dy: number;
  /** Initial uniform scale factor (clamped to avoid harsh text distortion). */
  scale: number;
}

const MIN_SCALE = 0.28;
const MAX_SCALE = 0.92;

/**
 * Computes the GPU-composited `translate3d(dx, dy, 0) scale(scale)` start
 * vector that maps a centered modal back onto the clicked calendar block so
 * transitioning to `translate3d(0, 0, 0) scale(1)` feels like the tile itself
 * smoothly enlarges out of the schedule grid.
 */
export function computeFlipTransform(
  origin: RectLike | null,
  target: RectLike,
): FlipTransform {
  if (!origin || target.width <= 0 || target.height <= 0) {
    return { dx: 0, dy: 12, scale: 0.94 };
  }

  const originCx = origin.left + origin.width / 2;
  const originCy = origin.top + origin.height / 2;
  const targetCx = target.left + target.width / 2;
  const targetCy = target.top + target.height / 2;

  const dx = Math.round(originCx - targetCx);
  const dy = Math.round(originCy - targetCy);

  // Use uniform scale based on the larger axis ratio (clamped) so rounded
  // corners and typography enlarge cleanly without anisotropic stretching.
  const rawScale = Math.max(
    origin.width / target.width,
    origin.height / target.height,
  );
  const scale = Number(
    Math.min(MAX_SCALE, Math.max(MIN_SCALE, rawScale)).toFixed(3),
  );

  return { dx, dy, scale };
}
