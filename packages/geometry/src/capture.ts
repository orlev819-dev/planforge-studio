/**
 * Walking a room wall by wall — the way a room is measured on site. You stand in the corner, give
 * the length of the wall in front of you, turn 90° (or any angle), give the next one, and so on
 * until you are back where you started. This module is the arithmetic of that walk: headings and
 * lengths in, corners out, plus what is still needed to close the loop.
 *
 * Headings are degrees on the plan: 0 = right (+x), 90 = down (+y), 180 = left, 270 = up.
 */
import type { Vec2 } from '../../shared-types/src/index';
import { GeometryError } from '../../shared-types/src/index';
import { dist } from './vec';

export interface CaptureSeg {
  /** degrees, 0 = right, turning clockwise on the plan */
  heading: number;
  /** meters */
  length: number;
}

/** a heading as a unit vector on the plan */
export function headingDir(heading: number): Vec2 {
  const r = (heading * Math.PI) / 180;
  return { x: +Math.cos(r).toFixed(12), y: +Math.sin(r).toFixed(12) };
}

/** keep a heading in [0, 360) */
export const normalizeHeading = (h: number) => ((h % 360) + 360) % 360;

/** the heading after turning `deg` (90 = a right turn on the plan) */
export const turn = (heading: number, deg: number) => normalizeHeading(heading + deg);

/** The corners the walk has reached so far, starting at `origin`. */
export function capturePoints(origin: Vec2, segs: CaptureSeg[]): Vec2[] {
  const pts: Vec2[] = [origin];
  let p = origin;
  for (const s of segs) {
    const d = headingDir(s.heading);
    p = { x: +(p.x + d.x * s.length).toFixed(6), y: +(p.y + d.y * s.length).toFixed(6) };
    pts.push(p);
  }
  return pts;
}

export interface CaptureState {
  points: Vec2[];
  /** distance from the last corner back to the first one */
  gap: number;
  /** the walk is back at its start and encloses an area */
  closed: boolean;
  /** enough walls to close the room by joining the last corner to the first */
  canClose: boolean;
  /** heading and length of the wall that would close it */
  closing: CaptureSeg | null;
}

/** How the walk stands: where its corners are, and what it would take to close it. */
export function captureState(origin: Vec2, segs: CaptureSeg[], tolerance = 0.02): CaptureState {
  const points = capturePoints(origin, segs);
  const last = points[points.length - 1];
  const gap = dist(last, origin);
  const closing: CaptureSeg | null = gap > 1e-9
    ? { heading: normalizeHeading((Math.atan2(origin.y - last.y, origin.x - last.x) * 180) / Math.PI), length: gap }
    : null;
  return {
    points, gap,
    closed: segs.length >= 3 && gap <= tolerance,
    canClose: segs.length >= 2 && gap > tolerance,
    closing,
  };
}

/**
 * The outline of the measured room: the corners, with the final one dropped when the walk already
 * came back to its start (so the polygon is not left with a repeated corner).
 */
export function captureOutline(origin: Vec2, segs: CaptureSeg[], tolerance = 0.02): Vec2[] {
  const st = captureState(origin, segs, tolerance);
  const pts = st.gap <= tolerance ? st.points.slice(0, -1) : st.points;
  if (pts.length < 3) throw new GeometryError('capture', 'A room needs at least three walls.');
  // corners that land on top of each other would make a degenerate room
  for (let i = 0; i < pts.length; i++) {
    const n = pts[(i + 1) % pts.length];
    if (dist(pts[i], n) < 0.01) throw new GeometryError('capture', 'Two corners are in the same place — check the lengths.');
  }
  return pts;
}

/**
 * The next heading to offer after a wall is measured: carry on turning the same way the walk has
 * been turning (clockwise by default), which is how a rectangle falls out of four lengths.
 */
export function suggestHeading(segs: CaptureSeg[]): number {
  if (!segs.length) return 0;
  const last = segs[segs.length - 1].heading;
  if (segs.length >= 2) {
    const prev = segs[segs.length - 2].heading;
    const d = normalizeHeading(last - prev);
    if (d === 90 || d === 270) return turn(last, d);
  }
  return turn(last, 90);
}
