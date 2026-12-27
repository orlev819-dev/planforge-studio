import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFloor, createProject, addPhoto, updatePhoto, deleteEntity, addRectRoom, parseProject, migrateProject,
  setPhotoAnchor, photoPin, addPhotoMark, updatePhotoMark, deletePhotoMark, setPhotoMarkLength, clearPhotoScale, markLength,
  roomEdgeWalls, moveVertex, addOpening,
} from '../src/index';
import { GeometryError } from '../../shared-types/src/index';

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

test('a photo is pinned where it was taken, and keeps what it documents', () => {
  const { floor: f0, roomId } = addRectRoom(createFloor('F'), { x: 0, y: 0, width: 4, length: 3.5 });
  const { floor, id } = addPhoto(f0, { name: '', dataUrl: JPEG, x: 1.2345678912345, y: 2, subjectId: roomId, note: 'socket behind the door' });
  const p = floor.photos[id];
  assert.equal(p.name, 'Photo 1');          // named for you if you do not
  assert.equal(p.x, 1.234567891);           // stored at the plan's precision
  assert.equal(p.subjectId, roomId);
  assert.ok(Date.parse(p.takenAt) > 0);
  assert.equal(Object.keys(f0.photos).length, 0); // the input floor is untouched
});

test('photos are renamed, annotated and deleted like anything else on the plan', () => {
  const { floor, id } = addPhoto(createFloor('F'), { name: 'Kitchen', dataUrl: JPEG, x: 0, y: 0, subjectId: null, note: '' });
  const named = updatePhoto(floor, id, { note: 'crack above the window' });
  assert.equal(named.photos[id].note, 'crack above the window');
  assert.equal(named.photos[id].name, 'Kitchen');
  assert.equal(Object.keys(deleteEntity(named, id).photos).length, 0);
  assert.throws(() => updatePhoto(floor, 'nope', { note: 'x' }), (e: GeometryError) => e.code === 'missing');
  assert.throws(() => addPhoto(floor, { name: '', dataUrl: '', x: 0, y: 0, subjectId: null, note: '' }), (e: GeometryError) => e.code === 'photo');
});

test('photos travel with the project, and older projects load without them', () => {
  const { floor, id } = addPhoto(createFloor('F'), { name: 'Hall', dataUrl: JPEG, x: 1, y: 2, subjectId: null, note: 'n' });
  const p = createProject('P');
  const saved = JSON.parse(JSON.stringify({ ...p, floors: [floor] }));
  const back = parseProject(saved);
  assert.equal(back.floors[0].photos[id].dataUrl, JPEG);
  assert.equal(back.floors[0].photos[id].note, 'n');
  const old = JSON.parse(JSON.stringify({ ...p, floors: [floor] }));
  delete old.floors[0].photos;
  assert.deepEqual(migrateProject(old).floors[0].photos, {});
});

// ---------------------------------------------------------------------------------------------
// pinning a photo to a wall, a door/window or a room
// ---------------------------------------------------------------------------------------------

test('a photo pinned to a wall sits on it and follows it when the wall moves', () => {
  const { floor: f0, roomId } = addRectRoom(createFloor('F'), { x: 0, y: 0, width: 4, length: 3 });
  const wallId = roomEdgeWalls(f0, f0.rooms[roomId]!)[0]!.id;         // the bottom wall, (0,0) → (4,0)
  const { floor: f1, id } = addPhoto(f0, { name: '', dataUrl: JPEG, x: 3, y: 0.4, subjectId: null, note: '' });
  const f2 = setPhotoAnchor(f1, id, 'wall', wallId);

  const ph = f2.photos[id]!;
  assert.equal(ph.anchor, 'wall');
  assert.equal(ph.subjectId, wallId);
  assert.ok(Math.abs(ph.anchorT - 0.75) < 1e-9);           // nearest point on the wall it already sat by
  assert.deepEqual(photoPin(f2, ph), { x: 3, y: 0 });

  // move the wall: the pin goes with it, keeping its place along the wall
  const w = f2.walls[wallId]!;
  const f3 = moveVertex(moveVertex(f2, w.a, { x: 0, y: 2 }), w.b, { x: 4, y: 2 });
  const moved = photoPin(f3, f3.photos[id]!);
  assert.ok(Math.abs(moved.x - 3) < 1e-9 && Math.abs(moved.y - 2) < 1e-9);
});

test('a photo can be pinned to a door, to a room, or set free again', () => {
  const { floor: f0, roomId } = addRectRoom(createFloor('F'), { x: 0, y: 0, width: 4, length: 3 });
  const wallId = roomEdgeWalls(f0, f0.rooms[roomId]!)[0]!.id;
  const { floor: f1, openingId: doorId } = addOpening(f0, wallId, 'door', 1, { width: 0.9 });   // 1 m along the wall
  const { floor: f2, id } = addPhoto(f1, { name: '', dataUrl: JPEG, x: 0, y: 0, subjectId: null, note: '' });

  const onDoor = setPhotoAnchor(f2, id, 'opening', doorId);
  assert.deepEqual(photoPin(onDoor, onDoor.photos[id]!), { x: 1, y: 0 });

  const inRoom = setPhotoAnchor(onDoor, id, 'room', roomId);
  assert.deepEqual(photoPin(inRoom, inRoom.photos[id]!), { x: 2, y: 1.5 });   // the room's centre

  const free = setPhotoAnchor(inRoom, id, 'point', null);
  assert.equal(free.photos[id]!.anchor, 'point');
  assert.deepEqual(photoPin(free, free.photos[id]!), { x: 2, y: 1.5 });       // stays where it was pinned

  assert.throws(() => setPhotoAnchor(f2, id, 'wall', 'nope'), (e: GeometryError) => e.code === 'missing');
  assert.throws(() => setPhotoAnchor(f2, id, 'room', null), (e: GeometryError) => e.code === 'photo');
});

// ---------------------------------------------------------------------------------------------
// measuring on the photo itself
// ---------------------------------------------------------------------------------------------

const withPhoto = () => {
  const { floor, id } = addPhoto(createFloor('F'), { name: 'Wall', dataUrl: JPEG, x: 0, y: 0, subjectId: null, note: '', aspect: 0.75 });
  return { floor, id };
};

test('a line drawn on a photo takes the length you measured, and sets the photo scale', () => {
  const { floor: f0, id } = withPhoto();
  // a line across half the image width
  const { floor: f1, id: m1 } = addPhotoMark(f0, id, { kind: 'measure', a: { x: 0.2, y: 0.5 }, b: { x: 0.7, y: 0.5 }, text: '', length: null, color: '#e03131' });
  assert.equal(f1.photos[id]!.scale, null);
  assert.deepEqual(markLength(f1.photos[id]!, f1.photos[id]!.marks[0]!), { metres: null, exact: false });

  const f2 = setPhotoMarkLength(f1, id, m1, 0.6);           // that half-width is 60 cm
  assert.ok(Math.abs(f2.photos[id]!.scale! - 1.2) < 1e-9);  // so the whole width is 1.2 m
  assert.deepEqual(markLength(f2.photos[id]!, f2.photos[id]!.marks[0]!), { metres: 0.6, exact: true });

  // a second line is read off that scale, and is reported as approximate
  const { floor: f3, id: m2 } = addPhotoMark(f2, id, { kind: 'measure', a: { x: 0.1, y: 0.2 }, b: { x: 0.35, y: 0.2 }, text: '', length: null, color: '#e03131' });
  const got = markLength(f3.photos[id]!, f3.photos[id]!.marks.find((m) => m.id === m2)!);
  assert.ok(Math.abs(got.metres! - 0.3) < 1e-9);
  assert.equal(got.exact, false);

  // measuring the second line too overrides the estimate; clearing the first keeps a scale from the second
  const f4 = setPhotoMarkLength(f3, id, m2, 0.34);
  assert.deepEqual(markLength(f4.photos[id]!, f4.photos[id]!.marks.find((m) => m.id === m2)!), { metres: 0.34, exact: true });
  const f5 = setPhotoMarkLength(f4, id, m1, null);
  assert.ok(Math.abs(f5.photos[id]!.scale! - 1.36) < 1e-9);
  // and once no line is measured there is no scale at all
  const f6 = setPhotoMarkLength(f5, id, m2, null);
  assert.equal(f6.photos[id]!.scale, null);
});

test('a photo that is not square measures the same in both directions', () => {
  const { floor: f0, id } = withPhoto();                    // aspect 0.75: 4:3
  // the same number of pixels across and down: 0.4 of the width, 0.4/0.75 of the height
  const { floor: f1, id: across } = addPhotoMark(f0, id, { kind: 'measure', a: { x: 0.1, y: 0.5 }, b: { x: 0.5, y: 0.5 }, text: '', length: null, color: '#e03131' });
  const f2 = setPhotoMarkLength(f1, id, across, 1);
  const { floor: f3, id: down } = addPhotoMark(f2, id, { kind: 'measure', a: { x: 0.5, y: 0.1 }, b: { x: 0.5, y: 0.1 + 0.4 / 0.75 }, text: '', length: null, color: '#e03131' });
  const got = markLength(f3.photos[id]!, f3.photos[id]!.marks.find((m) => m.id === down)!);
  assert.ok(Math.abs(got.metres! - 1) < 1e-9);
});

test('arrows and notes live on the photo too, and only lines carry a length', () => {
  const { floor: f0, id } = withPhoto();
  const { floor: f1, id: note } = addPhotoMark(f0, id, { kind: 'note', a: { x: 0.3, y: 0.3 }, b: { x: 0.3, y: 0.3 }, text: 'hole for fan', length: null, color: '#2f9e44' });
  const { floor: f2 } = addPhotoMark(f1, id, { kind: 'arrow', a: { x: 0.1, y: 0.1 }, b: { x: 0.4, y: 0.35 }, text: '', length: null, color: '#1971c2' });
  assert.equal(f2.photos[id]!.marks.length, 2);
  assert.throws(() => setPhotoMarkLength(f2, id, note, 1), (e: GeometryError) => e.code === 'photoMark');
  assert.throws(() => addPhotoMark(f2, id, { kind: 'measure', a: { x: 0.5, y: 0.5 }, b: { x: 0.505, y: 0.5 }, text: '', length: null, color: '#e03131' }), (e: GeometryError) => e.code === 'photoMark');

  const edited = updatePhotoMark(f2, id, note, { text: 'hole for the fan' });
  assert.equal(edited.photos[id]!.marks[0]!.text, 'hole for the fan');
  assert.equal(deletePhotoMark(edited, id, note).photos[id]!.marks.length, 1);
  assert.throws(() => updatePhotoMark(f2, id, 'nope', { text: 'x' }), (e: GeometryError) => e.code === 'missing');
});

test('clearing the scale leaves the marks but no lengths', () => {
  const { floor: f0, id } = withPhoto();
  const { floor: f1, id: m } = addPhotoMark(f0, id, { kind: 'measure', a: { x: 0.2, y: 0.5 }, b: { x: 0.8, y: 0.5 }, text: '', length: null, color: '#e03131' });
  const f2 = clearPhotoScale(setPhotoMarkLength(f1, id, m, 1.5), id);
  assert.equal(f2.photos[id]!.scale, null);
  assert.equal(f2.photos[id]!.marks.length, 1);
  assert.equal(f2.photos[id]!.marks[0]!.length, null);
});

test('marks and pins survive a save, and a project saved before them still loads', () => {
  const { floor: f0, roomId } = addRectRoom(createFloor('F'), { x: 0, y: 0, width: 4, length: 3 });
  const { floor: f1, id } = addPhoto(f0, { name: 'Wall', dataUrl: JPEG, x: 1, y: 0, subjectId: null, note: '', aspect: 0.75 });
  const f2 = setPhotoAnchor(f1, id, 'room', roomId);
  const { floor: f3, id: m } = addPhotoMark(f2, id, { kind: 'measure', a: { x: 0.1, y: 0.5 }, b: { x: 0.6, y: 0.5 }, text: '', length: null, color: '#e03131' });
  const f4 = setPhotoMarkLength(f3, id, m, 0.9);

  const p = createProject('P');
  const back = parseProject(JSON.parse(JSON.stringify({ ...p, floors: [f4] })));
  const ph = back.floors[0]!.photos[id]!;
  assert.equal(ph.anchor, 'room');
  assert.equal(ph.marks.length, 1);
  assert.equal(ph.marks[0]!.length, 0.9);
  assert.ok(Math.abs(ph.scale! - 1.8) < 1e-9);

  // a project saved before photos could be pinned or measured
  const old = JSON.parse(JSON.stringify({ ...p, floors: [f4] }));
  for (const o of Object.values(old.floors[0].photos) as Record<string, unknown>[]) { delete o.anchor; delete o.anchorT; delete o.marks; delete o.scale; delete o.aspect; }
  const up = migrateProject(old).floors[0]!.photos[id]!;
  assert.equal(up.anchor, 'point');
  assert.deepEqual(up.marks, []);
  assert.equal(up.scale, null);
  assert.ok(up.aspect > 0);
  assert.deepEqual(photoPin(migrateProject(old).floors[0]!, up), { x: up.x, y: up.y });   // falls back to its own point
});
