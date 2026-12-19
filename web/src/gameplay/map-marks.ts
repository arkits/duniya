// What the fares, the GPS and the city map have in common.

export const GPS_INK = "#a866ff";
const PACE = { drive: 11, walk: 3.6 }; // m/s, for the time a trip takes

export const fmtDist = (m: number) =>
  m < 950
    ? Math.max(10, Math.round(m / 10) * 10) + " m"
    : (m / 1000).toFixed(1) + " km";
export const minutes = (metres: number, driving: boolean) => {
  const t = metres / (driving ? PACE.drive : PACE.walk) / 60;
  return t < 0.9 ? "under 1 min" : Math.round(t) + " min";
};

/**
 * When a point is beyond the edge of the minimap, hand `draw` the place on its
 * rim in that direction, in pixels, and the way it points. Call it within the
 * world transform.
 */
export function onRim(
  c: CanvasRenderingContext2D,
  x: number,
  z: number,
  draw: (x: number, y: number, angle: number) => void,
) {
  const m = c.getTransform?.();
  if (!m || !c.canvas) return;
  const half = c.canvas.width / 2,
    sx = m.a * x + m.c * z + m.e - half,
    sy = m.b * x + m.d * z + m.f - half,
    d = Math.hypot(sx, sy),
    rim = half * 0.86;
  if (d <= rim) return;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  draw(half + (sx / d) * rim, half + (sy / d) * rim, Math.atan2(sy, sx));
  c.restore();
}
