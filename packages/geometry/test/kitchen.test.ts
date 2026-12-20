/** The kitchen designer: real runs along the inside faces, around the doors and windows. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFloor, addRectRoom, roomEdgeWalls, addOpening, planKitchen, addKitchen, kitchenSummary,
  roomPoints, pointInPolygon, KITCHEN_DEFAULTS, type KitchenPlacement,
} from '../src/index';
import { GeometryError } from '../../shared-types/src/index';
import type { Floor, ID } from '../../shared-types/src/index';

const room = (w = 4, l = 3) => {
  const r = addRectRoom(createFloor('F'), { x: 0, y: 0, width: w, length: l, name: 'Kitchen' });
  return { floor: r.floor, roomId: r.roomId };
};
/** the run's own axis, so overlaps can be checked along the wall */
const along = (p: KitchenPlacement, horizontal = true) => (horizontal ? p.x : p.y);

function noOverlap(items: KitchenPlacement[], horizontal = true) {
  const sorted = [...items].sort((a, b) => along(a, horizontal) - along(b, horizontal));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1], cur = sorted[i];
    const gap = along(cur, horizontal) - cur.width / 2 - (along(prev, horizontal) + prev.width / 2);
    assert.ok(gap > -0.002, `${prev.name} and ${cur.name} overlap by ${(-gap).toFixed(3)} m`);
  }
}

test('a straight kitchen fills the wall with standard units, a worktop and wall cabinets', () => {
  const { floor, roomId } = room(4, 3);
  const p = planKitchen(floor, roomId, 0);
  const base = p.filter((x) => x.shape.startsWith('kitchen-') && x.elevation === 0);
  const counter = p.filter((x) => x.shape === 'counter');
  const upper = p.filter((x) => x.shape === 'kitchen-upper');
  assert.ok(base.length >= 3, `only ${base.length} base units`);
  assert.ok(counter.length >= 1 && upper.length >= 2);
  for (const u of base) assert.ok([0.3, 0.45, 0.6, 0.9].some((w) => Math.abs(w - u.width) < 1e-6), `odd width ${u.width}`);
  // the worktop covers the base units and sits at the right height
  assert.equal(counter[0].elevation, KITCHEN_DEFAULTS.counterHeight);
  assert.ok(counter.reduce((s, c) => s + c.width, 0) > 3);
  // everything stands inside the room and faces into it
  const poly = roomPoints(floor, floor.rooms[roomId]);
  for (const x of p) assert.ok(pointInPolygon({ x: x.x, y: x.y }, poly), `${x.name} is outside the room`);
  noOverlap(base);
  noOverlap(upper);
});

test('the appliances asked for are built in, each in its own slot', () => {
  const { floor, roomId } = room(5, 3);
  const p = planKitchen(floor, roomId, 0, { appliances: ['sink', 'cooktop', 'oven', 'dishwasher', 'fridge', 'hood'] });
  for (const shape of ['sink', 'cooktop', 'oven', 'dishwasher', 'fridge', 'hood']) {
    assert.ok(p.some((x) => x.shape === shape), `no ${shape}`);
  }
  const sink = p.find((x) => x.shape === 'sink')!;
  const cooktop = p.find((x) => x.shape === 'cooktop')!;
  const hood = p.find((x) => x.shape === 'hood')!;
  assert.ok(Math.abs(sink.elevation - 0.7) < 1e-6, 'the sink is let into the worktop');
  assert.equal(cooktop.elevation, KITCHEN_DEFAULTS.counterHeight);
  assert.ok(Math.abs(hood.x - cooktop.x) < 0.02, 'the hood is over the cooktop');
  assert.ok(hood.elevation > 1.4);
  assert.ok(p.find((x) => x.shape === 'fridge')!.height > 1.5);
  // the base run still does not overlap itself
  noOverlap(p.filter((x) => x.elevation < 0.5 && x.shape !== 'counter'));
});

test('a door keeps the run clear, a window only stops the wall units', () => {
  const { floor: f0, roomId } = room(5, 3);
  const wall = roomEdgeWalls(f0, f0.rooms[roomId])[0]!;
  const withDoor = addOpening(f0, wall.id, 'door', 1.2, { width: 0.9 }).floor;
  const p = planKitchen(withDoor, roomId, 0, { appliances: [] });
  const doorSpan = { from: 1.2 - 0.45, to: 1.2 + 0.45 };
  for (const x of p.filter((i) => i.shape !== 'counter')) {
    const gapLeft = doorSpan.from - (x.x + x.width / 2), gapRight = x.x - x.width / 2 - doorSpan.to;
    assert.ok(gapLeft > -0.03 || gapRight > -0.03, `${x.name} stands in the doorway`);
  }
  // a window instead: base units run under it, wall units do not
  const withWindow = addOpening(f0, wall.id, 'window', 2.5, { width: 1.2 }).floor;
  const q = planKitchen(withWindow, roomId, 0, { appliances: [] });
  const win = { from: 2.5 - 0.6, to: 2.5 + 0.6 };
  const under = q.filter((x) => x.shape === 'kitchen-base' || x.shape === 'kitchen-drawers')
    .some((x) => x.x > win.from && x.x < win.to);
  assert.ok(under, 'the worktop should run under the window');
  for (const u of q.filter((x) => x.shape === 'kitchen-upper'))
    assert.ok(u.x + u.width / 2 <= win.from + 0.03 || u.x - u.width / 2 >= win.to - 0.03, 'a wall cabinet covers the window');
});

test('L and U layouts turn the corner without the runs colliding', () => {
  const { floor, roomId } = room(4, 3.4);
  const l = planKitchen(floor, roomId, 0, { layout: 'l' });
  assert.ok(new Set(l.map((x) => x.run)).size === 2, 'two runs');
  const u = planKitchen(floor, roomId, 0, { layout: 'u' });
  assert.equal(new Set(u.map((x) => x.run)).size, 3);
  // the second run starts clear of the first one's depth, so the corner units do not sit inside each other
  for (const a of u.filter((x) => x.run === 0)) for (const b of u.filter((x) => x.run === 1)) {
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    assert.ok(d > 0.25, `${a.name} and ${b.name} are ${d.toFixed(2)} m apart`);
  }
  assert.ok(u.length > l.length);
});

test('the options are respected and impossible ones are refused', () => {
  const { floor, roomId } = room(4, 3);
  const noWall = planKitchen(floor, roomId, 0, { wall: false });
  assert.equal(noWall.filter((x) => x.shape === 'kitchen-upper').length, 0);
  const tall = planKitchen(floor, roomId, 0, { tall: true });
  assert.ok(tall.some((x) => x.shape === 'kitchen-tall'));
  const painted = planKitchen(floor, roomId, 0, { finish: '#2f3337', counter: '#ece8e1' });
  assert.ok(painted.filter((x) => x.shape === 'kitchen-base').every((x) => x.color === '#2f3337'));
  assert.equal(painted.find((x) => x.shape === 'counter')!.color, '#ece8e1');
  assert.throws(() => planKitchen(floor, 'nope', 0), (e: GeometryError) => e.code === 'missing');
  // a 1.2 m wide room leaves no clear wall once the corners are kept free
  const tiny = room(0.8, 0.8);
  assert.throws(() => planKitchen(tiny.floor, tiny.roomId, 0, { layout: 'u' }), (e: GeometryError) => e.code === 'kitchen');
});

test('placing the kitchen is one undoable command, and the summary matches', () => {
  const { floor, roomId } = room(4, 3);
  const p = planKitchen(floor, roomId, 0);
  const r = addKitchen(floor, roomId, p);
  const f: Floor = r.floor;
  assert.equal(r.ids.length, p.length);
  assert.equal(Object.keys(f.furniture).length, p.length);
  for (const id of r.ids) {
    const fu = f.furniture[id as ID];
    assert.equal(fu.meta.kitchen, roomId);
    assert.ok(fu.width > 0 && fu.depth > 0 && fu.height > 0);
  }
  const s = kitchenSummary(p);
  assert.equal(s.objects, p.length);
  assert.ok(s.worktop > 3);
  assert.ok(s.counts.length >= 3);
  assert.throws(() => addKitchen(floor, roomId, []), (e: GeometryError) => e.code === 'kitchen');
});
