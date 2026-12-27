/** The project card: its plan preview has to stay inside the card. */
import { test, expect, type Page } from 'playwright/test';

async function toScreen(page: Page, p: { x: number; y: number }) {
  const c = page.getByTestId('plan-canvas'); const box = (await c.boundingBox())!; const v = JSON.parse((await c.getAttribute('data-view'))!);
  return { x: box.x + p.x * v.scale + v.ox, y: box.y + p.y * v.scale + v.oy };
}

test('the plan preview fits its card, whatever is on the plan', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill('Cache check');
  await page.getByTestId('project-submit').click();
  await page.getByTestId('room-dialog-open').click();
  await page.getByTestId('room-width').fill('2.4');
  await page.getByTestId('room-length').fill('2.4');
  await page.getByTestId('room-create').click();
  // a stray wall as well, so the preview is not just one tidy rectangle
  await page.getByTestId('tool-wall').click();
  const a = await toScreen(page, { x: 0.4, y: 1.0 }); await page.mouse.click(a.x, a.y);
  const b = await toScreen(page, { x: 1.8, y: 1.0 }); await page.mouse.click(b.x, b.y);
  await page.getByTestId('tool-select').click();
  await expect(page.getByTestId('save-state')).toHaveText('Saved');

  await page.getByTestId('back-to-dashboard').click();
  const card = page.getByTestId('project-card').first();
  await expect(card).toBeVisible();
  const img = card.locator('.thumb img');
  await expect(img).toBeVisible();

  const cb = (await card.boundingBox())!;
  const ib = (await img.boundingBox())!;
  const tb = (await card.locator('.thumb').boundingBox())!;
  // the preview sits inside its own box, not over the title and buttons
  expect(ib.x).toBeGreaterThanOrEqual(tb.x - 1);
  expect(ib.y).toBeGreaterThanOrEqual(tb.y - 1);
  expect(ib.x + ib.width).toBeLessThanOrEqual(tb.x + tb.width + 1);
  expect(ib.y + ib.height).toBeLessThanOrEqual(tb.y + tb.height + 1);
  // the box itself is a card-sized box, not one stretched to the drawing's paper size
  expect(tb.height).toBeLessThanOrEqual(cb.height + 1);
  expect(cb.width).toBeLessThanOrEqual(900);
  expect(cb.height).toBeLessThanOrEqual(520);
  // and the card body sits beside the preview, clear of it
  const bb = (await card.locator('.card-body').boundingBox())!;
  expect(bb.x).toBeGreaterThanOrEqual(tb.x + tb.width - 1);
  await expect(card.getByTestId('open-project')).toBeVisible();
});
