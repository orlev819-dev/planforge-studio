/**
 * Kitchen designer. Given a room and the wall to start from, this lays out a real kitchen along the
 * INSIDE faces of the walls: base units, a worktop over them, wall units above, a tall unit, and
 * the appliances asked for — in the order a kitchen is actually built, fitted to the span that is
 * left between the corners and around the doors and windows already in those walls.
 *
 * It is a pure planner: it returns placements (what, where, how wide, which way round) and the
 * caller turns them into objects, so one undo takes the whole kitchen back out.
 */
import type { Floor, ID, Vec2 } from '../../shared-types/src/index';
import { GeometryError } from '../../shared-types/src/index';
import { add, dist, norm, perp, scale, sub } from './vec';
import { roomEdgeWalls, roomMetrics } from './measure';
import { openingGeometry } from './model';

export type KitchenLayout = 'straight' | 'l' | 'u';
export type Appliance = 'fridge' | 'oven' | 'cooktop' | 'hood' | 'dishwasher' | 'sink' | 'microwave';

export interface KitchenOptions {
  layout: KitchenLayout;
  /** build base units and the worktop over them */
  base: boolean;
  /** build wall units above the worktop */
  wall: boolean;
  /** a full-height unit at the start of the run (often the oven housing or a larder) */
  tall: boolean;
  appliances: Appliance[];
  /** cabinet door colour, worktop colour */
  finish: string;
  counter: string;
  /** worktop height above the floor and its depth */
  counterHeight: number;
  counterDepth: number;
  /** underside of the wall units above the floor */
  wallUnitHeight: number;
}

export const KITCHEN_DEFAULTS: KitchenOptions = {
  layout: 'straight', base: true, wall: true, tall: false,
  appliances: ['sink', 'cooktop', 'oven', 'fridge', 'dishwasher'],
  finish: '#f1f0ec', counter: '#2b2b2b',
  counterHeight: 0.9, counterDepth: 0.6, wallUnitHeight: 1.45,
};

export interface KitchenPlacement {
  catalogId: string;
  name: string;
  x: number; y: number;
  rotation: number;
  width: number; depth: number; height: number;
  elevation: number;
  color: string;
  shape: string;
  /** which run of the kitchen it belongs to, for the summary */
  run: number;
}

/** standard carcase widths, widest first */
const WIDTHS = [0.9, 0.6, 0.45, 0.3];
/** appliances that take a slot in the base run, with the width and the unit they sit in */
const APPLIANCE: Record<Appliance, { width: number; height: number; depth: number; shape: string; name: string; elevation?: number; tall?: boolean; wallUnit?: boolean }> = {
  fridge: { width: 0.7, height: 1.85, depth: 0.7, shape: 'fridge', name: 'Fridge', tall: true },
  oven: { width: 0.6, height: 0.9, depth: 0.6, shape: 'oven', name: 'Oven' },
  cooktop: { width: 0.6, height: 0.05, depth: 0.52, shape: 'cooktop', name: 'Cooktop' },
  hood: { width: 0.6, height: 0.6, depth: 0.5, shape: 'hood', name: 'Extractor hood', wallUnit: true },
  dishwasher: { width: 0.6, height: 0.85, depth: 0.58, shape: 'dishwasher', name: 'Dishwasher' },
  sink: { width: 0.8, height: 0.2, depth: 0.5, shape: 'sink', name: 'Sink' },
  microwave: { width: 0.5, height: 0.3, depth: 0.38, shape: 'microwave', name: 'Microwave', wallUnit: true },
};

interface Span { from: number; to: number }
interface Run {
  /** inside-face line of this wall, and the direction along it */
  a: Vec2; dir: Vec2; normal: Vec2; length: number;
  /** usable stretch after the corners are kept clear */
  start: number; end: number;
  /** stretches taken by a door (no units at all) and by a window (no wall units) */
  doors: Span[]; windows: Span[];
  rotation: number;
}

const overlaps = (a: Span, b: Span) => a.from < b.to - 1e-6 && b.from < a.to - 1e-6;
const freeOf = (s: Span, blocked: Span[]) => !blocked.some((b) => overlaps(s, b));

/** the inside face of one room edge, with its doors and windows projected onto it */
function buildRun(f: Floor, roomId: ID, edge: number, inset: Vec2[]): Run {
  const room = f.rooms[roomId];
  const n = room.vertexIds.length;
  const A = inset[edge % n], B = inset[(edge + 1) % n];
  const dir = norm(sub(B, A));
  const length = dist(A, B);
  const wall = roomEdgeWalls(f, room)[edge % n];
  // the inward normal: from the wall face toward the middle of the room
  const mid = inset.reduce((p, q) => add(p, q), { x: 0, y: 0 });
  const centre = scale(mid, 1 / inset.length);
  let normal = perp(dir);
  if ((centre.x - A.x) * normal.x + (centre.y - A.y) * normal.y < 0) normal = scale(normal, -1);
  const doors: Span[] = [], windows: Span[] = [];
  if (wall) {
    for (const o of Object.values(f.openings)) {
      if (o.wallId !== wall.id) continue;
      const g = openingGeometry(f, o);
      const at = (p: Vec2) => (p.x - A.x) * dir.x + (p.y - A.y) * dir.y;
      const s = { from: Math.min(at(g.start), at(g.end)) - 0.02, to: Math.max(at(g.start), at(g.end)) + 0.02 };
      // a window only stops the wall units; the worktop runs under it. A door stops everything.
      (o.kind === 'window' ? windows : doors).push(s);
    }
  }
  return { a: A, dir, normal, length, start: 0, end: length, doors, windows, rotation: (Math.atan2(normal.x, -normal.y) * 180) / Math.PI };
}

/** a point on the run at distance `d` along it, pushed `off` into the room */
const at = (r: Run, d: number, off: number): Vec2 => add(add(r.a, scale(r.dir, d)), scale(r.normal, off));

/**
 * Lay out a kitchen in `roomId` starting from edge `startEdge` of that room.
 * 'l' continues along the next edge, 'u' along the one after that as well.
 */
export function planKitchen(f: Floor, roomId: ID, startEdge: number, options: Partial<KitchenOptions> = {}): KitchenPlacement[] {
  const o = { ...KITCHEN_DEFAULTS, ...options };
  const room = f.rooms[roomId];
  if (!room) throw new GeometryError('missing', 'Room not found');
  const inset = roomMetrics(f, room).insetPoints;
  if (!inset) throw new GeometryError('kitchen', 'This room is too small or too narrow for a kitchen.');
  const n = room.vertexIds.length;
  const count = o.layout === 'straight' ? 1 : o.layout === 'l' ? 2 : 3;
  if (n < count + 1) throw new GeometryError('kitchen', 'This room has too few walls for that layout.');

  const runs: Run[] = [];
  for (let i = 0; i < count; i++) runs.push(buildRun(f, roomId, startEdge + i, inset));
  // where two runs meet, the second one starts clear of the first one's depth
  for (let i = 0; i < runs.length; i++) {
    if (i > 0) runs[i].start = o.counterDepth;
    if (i < runs.length - 1) runs[i].end = runs[i].length - 0.02;
    if (runs[i].end - runs[i].start < 0.3) throw new GeometryError('kitchen', 'There is not enough clear wall in this room for a kitchen.');
  }

  const out: KitchenPlacement[] = [];
  const put = (run: Run, runIndex: number, from: number, width: number, spec: { catalogId: string; name: string; depth: number; height: number; elevation: number; color: string; shape: string }) => {
    const p = at(run, from + width / 2, spec.depth / 2);
    out.push({ ...spec, x: +p.x.toFixed(4), y: +p.y.toFixed(4), rotation: +run.rotation.toFixed(2), width: +width.toFixed(4), run: runIndex });
  };

  const wanted = o.appliances.filter((a) => !APPLIANCE[a].wallUnit);
  const queue = [...wanted];
  const takenPerRun: Span[][] = runs.map(() => []);

  runs.forEach((run, ri) => {
    if (!o.base) return;
    let cursor = run.start;
    const blocked = run.doors;
    const taken = takenPerRun[ri];
    // a tall unit (larder or oven housing) opens the first run
    if (o.tall && ri === 0) {
      const span = { from: cursor, to: cursor + 0.6 };
      if (span.to <= run.end && freeOf(span, blocked)) {
        put(run, ri, cursor, 0.6, { catalogId: 'kt-60', name: 'Tall unit', depth: 0.6, height: 2.1, elevation: 0, color: o.finish, shape: 'kitchen-tall' });
        taken.push(span); cursor = span.to;
      }
    }
    while (cursor < run.end - 0.15) {
      // step over a door
      const door = blocked.find((b) => cursor >= b.from - 1e-6 && cursor < b.to);
      if (door) { cursor = door.to; continue; }
      const nextBlock = Math.min(run.end, ...blocked.filter((b) => b.from >= cursor).map((b) => b.from));
      const gap = nextBlock - cursor;
      if (gap < 0.15) { cursor = nextBlock; continue; }

      const app = queue[0] ? APPLIANCE[queue[0]] : null;
      // a sink or a hob sits in a standard cabinet, so the slot is the next carcase width up
      const slot = app ? (app.shape === 'sink' || app.shape === 'cooktop'
        ? ([...WIDTHS].reverse().find((w) => w >= app.width) ?? app.width)
        : app.width) : 0;
      if (app && slot <= gap + 1e-9) {
        const kind = queue.shift()!;
        const span = { from: cursor, to: cursor + app.width };
        if (app.tall) {
          put(run, ri, cursor, app.width, { catalogId: kind, name: app.name, depth: app.depth, height: app.height, elevation: 0, color: kind === 'fridge' ? '#dee2e6' : o.finish, shape: app.shape });
        } else if (kind === 'sink' || kind === 'cooktop') {
          // these sit in a base unit, let into the worktop
          put(run, ri, cursor, slot, { catalogId: slot === 0.9 ? 'kb-90' : slot === 0.45 ? 'kb-45' : 'kb-60', name: 'Base unit', depth: o.counterDepth, height: o.counterHeight, elevation: 0, color: o.finish, shape: 'kitchen-base' });
          put(run, ri, cursor + (slot - app.width) / 2, app.width, { catalogId: kind, name: app.name, depth: app.depth, height: app.height, elevation: kind === 'sink' ? o.counterHeight - 0.2 : o.counterHeight, color: kind === 'sink' ? '#aeb6bf' : '#2b2f33', shape: app.shape });
          span.to = cursor + slot;
        } else {
          put(run, ri, cursor, app.width, { catalogId: kind, name: app.name, depth: app.depth, height: app.height, elevation: 0, color: kind === 'dishwasher' ? '#aeb6bf' : '#2b2f33', shape: app.shape });
        }
        taken.push(span); cursor = span.to;
        continue;
      }
      // otherwise the widest standard cabinet that fits
      const w = WIDTHS.find((x) => x <= gap + 1e-9);
      if (!w) { cursor = nextBlock; continue; }
      const drawers = out.filter((p) => p.run === ri && p.shape === 'kitchen-drawers').length === 0 && w >= 0.6;
      put(run, ri, cursor, w, {
        catalogId: drawers ? 'kd-60' : w === 0.9 ? 'kb-90' : w === 0.45 ? 'kb-45' : 'kb-60',
        name: drawers ? 'Drawer unit' : 'Base unit', depth: o.counterDepth, height: o.counterHeight, elevation: 0, color: o.finish, shape: drawers ? 'kitchen-drawers' : 'kitchen-base',
      });
      taken.push({ from: cursor, to: cursor + w });
      cursor += w;
    }

    // one worktop per uninterrupted stretch of units
    const stretches: Span[] = [];
    for (const s of [...taken].sort((p, q) => p.from - q.from)) {
      const last = stretches[stretches.length - 1];
      if (last && s.from - last.to < 0.02) last.to = Math.max(last.to, s.to);
      else stretches.push({ ...s });
    }
    for (const s of stretches) {
      const width = s.to - s.from;
      if (width < 0.25) continue;
      put(run, ri, s.from, width, { catalogId: 'counter-run', name: 'Worktop', depth: o.counterDepth + 0.02, height: 0.04, elevation: o.counterHeight, color: o.counter, shape: 'counter' });
    }
  });

  // wall units: above the worktop, clear of windows, and never over the fridge or a tall unit
  if (o.wall) {
    const wallExtras = o.appliances.filter((a) => APPLIANCE[a].wallUnit);
    runs.forEach((run, ri) => {
      const tallSpans = out.filter((p) => p.run === ri && (p.shape === 'fridge' || p.shape === 'kitchen-tall')).map((p) => {
        const d = (p.x - run.a.x) * run.dir.x + (p.y - run.a.y) * run.dir.y;
        return { from: d - p.width / 2 - 0.02, to: d + p.width / 2 + 0.02 };
      });
      const hoodOver = out.find((p) => p.run === ri && p.shape === 'cooktop');
      const blocked = [...run.doors, ...run.windows, ...tallSpans];
      let cursor = run.start;
      while (cursor < run.end - 0.25) {
        const hit = blocked.find((b) => cursor >= b.from - 1e-6 && cursor < b.to);
        if (hit) { cursor = hit.to; continue; }
        const nextBlock = Math.min(run.end, ...blocked.filter((b) => b.from >= cursor).map((b) => b.from));
        const gap = nextBlock - cursor;
        if (gap < 0.3) { cursor = nextBlock; continue; }
        // the hood takes the place of the wall unit over the cooktop
        if (hoodOver && wallExtras.includes('hood')) {
          const d = (hoodOver.x - run.a.x) * run.dir.x + (hoodOver.y - run.a.y) * run.dir.y;
          const from = d - hoodOver.width / 2;
          if (from >= cursor - 1e-6 && from + hoodOver.width <= nextBlock + 1e-6) {
            if (from - cursor > 0.3) {
              const w = WIDTHS.find((x) => x <= from - cursor + 1e-9)!;
              put(run, ri, cursor, w, { catalogId: w === 0.9 ? 'ku-90' : 'ku-60', name: 'Wall cabinet', depth: 0.35, height: 0.72, elevation: o.wallUnitHeight, color: o.finish, shape: 'kitchen-upper' });
              cursor += w;
              continue;
            }
            const a = APPLIANCE.hood;
            put(run, ri, from, hoodOver.width, { catalogId: 'hood', name: a.name, depth: a.depth, height: a.height, elevation: 1.5, color: '#aeb6bf', shape: 'hood' });
            cursor = from + hoodOver.width;
            continue;
          }
        }
        const w = WIDTHS.find((x) => x <= gap + 1e-9 && x >= 0.45);
        if (!w) { cursor = nextBlock; continue; }
        put(run, ri, cursor, w, { catalogId: w === 0.9 ? 'ku-90' : 'ku-60', name: 'Wall cabinet', depth: 0.35, height: 0.72, elevation: o.wallUnitHeight, color: o.finish, shape: 'kitchen-upper' });
        cursor += w;
      }
    });
  }

  if (!out.length) throw new GeometryError('kitchen', 'Nothing fits along that wall — try another wall or turn off some options.');
  return out;
}

/** What the plan came to, for the confirmation line. */
export function kitchenSummary(p: KitchenPlacement[]) {
  const counts = new Map<string, number>();
  for (const x of p) counts.set(x.name, (counts.get(x.name) ?? 0) + 1);
  const worktop = p.filter((x) => x.shape === 'counter').reduce((s, x) => s + x.width, 0);
  return { counts: [...counts].sort((a, b) => b[1] - a[1]), worktop: +worktop.toFixed(2), objects: p.length };
}
