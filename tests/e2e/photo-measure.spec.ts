/** Pinning a photo to a wall / door / room, and measuring on the photo itself. */
import { test, expect, type Page } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const c = document.createElement('canvas'); c.width = 800; c.height = 600;
    const ctx = c.getContext('2d')!;
    const paint = () => { ctx.fillStyle = '#9aa7b4'; ctx.fillRect(0, 0, 800, 600); ctx.fillStyle = '#fff'; ctx.fillRect(60, 60, 300, 180); requestAnimationFrame(paint); };
    paint();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => (c as any).captureStream(30) } });
  });
});

async function toScreen(page: Page, p: { x: number; y: number }) {
  const c = page.getByTestId('plan-canvas'); const box = (await c.boundingBox())!; const v = JSON.parse((await c.getAttribute('data-view'))!);
  return { x: box.x + p.x * v.scale + v.ox, y: box.y + p.y * v.scale + v.oy };
}
const clickWorld = async (page: Page, p: { x: number; y: number }) => { const s = await toScreen(page, p); await page.mouse.click(s.x, s.y); };
const floorNow = async (page: Page) => (await page.evaluate(() => (window as any).__planforge.getState())).project.floors[0];
const photoNow = async (page: Page) => Object.values((await floorNow(page)).photos)[0] as any;

async function plan(page: Page, name: string) {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill(name);
  await page.getByTestId('project-submit').click();
  await page.getByTestId('room-dialog-open').click();
  await page.getByTestId('room-width').fill('4');
  await page.getByTestId('room-length').fill('3');
  await page.getByTestId('room-create').click();
}

async function shoot(page: Page, at: { x: number; y: number }) {
  await page.getByTestId('tool-photo').click();
  await clickWorld(page, at);
  await expect(page.getByTestId('camera-dialog')).toBeVisible();
  await page.getByTestId('camera-shutter').click();
  await page.getByTestId('camera-use').click();
  await expect(page.getByTestId('inspector-photo')).toBeVisible();
}

test('a photo taken on a wall is pinned to it and travels with it', async ({ page }) => {
  await plan(page, 'Pinning');
  // the bottom wall of the room runs (0,0) → (4,0): shoot straight at it
  await shoot(page, { x: 3, y: 0 });

  let ph = await photoNow(page);
  expect(ph.anchor).toBe('wall');
  expect(Math.abs(ph.anchorT - 0.75)).toBeLessThan(0.03);
  await expect(page.getByTestId('photo-anchor')).toContainText('Wall');

  // drag the wall down by a metre; the pin stays on it
  await page.getByTestId('tool-select').click();
  const from = await toScreen(page, { x: 2, y: 0 });
  const to = await toScreen(page, { x: 2, y: 1 });
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();

  const f = await floorNow(page);
  ph = Object.values(f.photos)[0] as any;
  const w = f.walls[ph.subjectId];
  const a = f.vertices[w.a], b = f.vertices[w.b];
  expect(Math.abs(a.y - 1)).toBeLessThan(0.05);                        // the wall moved
  const pin = { x: a.x + (b.x - a.x) * ph.anchorT, y: a.y + (b.y - a.y) * ph.anchorT };
  expect(Math.abs(pin.y - a.y)).toBeLessThan(1e-6);                    // and the pin is still on it
});

test('a photo taken inside a room is a free pin, and can be pinned to the room or a wall afterwards', async ({ page }) => {
  await plan(page, 'Pin to room');
  await shoot(page, { x: 2, y: 1.5 });                                  // inside the room, over no wall
  await expect(page.getByTestId('photo-anchor')).toContainText('A point on the plan');
  let ph = await photoNow(page);
  expect(ph.anchor).toBe('point');
  expect(Math.abs(ph.x - 2)).toBeLessThan(0.05);                        // pinned where it was taken

  // pin it to the room by tapping inside it
  await page.getByTestId('photo-pin').click();
  await expect(page.getByTestId('photo-pin-hint')).toBeVisible();
  await clickWorld(page, { x: 1, y: 1.2 });
  await expect(page.getByTestId('photo-anchor')).toContainText('Room 1');
  expect((await photoNow(page)).anchor).toBe('room');

  // and then to a wall, or free again
  await page.getByTestId('photo-pin').click();
  await clickWorld(page, { x: 0, y: 1.5 });                             // the left wall
  await expect(page.getByTestId('photo-anchor')).toContainText('Wall');
  ph = await photoNow(page);
  expect(ph.anchor).toBe('wall');

  await page.getByTestId('photo-unpin').click();
  await expect(page.getByTestId('photo-anchor')).toContainText('A point on the plan');
  expect((await photoNow(page)).anchor).toBe('point');
});

test('measure on the photo: one known line gives every other line its length', async ({ page }) => {
  await plan(page, 'Photo measure');
  await shoot(page, { x: 2, y: 1.5 });

  await page.getByTestId('photo-open').click();
  await expect(page.getByTestId('photo-dialog')).toBeVisible();
  await expect(page.getByTestId('photo-scale')).toContainText('No scale yet');

  const box = async () => (await page.getByTestId('photo-canvas').locator('img').boundingBox())!;
  const at = async (fx: number, fy: number) => { const b = await box(); return { x: b.x + b.width * fx, y: b.y + b.height * fy }; };
  const drag = async (x1: number, y1: number, x2: number, y2: number) => {
    const a = await at(x1, y1), b = await at(x2, y2);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 10 }); await page.mouse.up();
  };

  // a line across half the width, told it is 60 cm
  await drag(0.2, 0.5, 0.7, 0.5);
  await expect(page.getByTestId('photo-length-row')).toBeVisible();
  await page.getByTestId('photo-length-input').fill('60 cm');
  await page.getByTestId('photo-length-input').press('Enter');
  await expect(page.getByTestId('photo-scale')).toContainText('Scale set');

  let ph = await photoNow(page);
  expect(ph.marks).toHaveLength(1);
  expect(Math.abs(ph.marks[0].length - 0.6)).toBeLessThan(0.02);
  expect(Math.abs(ph.scale - 1.2)).toBeLessThan(0.05);                  // the photo is 1.2 m across

  // a second line, a quarter of the width: read off that scale, and marked approximate
  await page.getByTestId('photo-tool-measure').click();
  await drag(0.1, 0.2, 0.35, 0.2);
  ph = await photoNow(page);
  expect(ph.marks).toHaveLength(2);
  const second = ph.marks[1];
  expect(second.length).toBeNull();
  await expect(page.getByTestId(`photo-length-${second.id}`)).toContainText('≈');
  await expect(page.getByTestId(`photo-length-${second.id}`)).toContainText('0.30');

  // a note and an arrow, as on a site photo
  await page.getByTestId('photo-tool-note').click();
  const n = await at(0.55, 0.25); await page.mouse.click(n.x, n.y);
  await page.getByTestId('photo-mark-text').fill('hole for fan');
  await page.getByTestId('photo-tool-arrow').click();
  await drag(0.8, 0.1, 0.6, 0.3);
  ph = await photoNow(page);
  expect(ph.marks.map((m: any) => m.kind)).toEqual(['measure', 'measure', 'note', 'arrow']);
  expect(ph.marks[2].text).toBe('hole for fan');

  // the measurements survive closing the photo, and the plan shows how many it carries
  await page.getByTestId('photo-done').click();
  await expect(page.getByTestId('photo-marks-count')).toContainText('4');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByTestId('editor')).toBeVisible();
  expect((await photoNow(page)).marks).toHaveLength(4);
});

test('clearing the scale leaves the drawing but no estimated lengths', async ({ page }) => {
  await plan(page, 'Scale');
  await shoot(page, { x: 2, y: 1.5 });
  await page.getByTestId('photo-open').click();
  const b = (await page.getByTestId('photo-canvas').locator('img').boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.6); await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.6, { steps: 10 }); await page.mouse.up();
  await page.getByTestId('photo-length-input').fill('1.5');
  await page.getByTestId('photo-length-input').press('Enter');
  await expect(page.getByTestId('photo-scale')).toContainText('Scale set');

  await page.getByTestId('photo-scale-clear').click();
  await expect(page.getByTestId('photo-scale')).toContainText('No scale yet');
  const ph = await photoNow(page);
  expect(ph.scale).toBeNull();
  expect(ph.marks).toHaveLength(1);
  expect(ph.marks[0].length).toBeNull();

  // and a mark can be picked up and deleted from the photo
  await page.getByTestId('photo-tool-select').click();
  await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.6);     // tap the line itself
  await expect(page.getByTestId(`photo-mark-${ph.marks[0].id}`)).toHaveClass(/on/);
  await page.getByTestId('photo-mark-delete').click();
  expect((await photoNow(page)).marks).toHaveLength(0);
});

test('the photo can be saved as a picture with the measurements drawn on it', async ({ page }) => {
  await plan(page, 'Save image');
  await shoot(page, { x: 2, y: 1.5 });
  await page.getByTestId('photo-name').fill('Kitchen wall');
  await page.getByTestId('photo-name').blur();
  await page.getByTestId('photo-open').click();

  const b = (await page.getByTestId('photo-canvas').locator('img').boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.7); await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.7, { steps: 10 }); await page.mouse.up();
  await page.getByTestId('photo-length-input').fill('1.8');
  await page.getByTestId('photo-length-input').press('Enter');
  await page.getByTestId('photo-tool-note').click();
  await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.3);
  await page.getByTestId('photo-mark-text').fill('hole for fan');

  // no share sheet in this browser, so it comes back as a download
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('photo-save-image').click(),
  ]);
  expect(dl.suggestedFilename()).toBe('Kitchen wall.jpg');
  const path = await dl.path();
  const buf = await (await import('node:fs/promises')).readFile(path!);
  expect(buf.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));   // a real JPEG
  expect(buf.length).toBeGreaterThan(8000);                              // the picture itself, not a stub

  // the same button is on the photo's panel, without opening the measuring view
  await page.getByTestId('photo-done').click();
  const [dl2] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('photo-save-image-panel').click(),
  ]);
  expect(dl2.suggestedFilename()).toBe('Kitchen wall.jpg');
});
