import { test, expect, type Page } from '@playwright/test';

async function checkOverview(page: Page, portrait = false) {
  const canvas = page.locator('canvas');
  // A resize first changes the CSS box, then the drawing buffer and lens.
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width < el.height), { timeout: 45000 }).toBe(portrait);
  await expect(canvas).toHaveAttribute('data-camera-moving', 'false', { timeout: 45000 });
  await expect(canvas).toHaveAttribute('data-camera-type', 'PerspectiveCamera');
  await expect(canvas).toHaveAttribute('data-camera-fov', '50');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.locator('body').innerText()).not.toMatch(/\p{Script=Han}/u);
  const campus = page.getByRole('region', { name: '3D warehouse campus' });
  const centers = [];
  for (const id of ['03', '02', '01']) {
    const label = campus.getByRole('button', { name: `Warehouse ${id}`, exact: true });
    await expect(label).toBeVisible();
    if (portrait) await expect(label).toHaveText(id, { useInnerText: true });
    const box = (await label.boundingBox())!;
    // Check actual edges. Chromium rounds intersection ratios on projected HTML labels.
    const viewport = page.viewportSize()!;
    expect(Math.min(box.x, box.y)).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    centers.push({ x: box.x + box.width / 2, right: box.x + box.width, left: box.x });
  }
  const [near, middle, far] = centers;
  expect(near.right).toBeLessThan(middle.left);
  expect(middle.right).toBeLessThan(far.left);
  // The three buildings are equally spaced in the model. Perspective makes
  // the nearer pair span more screen pixels than the more distant pair.
  expect(middle.x - near.x).toBeGreaterThan(far.x - middle.x);
}

test('homepage and compatibility URL load inventory without the retired backend', async ({ page, request }) => {
  const errors: string[] = [], oldRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => { if (/\/(api|ws)(\/|$)/.test(new URL(req.url()).pathname)) oldRequests.push(req.url()); });
  page.on('websocket', ws => oldRequests.push(ws.url()));
  await page.goto('/');
  await checkOverview(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.inventory-panel')).toHaveCount(0);
  expect(await page.getByRole('button').count()).toBeLessThan(25);
  expect((await page.locator('canvas').boundingBox())!.width).toBeGreaterThan(1400);
  await page.screenshot({ path: 'test-results/homepage-desktop.png' });
  await page.screenshot({ path: 'docs/workspace-verification/workspace-default-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await checkOverview(page, true);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/homepage-mobile.png' });
  await page.screenshot({ path: 'docs/workspace-verification/workspace-default-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/logistics-model.html');
  await checkOverview(page);
  expect((await request.get('/workspace.html')).status()).toBe(404);
  expect((await request.get('/api/health')).status()).toBe(404);
  expect(errors).toEqual([]);
  expect(oldRequests).toEqual([]);
});
