/** Floors as drawings of their own: renaming them from the floor bar, ordering and removing them. */
import { test, expect, type Page } from 'playwright/test';

const state = async (page: Page) => (await page.evaluate(() => (window as any).__planforge.getState())).project;

async function plan(page: Page, name: string) {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill(name);
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('editor')).toBeVisible();
}

test('a floor is renamed from the floor bar, and the name follows everywhere', async ({ page }) => {
  await plan(page, 'Naming');
  // a room on the first floor, so we can see that renaming leaves the drawing alone
  await page.getByTestId('room-dialog-open').click();
  await page.getByTestId('room-width').fill('4');
  await page.getByTestId('room-length').fill('3');
  await page.getByTestId('room-create').click();

  await page.getByTestId('floor-rename').click();
  await expect(page.getByTestId('floors-dialog')).toBeVisible();
  await page.getByTestId('floor-name-0').fill('Ground floor');
  await page.getByTestId('floors-done').click();

  await expect(page.getByTestId('floor-select')).toHaveValue(/.+/);
  await expect(page.locator('[data-testid="floor-select"] option:checked')).toHaveText('Ground floor');
  const p = await state(page);
  expect(p.floors[0].name).toBe('Ground floor');
  expect(Object.keys(p.floors[0].rooms)).toHaveLength(1);        // the drawing is untouched

  // the properties panel shows it too, and it survives a reload
  await page.getByTestId('tool-select').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.locator('[data-testid="floor-select"] option:checked')).toHaveText('Ground floor');
});

test('several named drawings in one project: add, switch, reorder, remove', async ({ page }) => {
  await plan(page, 'Drawings');
  await page.getByTestId('floor-rename').click();
  await page.getByTestId('floor-name-0').fill('Architecture');

  // two more drawings of the same level
  await page.getByTestId('floors-add').click();
  await page.getByTestId('floor-name-1').fill('Electrical');
  await page.getByTestId('floors-add').click();
  await page.getByTestId('floor-name-2').fill('Plumbing');
  await expect(page.getByTestId('floor-list').locator('li')).toHaveCount(3);

  // each one is a drawing of its own: a room drawn on Electrical stays there
  await page.getByTestId('floor-pick-1').click();
  await page.getByTestId('floors-done').click();
  await expect(page.locator('[data-testid="floor-select"] option:checked')).toHaveText('Electrical');
  await page.getByTestId('room-dialog-open').click();
  await page.getByTestId('room-width').fill('2');
  await page.getByTestId('room-length').fill('2');
  await page.getByTestId('room-create').click();
  let p = await state(page);
  expect(Object.keys(p.floors[1].rooms)).toHaveLength(1);
  expect(Object.keys(p.floors[0].rooms)).toHaveLength(0);

  // order them: Plumbing up one
  await page.getByTestId('floor-rename').click();
  await page.getByTestId('floor-up-2').click();
  p = await state(page);
  expect(p.floors.map((f: any) => f.name)).toEqual(['Architecture', 'Plumbing', 'Electrical']);
  expect(Object.keys(p.floors[2].rooms)).toHaveLength(1);        // the room moved with Electrical

  // two drawings can share a level
  await page.getByTestId('floor-elevation-1').fill('0');
  await page.getByTestId('floor-elevation-1').press('Enter');
  p = await state(page);
  expect(p.floors[1].elevation).toBe(0);

  // and one can be removed
  page.on('dialog', (d) => d.accept());
  await page.getByTestId('floor-remove-1').click();
  p = await state(page);
  expect(p.floors.map((f: any) => f.name)).toEqual(['Architecture', 'Electrical']);
  await expect(page.getByTestId('floor-remove-0')).toBeEnabled();
});

test('a floor is duplicated with its drawing, and the last floor cannot be removed', async ({ page }) => {
  await plan(page, 'Copies');
  await page.getByTestId('room-dialog-open').click();
  await page.getByTestId('room-width').fill('5');
  await page.getByTestId('room-length').fill('4');
  await page.getByTestId('room-create').click();

  await page.getByTestId('floor-rename').click();
  await expect(page.getByTestId('floor-remove-0')).toBeDisabled();  // one floor: nothing to remove
  await page.getByTestId('floor-copy-0').click();
  await expect(page.getByTestId('floor-list').locator('li')).toHaveCount(2);
  const p = await state(page);
  expect(p.floors[1].name).toBe('Floor 1 (copy)');
  expect(Object.keys(p.floors[1].rooms)).toHaveLength(1);
  expect(Object.keys(p.floors[1].rooms)[0]).not.toBe(Object.keys(p.floors[0].rooms)[0]);
  await expect(page.getByTestId('floor-remove-0')).toBeEnabled();
});
