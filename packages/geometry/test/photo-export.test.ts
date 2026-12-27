import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFloor, addPhoto, addPhotoMark, setPhotoMarkLength, formatLength } from '../src/index';
import { photoDrawing, photoFileName } from '../../cad-io/src/photo-export';

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const fmt = (m: number) => formatLength(m, 'm', 2);

/** a 4:3 photo with a measured line, an estimated line, an arrow and a note */
function marked() {
  const { floor: f0, id } = addPhoto(createFloor('F'), { name: 'Kitchen wall', dataUrl: JPEG, x: 0, y: 0, subjectId: null, note: '', aspect: 0.75 });
  const { floor: f1, id: m1 } = addPhotoMark(f0, id, { kind: 'measure', a: { x: 0.2, y: 0.8 }, b: { x: 0.7, y: 0.8 }, text: '', length: null, color: '#e03131' });
  const f2 = setPhotoMarkLength(f1, id, m1, 0.6);                       // half the width is 60 cm
  const { floor: f3 } = addPhotoMark(f2, id, { kind: 'measure', a: { x: 0.1, y: 0.2 }, b: { x: 0.35, y: 0.2 }, text: '', length: null, color: '#e03131' });
  const { floor: f4 } = addPhotoMark(f3, id, { kind: 'arrow', a: { x: 0.9, y: 0.1 }, b: { x: 0.6, y: 0.3 }, text: '', length: null, color: '#1971c2' });
  const { floor: f5 } = addPhotoMark(f4, id, { kind: 'note', a: { x: 0.5, y: 0.45 }, b: { x: 0.5, y: 0.45 }, text: 'hole for fan', length: null, color: '#2f9e44' });
  return f5.photos[id]!;
}

test('the exported photo carries every line, arrow and note in the right place', () => {
  const ph = marked();
  const d = photoDrawing(ph, 1600, 1200, fmt);
  assert.equal(d.width, 1600);
  assert.equal(d.lines.length, 3);                                      // two measurements and the arrow

  const [measured, estimated, arrow] = d.lines;
  assert.deepEqual([measured!.x1, measured!.y1, measured!.x2, measured!.y2], [320, 960, 1120, 960]);
  assert.equal(measured!.arrowStart, true);                             // a measurement points both ways
  assert.equal(measured!.arrowEnd, true);
  assert.equal(estimated!.color, '#e03131');
  assert.equal(arrow!.arrowStart, false);                               // an arrow points one way
  assert.equal(arrow!.arrowEnd, true);
  assert.ok(arrow!.head > 8 && arrow!.width >= 2);

  // labels: the measured length, the estimated one marked ≈, and the note — the arrow has none
  assert.equal(d.labels.length, 3);
  const [l1, l2, note] = d.labels;
  assert.ok(Math.abs(l1!.x - 720) < 1e-6 && l1!.y === 960);              // centred on its line
  assert.equal(l1!.text, '0.60 m');
  assert.equal(l1!.approx, false);
  assert.equal(l2!.text, '≈ 0.30 m');
  assert.equal(l2!.approx, true);
  assert.equal(note!.note, true);
  assert.equal(note!.text, 'hole for fan');
  assert.deepEqual([note!.x, note!.y], [800, 540]);
  assert.ok(d.labels.every((l) => l.fontSize >= 12));
});

test('the drawing scales with the picture, and an unmeasured photo gets no lengths', () => {
  const ph = marked();
  const big = photoDrawing(ph, 2000, 1500, fmt);
  const small = photoDrawing(ph, 800, 600, fmt);
  assert.ok(big.labels[0]!.fontSize > small.labels[0]!.fontSize);       // readable at either size
  assert.equal(big.lines[0]!.x1 / 2000, small.lines[0]!.x1 / 800);      // the same place on the photo

  const bare = photoDrawing({ ...ph, scale: null, marks: ph.marks.map((m) => ({ ...m, length: null })) }, 1600, 1200, fmt);
  assert.equal(bare.lines.length, 3);                                   // the drawing stays
  assert.equal(bare.labels.length, 1);                                  // only the note, no made-up lengths
  assert.equal(bare.labels[0]!.note, true);
});

test('the exported file is named after the photo, whatever the name holds', () => {
  const ph = marked();
  assert.equal(photoFileName(ph), 'Kitchen wall.jpg');
  assert.equal(photoFileName({ ...ph, name: 'קיר מטבח' }), 'קיר מטבח.jpg');
  assert.equal(photoFileName({ ...ph, name: 'a/b:c*?' }), 'a-b-c-.jpg');
  assert.equal(photoFileName({ ...ph, name: '' }), 'photo.jpg');
});
