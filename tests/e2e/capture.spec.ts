/** Measuring a room wall by wall: arrows for the direction, a length for each wall. */
import { test, expect, type Page } from 'playwright/test';

async function toScreen(page: Page, p: { x: number; y: number }) {
  const c = page.getByTestId('plan-canvas'); const box = (await c.boundingBox())!; const v = JSON.parse((await c.getAttribute('data-view'))!);
  return { x: box.x + p.x * v.scale + v.ox, y: box.y + p.y * v.scale + v.oy };
}
const clickWorld = async (page: Page, p: { x: number; y: number }) => { const s = await toScreen(page, p); await page.mouse.click(s.x, s.y); };
const state = (page: Page) => page.evaluate(() => (window as any).__planforge.getState());

async function wall(page: Page, dir: number, length: string) {
  await page.getByTestId(`capture-dir-${dir}`).click();
  await page.getByTestId('capture-length').fill(length);
  await page.getByTestId('capture-length').press('Enter');
}

test('walk a room: direction arrows and a length per wall, closing itself at the start', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill('Walked');
  await page.getByTestId('project-submit').click();

  await page.getByTestId('tool-capture').click();
  await expect(page.getByTestId('capture-start')).toBeVisible();
  await clickWorld(page, { x: 0, y: 0 });                       // the corner I am standing in
  await expect(page.getByTestId('capture-bar')).toBeVisible();
  await expect(page.getByTestId('capture-count')).toContainText('1');

  // 4.18 east, then the next direction is offered on its own (a right turn)
  await wall(page, 0, '4.18');
  await expect(page.getByTestId('capture-count')).toContainText('2');
  await expect(page.getByTestId('capture-dir-90')).toHaveClass(/primary/);
  await page.getByTestId('capture-length').fill('3.35');
  await page.getByTestId('capture-length').press('Enter');      // takes the offered direction
  await expect(page.getByTestId('capture-close')).toBeVisible();

  await wall(page, 180, '4.18');
  // the last wall lands back on the start, so the room closes itself
  await wall(page, 270, '3.35');
  await expect(page.getByTestId('capture-bar')).toBeHidden();
  await expect(page.getByTestId('inspector-room')).toBeVisible();
  await expect(page.getByTestId('room-area')).toHaveText('14.00 m²');

  const f = (await state(page)).project.floors[0];
  expect(Object.keys(f.rooms)).toHaveLength(1);
  expect(Object.keys(f.walls)).toHaveLength(4);
  expect(Object.values(f.rooms)[0] as any).toHaveProperty('vertexIds');
  // one undo takes the measured room back out
  await page.keyboard.press('Control+z');
  expect(Object.keys((await state(page)).project.floors[0].rooms)).toHaveLength(0);
});

test('three walls and Close room: the fourth side is worked out, and a wall can be taken back', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill('Closed');
  await page.getByTestId('project-submit').click();
  await page.getByTestId('tool-capture').click();
  await clickWorld(page, { x: 0, y: 0 });

  await wall(page, 0, '5');
  await wall(page, 90, '3');
  await wall(page, 180, '2');
  await expect(page.getByTestId('capture-count')).toContainText('4');
  // undo the last wall, then put a different one in
  await page.getByTestId('capture-undo').click();
  await expect(page.getByTestId('capture-count')).toContainText('3');
  await wall(page, 180, '5');
  await page.getByTestId('capture-close').click();
  await expect(page.getByTestId('room-area')).toHaveText('15.00 m²');

  // measuring a second room starts from its own corner
  await page.getByTestId('tool-capture').click();
  await clickWorld(page, { x: 6, y: 0 });
  await wall(page, 0, '2');
  await wall(page, 90, '2');
  await wall(page, 180, '2');
  await wall(page, 270, '2');
  await expect(page.getByTestId('room-area')).toHaveText('4.00 m²');
  expect(Object.keys((await state(page)).project.floors[0].rooms)).toHaveLength(2);
});

test('the laser takes each wall as it is measured', async ({ page }) => {
  await page.addInitScript(() => {
    const ch = new EventTarget() as any;
    ch.startNotifications = async () => ch;
    ch.writeValue = async () => {};
    const server = { connected: true, connect: async () => server, disconnect() {}, getPrimaryService: async () => ({ getCharacteristic: async () => ch }) };
    const device = Object.assign(new EventTarget(), { id: 'glm', name: 'GLM 50-27 CG', gatt: server });
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => device } });
    (window as any).__mockGlm = {
      emit(m: number) {
        const body = new Uint8Array(19);
        body.set([0xc0, 0x55, 0x10, 0x06, 0x08, 0x02, 0x08]);
        new DataView(body.buffer).setFloat32(7, m, true);
        let c = 0xaa;
        for (const x of body) { c ^= x; for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0xa6) & 0xff : (c << 1) & 0xff; }
        const b = new Uint8Array([...body, c]);
        ch.value = new DataView(b.buffer); ch.dispatchEvent(new Event('characteristicvaluechanged'));
      },
    };
  });
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill('Laser walk');
  await page.getByTestId('project-submit').click();
  await page.getByTestId('laser-open').click();
  await page.getByTestId('laser-connect').click();
  await expect(page.getByTestId('laser-status')).toContainText('Connected');
  await page.getByTestId('laser-open').click();

  await page.getByTestId('tool-capture').click();
  await clickWorld(page, { x: 0, y: 0 });
  for (const m of [3.6, 2.8, 3.6, 2.8]) await page.evaluate((x) => (window as any).__mockGlm.emit(x), m);
  await expect(page.getByTestId('room-area')).toHaveText('10.08 m²');
});
