/** The kitchen designer, end to end in the real editor. */
import { test, expect, type Page } from 'playwright/test';

const state = (page: Page) => page.evaluate(() => (window as any).__planforge.getState());
const furniture = async (page: Page) => Object.values((await state(page)).project.floors[0].furniture) as any[];

test('fit a kitchen to a room: preview, place, undo, re-fit, clear', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill('Kitchen');
  await page.getByTestId('project-submit').click();
  await page.getByTestId('room-dialog-open').click();
  await page.getByTestId('room-dialog-name').fill('Kitchen');
  await page.getByTestId('room-width').fill('4');
  await page.getByTestId('room-length').fill('3');
  await page.getByTestId('room-create').click();
  await expect(page.getByTestId('room-area')).toHaveText('12.00 m²');

  // the designer previews what will fit before anything is placed
  await page.getByTestId('room-kitchen').click();
  await expect(page.getByTestId('kitchen-dialog')).toBeVisible();
  await expect(page.getByTestId('kitchen-summary')).toContainText('Base unit');
  await expect(page.getByTestId('kitchen-summary')).toContainText('worktop');
  expect(await furniture(page)).toHaveLength(0);          // nothing placed yet

  // a dark finish and an L layout, then place it
  await page.getByTestId('kitchen-layout').selectOption('l');
  await page.getByTestId('kitchen-finish-2f3337').click();
  await page.getByTestId('kitchen-apply').click();
  await expect(page.getByTestId('kitchen-dialog')).toBeHidden();
  let items = await furniture(page);
  expect(items.length).toBeGreaterThan(8);
  expect(items.some((f) => f.meta.shape === 'kitchen-base' && f.color === '#2f3337')).toBe(true);
  expect(items.some((f) => f.meta.shape === 'counter')).toBe(true);
  expect(items.some((f) => f.meta.shape === 'kitchen-upper')).toBe(true);
  expect(items.some((f) => f.meta.shape === 'sink')).toBe(true);
  expect(items.some((f) => f.meta.shape === 'fridge')).toBe(true);
  expect(items.every((f) => f.meta.kitchen)).toBe(true);
  // two runs: objects on more than one axis
  expect(new Set(items.map((f) => Math.round(f.rotation))).size).toBeGreaterThan(1);

  // it is one undoable step
  await page.keyboard.press('Control+z');
  expect(await furniture(page)).toHaveLength(0);
  await page.keyboard.press('Control+y');
  expect((await furniture(page)).length).toBe(items.length);

  // it all shows up in 3D
  await page.getByTestId('view-3d').click();
  await page.waitForTimeout(500);
  expect(Number(((await page.getByTestId('viewer-stats').textContent()) ?? '0').split(' ')[0])).toBeGreaterThan(20);
  await page.getByTestId('view-2d').click();
  await page.waitForTimeout(300);

  // survives a reload, and the room panel can clear it again
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByTestId('editor')).toBeVisible();
  const c = page.getByTestId('plan-canvas');
  const box = (await c.boundingBox())!; const v = JSON.parse((await c.getAttribute('data-view'))!);
  await page.mouse.click(box.x + 2 * v.scale + v.ox, box.y + 1.5 * v.scale + v.oy);
  await expect(page.getByTestId('inspector-room')).toBeVisible();
  await page.getByTestId('room-kitchen-clear').click();
  expect(await furniture(page)).toHaveLength(0);
});
