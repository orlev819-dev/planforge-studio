import type { Photo } from '../../../packages/shared-types/src/index';
import { photoDrawing, photoFileName, type PhotoLabel } from '../../../packages/cad-io/src/photo-export';

/** Longest side of the exported picture: enough to read the labels, small enough to share. */
const MAX_SIDE = 2000;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('The photo could not be read'));
    img.src = src;
  });
}

function chip(ctx: CanvasRenderingContext2D, l: PhotoLabel, text: string, x: number, y: number) {
  const pad = Math.round(l.fontSize * 0.5);
  const w = ctx.measureText(text).width + pad * 2;
  const h = l.fontSize * 1.5;
  const r = Math.round(h / 3);
  const x0 = x - w / 2, y0 = y - h / 2;
  ctx.beginPath();
  // a rounded white box with the mark's own colour, like the chips on screen
  ctx.moveTo(x0 + r, y0);
  ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
  ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
  ctx.arcTo(x0, y0 + h, x0, y0, r);
  ctx.arcTo(x0, y0, x0 + w, y0, r);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, l.fontSize / 9);
  ctx.strokeStyle = l.color;
  ctx.stroke();
  ctx.fillStyle = l.color;
  ctx.fillText(text, x, y + l.fontSize * 0.03);
  return { w, h };
}

/** Draw the photo with its measurements, arrows and notes burnt in. Returns a JPEG blob. */
export async function renderPhoto(ph: Photo, fmt: (m: number) => string): Promise<Blob> {
  const img = await loadImage(ph.dataUrl);
  const nw = img.naturalWidth || 1600, nh = img.naturalHeight || 1200;
  const k = Math.min(1, MAX_SIDE / Math.max(nw, nh));
  const width = Math.max(1, Math.round(nw * k)), height = Math.max(1, Math.round(nh * k));

  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, width, height);

  const d = photoDrawing(ph, width, height, fmt);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const l of d.lines) {
    ctx.strokeStyle = l.color;
    ctx.fillStyle = l.color;
    ctx.lineWidth = l.width;
    ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke();
    const ang = Math.atan2(l.y2 - l.y1, l.x2 - l.x1);
    const arrow = (x: number, y: number, a: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - l.head * Math.cos(a - 0.4), y - l.head * Math.sin(a - 0.4));
      ctx.lineTo(x - l.head * Math.cos(a + 0.4), y - l.head * Math.sin(a + 0.4));
      ctx.closePath(); ctx.fill();
    };
    if (l.arrowEnd) arrow(l.x2, l.y2, ang);
    if (l.arrowStart) arrow(l.x1, l.y1, ang + Math.PI);
  }

  for (const l of d.labels) {
    ctx.font = `${l.note ? 600 : 700} ${l.fontSize}px system-ui, "Segoe UI", Arial, "Noto Sans Hebrew", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!l.note) { chip(ctx, l, l.text, l.x, l.y); continue; }
    // a note can run long: wrap it to at most half the picture
    const words = l.text.split(/\s+/).filter(Boolean);
    const maxW = width * 0.46;
    const rows: string[] = [];
    let row = '';
    for (const w of words) {
      const next = row ? `${row} ${w}` : w;
      if (ctx.measureText(next).width > maxW && row) { rows.push(row); row = w; } else row = next;
    }
    if (row) rows.push(row);
    const lineH = l.fontSize * 1.5;
    rows.forEach((text, i) => chip(ctx, l, text, l.x, l.y + (i - (rows.length - 1) / 2) * lineH));
  }

  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not build the image'))), 'image/jpeg', 0.9));
}

/**
 * Hand the finished picture to the device: on a phone or tablet through the share sheet
 * (where "Save Image" puts it in the photo library), otherwise as a download.
 * Returns how it was handed over, so the caller can say so.
 */
export async function savePhotoImage(ph: Photo, fmt: (m: number) => string): Promise<'shared' | 'downloaded'> {
  const blob = await renderPhoto(ph, fmt);
  const name = photoFileName(ph);
  const file = typeof File !== 'undefined' ? new File([blob], name, { type: 'image/jpeg' }) : null;
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (file && nav.canShare?.({ files: [file] }) && typeof navigator.share === 'function') {
    try {
      await navigator.share({ files: [file], title: ph.name });
      return 'shared';
    } catch (e) {
      // the user dismissed the sheet, or the browser refused: fall back to a download
      if ((e as DOMException)?.name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
