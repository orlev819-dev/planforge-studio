import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProject, addFloor, duplicateFloor, moveFloor, removeFloor, updateFloorProps, addRectRoom, replaceFloor } from '../src/index';
import { GeometryError } from '../../shared-types/src/index';

/** a project with three named floors, the middle one holding a room */
function threeFloors() {
  let p = createProject('Block');
  p = addFloor(p, 'Ground floor').project;
  p = addFloor(p, 'Electrical').project;
  p = addFloor(p, 'Plumbing').project;
  const mid = p.floors[1]!;
  p = replaceFloor(p, addRectRoom(mid, { x: 0, y: 0, width: 4, length: 3 }).floor);
  return p;
}

test('a floor is renamed without touching anything on it', () => {
  const p = threeFloors();
  const id = p.floors[1]!.id;
  const renamed = updateFloorProps(p, id, { name: 'Electrical — ground' });
  assert.equal(renamed.floors[1]!.name, 'Electrical — ground');
  assert.deepEqual(Object.keys(renamed.floors[1]!.rooms), Object.keys(p.floors[1]!.rooms));
  assert.equal(renamed.floors[0]!.name, 'Ground floor');          // the others are untouched
  assert.equal(p.floors[1]!.name, 'Electrical');                  // and the original project is unchanged
});

test('floors are reordered, and each keeps its own drawing', () => {
  const p = threeFloors();
  const names = (x: typeof p) => x.floors.map((f) => f.name);
  const withRoom = (x: typeof p) => x.floors.findIndex((f) => Object.keys(f.rooms).length);

  const up = moveFloor(p, p.floors[2]!.id, -1);
  assert.deepEqual(names(up), ['Ground floor', 'Plumbing', 'Electrical']);
  assert.equal(withRoom(up), 2);                                   // the room went with its floor

  const down = moveFloor(p, p.floors[0]!.id, 1);
  assert.deepEqual(names(down), ['Electrical', 'Ground floor', 'Plumbing']);

  // off the ends, or no move at all, changes nothing
  assert.deepEqual(names(moveFloor(p, p.floors[0]!.id, -1)), names(p));
  assert.deepEqual(names(moveFloor(p, p.floors[2]!.id, 1)), names(p));
  assert.deepEqual(names(moveFloor(p, p.floors[1]!.id, 0)), names(p));
  assert.throws(() => moveFloor(p, 'nope', 1), (e: GeometryError) => e.code === 'missing');
});

test('floors are added, duplicated and removed, and the last one cannot go', () => {
  const p = threeFloors();
  const added = addFloor(p, 'Roof').project;
  assert.equal(added.floors.length, 4);
  assert.equal(added.floors[3]!.name, 'Roof');

  const dup = duplicateFloor(p, p.floors[1]!.id);
  const copy = dup.project.floors.find((f) => f.id === dup.floorId)!;
  assert.equal(copy.name, 'Electrical (copy)');
  assert.equal(Object.keys(copy.rooms).length, 1);                 // the drawing comes along
  assert.notDeepEqual(Object.keys(copy.rooms), Object.keys(p.floors[1]!.rooms));   // with ids of its own

  const gone = removeFloor(p, p.floors[0]!.id);
  assert.deepEqual(gone.floors.map((f) => f.name), ['Electrical', 'Plumbing']);
  const one = removeFloor(gone, gone.floors[0]!.id);
  assert.throws(() => removeFloor(one, one.floors[0]!.id), (e: GeometryError) => e.code === 'floor');
});

test('two floors can share a level: the height is a property of its own', () => {
  const p = threeFloors();
  const sameLevel = updateFloorProps(p, p.floors[2]!.id, { elevation: p.floors[1]!.elevation });
  assert.equal(sameLevel.floors[1]!.elevation, sameLevel.floors[2]!.elevation);
  assert.equal(sameLevel.floors[1]!.name, 'Electrical');
  assert.equal(sameLevel.floors[2]!.name, 'Plumbing');
  // a floor can also sit below ground
  assert.equal(updateFloorProps(p, p.floors[0]!.id, { elevation: -2.8 }).floors[0]!.elevation, -2.8);
});
