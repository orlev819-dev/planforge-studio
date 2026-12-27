import type { Photo, PhotoMark } from '../../shared-types/src/index';

/**
 * Laying out a site photo with its marks, in pixels of the exported image.
 * Pure geometry: the web app paints this onto a canvas, and the tests check it without a browser.
 */

export interface PhotoLine {
  x1: number; y1: number; x2: number; y2: number;
  color: string;
  /** stroke width in px */
  width: number;
  arrowStart: boolean;
  arrowEnd: boolean;
  /** how long an arrow head is, in px */
  head: number;
}

export interface PhotoLabel {
  /** centre of the chip */
  x: number; y: number;
  text: string;
  color: string;
  /** a length worked out from the photo's scale rather than measured */
  approx: boolean;
  /** a text note rather than a measurement */
  note: boolean;
  fontSize: number;
}

export interface PhotoDrawing { width: number; height: number; lines: PhotoLine[]; labels: PhotoLabel[] }

const mid = (m: PhotoMark) => ({ x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 });

/** Length of a mark in units of image width (see markSpan in the geometry package). */
function span(ph: Photo, m: PhotoMark, aspect: number): number {
  return Math.hypot(m.b.x - m.a.x, (m.b.y - m.a.y) * aspect);
}

/**
 * Where every line and label goes when the photo is exported at `width` × `height` pixels.
 * `fmt` formats a length in the project's own unit and precision.
 */
export function photoDrawing(ph: Photo, width: number, height: number, fmt: (metres: number) => string): PhotoDrawing {
  const aspect = ph.aspect > 0 ? ph.aspect : height / Math.max(1, width);
  const k = Math.min(width, height);
  const stroke = Math.max(2, Math.round(k / 220));
  const head = Math.max(8, Math.round(k / 55));
  const fontSize = Math.max(12, Math.round(k / 34));
  const lines: PhotoLine[] = [];
  const labels: PhotoLabel[] = [];

  for (const m of ph.marks ?? []) {
    if (m.kind === 'note') {
      labels.push({ x: m.a.x * width, y: m.a.y * height, text: m.text, color: m.color, approx: false, note: true, fontSize });
      continue;
    }
    lines.push({
      x1: m.a.x * width, y1: m.a.y * height, x2: m.b.x * width, y2: m.b.y * height,
      color: m.color, width: stroke, arrowStart: m.kind === 'measure', arrowEnd: true, head,
    });
    if (m.kind !== 'measure') continue;
    const metres = m.length != null ? m.length : ph.scale != null ? span(ph, m, aspect) * ph.scale : null;
    if (metres == null) continue;
    const c = mid(m);
    const approx = m.length == null;
    labels.push({ x: c.x * width, y: c.y * height, text: `${approx ? '≈ ' : ''}${fmt(metres)}`, color: m.color, approx, note: false, fontSize });
  }
  return { width, height, lines, labels };
}

/** A file name for the exported photo: the photo's own name, safe for any filesystem. */
export function photoFileName(ph: Photo): string {
  const base = (ph.name || 'photo').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 60) || 'photo';
  return `${base}.jpg`;
}
