/** Walking a room wall by wall: headings, corners, and closing the loop. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  headingDir, capturePoints, captureState, captureOutline, suggestHeading, turn, normalizeHeading,
  addRoom, createFloor, roomMetrics, polygonArea, type CaptureSeg,
} from '../src/index';
import { GeometryError } from '../../shared-types/src/index';

const O = { x: 0, y: 0 };
const close = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
/** the four sides of a 4.00 x 3.00 room, walked clockwise from the top-left corner */
const RECT: CaptureSeg[] = [
  { heading: 0, length: 4 }, { heading: 90, length: 3 }, { heading: 180, length: 4 }, { heading: 270, length: 3 },
];

test('headings point the way the arrows do', () => {
  assert.deepEqual(headingDir(0), { x: 1, y: 0 });     // →
  assert.deepEqual(headingDir(90), { x: 0, y: 1 });    // ↓
  assert.deepEqual(headingDir(180), { x: -1, y: 0 });  // ←
  assert.deepEqual(headingDir(270), { x: -0, y: -1 }); // ↑
  assert.equal(normalizeHeading(-90), 270);
  assert.equal(turn(270, 90), 0);
});

test('each wall adds a corner in its own direction', () => {
  const pts = capturePoints(O, RECT.slice(0, 2));
  assert.deepEqual(pts, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }]);
});

test('the walk reports the gap left to the start, and when it is closed', () => {
  const three = captureState(O, RECT.slice(0, 3));
  assert.equal(three.closed, false);
  assert.equal(three.canClose, true);
  close(three.gap, 3);
  assert.equal(three.closing!.heading, 270);     // the missing wall runs back up
  close(three.closing!.length, 3);

  const all = captureState(O, RECT);
  assert.equal(all.closed, true);
  close(all.gap, 0);
  // one wall is not a room
  assert.equal(captureState(O, RECT.slice(0, 1)).canClose, false);
});

test('a measured walk becomes the room it describes', () => {
  const outline = captureOutline(O, RECT);
  assert.equal(outline.length, 4);                // the repeated corner is dropped
  close(Math.abs(polygonArea(outline)), 12);
  const r = addRoom(createFloor('F'), outline, { name: 'Measured' });
  close(roomMetrics(r.floor, r.floor.rooms[r.roomId]).grossArea, 12);

  // three walls still close into a room by joining the last corner to the first
  const lShape = captureOutline(O, [{ heading: 0, length: 4 }, { heading: 90, length: 3 }, { heading: 180, length: 2 }]);
  assert.equal(lShape.length, 4);
  close(Math.abs(polygonArea(lShape)), 9);
});

test('walls that do not make a room are refused with a reason', () => {
  assert.throws(() => captureOutline(O, [{ heading: 0, length: 4 }]), (e: GeometryError) => e.code === 'capture');
  // there and back again: no area
  assert.throws(() => captureOutline(O, [{ heading: 0, length: 3 }, { heading: 180, length: 3 }]), (e: GeometryError) => e.code === 'capture');
});

test('the next heading carries on turning the same way', () => {
  assert.equal(suggestHeading([]), 0);
  assert.equal(suggestHeading([{ heading: 0, length: 4 }]), 90);                 // first turn: clockwise
  assert.equal(suggestHeading(RECT.slice(0, 2)), 180);                            // keep turning clockwise
  // a walk going anticlockwise keeps going anticlockwise
  assert.equal(suggestHeading([{ heading: 0, length: 4 }, { heading: 270, length: 3 }]), 180);
  // an L-shaped room: after a straight-on wall it offers a turn again
  assert.equal(suggestHeading([{ heading: 0, length: 2 }, { heading: 0, length: 2 }]), 90);
});
