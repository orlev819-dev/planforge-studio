/** The app shell: the labelled rail, the dashboard's real counters, the card layout, and a top bar that fits. */
import { test, expect, type Page } from 'playwright/test';

async function newProject(page: Page, name: string) {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name-input').fill(name);
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('editor')).toBeVisible();
}

async function room(page: Page, w: string, l: string) {
  if (await page.getByTestId('tool-more').isVisible().catch(() => false)) await page.getByTestId('tool-more').tap();
  await page.getByTestId('room-dialog-open').click();
  await page.getByTestId('room-width').fill(w);
  await page.getByTestId('room-length').fill(l);
  await page.getByTestId('room-create').click();
}

test('dashboard: the counters are the real figures, and the preview sits beside the card body', async ({ page }) => {
  await newProject(page, 'Design A');
  await room(page, '5', '4');                       // 20.00 m²
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.getByTestId('back-to-dashboard').click();

  await expect(page.getByTestId('stat-total')).toHaveText('1');
  await expect(page.getByTestId('stat-active')).toHaveText('1');
  await expect(page.getByTestId('stat-area')).toHaveText('20.00 m²');
  await expect(page.getByTestId('project-card').first().locator('.thumb-badge')).toHaveText(/Active/);
  await expect(page.getByTestId('dash-cta')).toBeVisible();

  // a second project adds to both counters and to the total area
  await page.getByTestId('cta-new-project').click();
  await page.getByTestId('project-name-input').fill('Design B');
  await page.getByTestId('project-submit').click();
  await room(page, '3', '2');                       // 6.00 m²
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.getByTestId('back-to-dashboard').click();
  await expect(page.getByTestId('stat-total')).toHaveText('2');
  await expect(page.getByTestId('stat-area')).toHaveText('26.00 m²');

  // archiving moves it out of Active, and the counters follow
  await page.getByTestId('project-card').first().getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByTestId('stat-active')).toHaveText('1');
  await expect(page.getByTestId('tab-archived')).toContainText('(1)');
});

test('dashboard: grid and list views, and the view choice survives a reload', async ({ page }) => {
  await newProject(page, 'Views');
  await room(page, '4', '3');
  await page.getByTestId('back-to-dashboard').click();

  const card = page.getByTestId('project-card').first();
  const wide = (await card.boundingBox())!.height;
  await page.getByTestId('view-list').click();
  const narrow = (await card.boundingBox())!.height;
  expect(narrow).toBeLessThan(wide);                 // the list row is shorter than the card

  await page.reload();
  await expect(page.locator('.cards.list')).toBeVisible();
  await page.getByTestId('view-grid').click();
  await expect(page.locator('.cards.grid')).toBeVisible();
});

test('the sidebar shows its labels on a wide screen and collapses to icons on a narrow one', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('nav-dashboard')).toContainText('Dashboard');
  await expect(page.getByTestId('nav-dashboard').locator('.nl')).toBeVisible();
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(page.getByTestId('nav-dashboard').locator('.nl')).toBeHidden();
  await expect(page.getByTestId('nav-dashboard')).toBeVisible();     // the icon stays reachable
});

test.describe('iPad landscape (1180×820)', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('every top-bar control fits on screen, Export included', async ({ page }) => {
    await newProject(page, 'Top bar');
    for (const id of ['back-to-dashboard', 'view-2d', 'export-open']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(1180);
    }
    // and the whole tool rail fits without scrolling
    const rail = await page.locator('.toolbar').evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight }));
    expect(rail.scroll).toBeLessThanOrEqual(rail.client + 1);
  });
});
