import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const layers = ['Ground & roads', 'Facilities', 'Landscaping', 'Vehicles', 'Surroundings'];

test('campus layers, perspective cameras, warehouse selection and interior remain compatible', async ({ page }) => {
  test.setTimeout(120000);
  mkdirSync('docs/campus-verification', { recursive: true });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  const canvas = page.locator('canvas');
  const openLayers = page.getByRole('button', { name: 'Scene layers', exact: true });
  const closeLayers = page.getByRole('button', { name: 'Close Scene layers', exact: true });
  const capture = async (file: string) => {
    await expect(canvas).toHaveAttribute('data-camera-moving', 'false', { timeout: 15000 });
    await expect(canvas).toHaveAttribute('data-camera-type', 'PerspectiveCamera');
    await expect(canvas).toHaveAttribute('data-camera-fov', '50');
    await page.screenshot({ path: `docs/campus-verification/${file}.png` });
  };
  await expect(canvas).toHaveAttribute('data-camera-moving', 'false', { timeout: 45000 });
  await expect(canvas).toHaveAttribute('data-render-stats', /calls/);
  await page.waitForTimeout(2200); // Exclude initial shader compilation from the steady-state sample.
  const fullStats = JSON.parse((await canvas.getAttribute('data-render-stats'))!);
  await capture('01-overview');
  await openLayers.click();
  for (const label of layers) {
    const toggle = page.getByRole('switch', { name: label, exact: true });
    await expect(toggle).toHaveAttribute('aria-checked', 'true'); await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false'); await toggle.click();
  }
  for (const label of layers) await page.getByRole('switch', { name: label, exact: true }).click();
  await expect(canvas).toHaveAttribute('data-campus-layers', JSON.stringify({ ground: false, facilities: false, vegetation: false, vehicles: false, distant: false }));
  await expect.poll(async () => JSON.parse((await canvas.getAttribute('data-render-stats'))!).calls).toBeLessThan(fullStats.calls);
  await page.waitForTimeout(1500); // Capture a complete sample after every environment layer is hidden.
  const hiddenStats = JSON.parse((await canvas.getAttribute('data-render-stats'))!);
  writeFileSync('docs/campus-verification/performance.json', JSON.stringify({ full: fullStats, hidden: hiddenStats }, null, 2));
  for (const label of layers) await page.getByRole('switch', { name: label, exact: true }).click();
  await closeLayers.click();
  await page.getByLabel('Scene warehouse', { exact: true }).selectOption('02');
  await expect(page.locator('.scene-context')).toHaveAttribute('data-view', 'structure');
  await capture('02-cutaway');
  const views = page.getByRole('navigation', { name: 'Camera views', exact: true });
  for (const [label, file] of [['Loading bays', '03-facade'], ['Roof', '04-roof'], ['Dock door', '05-dock'], ['Reach truck', '06-forklift'], ['Racking', '07-racks']] as const) {
    await openLayers.click();
    const preset = views.getByRole('button', { name: label, exact: true });
    await preset.click();
    await expect(preset).toHaveAttribute('aria-pressed', 'true');
    await closeLayers.click();
    await capture(file);
  }
  const reset = page.getByRole('button', { name: 'Reset view', exact: true });
  await reset.click();
  await expect(canvas).toHaveAttribute('data-camera-moving', 'false', { timeout: 15000 });
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 20, { steps: 10 }); await page.mouse.up(); await page.mouse.wheel(0, -200);
  await reset.click();
  await page.setViewportSize({ width: 390, height: 844 });
  // Wait for the WebGL backing buffer to resize before checking the camera.
  await expect.poll(() => canvas.evaluate(el => (el as HTMLCanvasElement).width < (el as HTMLCanvasElement).height)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await capture('08-mobile');
  writeFileSync('docs/campus-verification/browser-errors.json', JSON.stringify(errors));
  expect(errors).toEqual([]);
});

