import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/#lab');
  await expect(page.locator('#stage canvas')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
});

test.afterEach(() => expect(problems).toEqual([]));

/** One player's half of the 3D view, below the labels. */
async function half(page: Page, side: 'left' | 'right'): Promise<Buffer> {
  const { width, height } = (await page.locator('#stage').boundingBox())!;
  return page.screenshot({
    clip: { x: side === 'left' ? 0 : width / 2, y: height * 0.45, width: width / 2, height: height * 0.5 },
  });
}

test('keyboard moves are recognised from the body points', async ({ page }) => {
  await page.keyboard.press('f');
  await expect(page.locator('#p1-move')).toHaveText('left jab');
  await expect(page.locator('#p2-move')).toHaveText('');

  await page.keyboard.down('u');
  await page.keyboard.press('l');
  await page.keyboard.up('u');
  await expect(page.locator('#p2-move')).toHaveText('right hook');

  await page.keyboard.press('r');
  await expect(page.locator('#p1-move')).toHaveText('right kick');
  await page.keyboard.down('s');
  await expect(page.locator('#p1-state')).toHaveText('Guard up');
  await page.keyboard.up('s');
  await expect(page.locator('#p1-state')).toHaveText('');
});

test('each player moves only their own figure', async ({ page }) => {
  await page.waitForTimeout(1500);
  const left = await half(page, 'left');
  const right = await half(page, 'right');
  expect((await half(page, 'left')).equals(left), 'picture is still at rest').toBe(true);

  await page.keyboard.down('s');
  await page.waitForTimeout(1000);
  expect((await half(page, 'left')).equals(left), 'P1 moved').toBe(false);
  expect((await half(page, 'right')).equals(right), 'P2 stayed still').toBe(true);

  await page.keyboard.up('s');
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(1000);
  expect((await half(page, 'right')).equals(right), 'P2 moved').toBe(false);
});

test('a recording can be saved and played back', async ({ page }) => {
  await page.click('#record');
  await page.keyboard.press('g');
  await expect(page.locator('#p1-move')).toHaveText('right cross');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#record')]);
  const file = await download.path();
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  expect(saved.frames.length).toBeGreaterThan(5);
  expect(Object.keys(saved.calibrations)).toEqual(['p1', 'p2']);

  await page.setInputFiles('#file', { name: 'saved.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await expect(page.locator('#mode')).toHaveText('The recording has ended.');
  await expect(page.locator('#p1-move')).toHaveText('right cross');
});

test('a stopped trial shows a report', async ({ page }) => {
  await page.click('#trial');
  await expect(page.locator('#phase')).toContainText('P1: Jab (front hand) now!', { timeout: 10_000 });
  await page.keyboard.press('f');
  await expect(page.locator('#p1-move')).toHaveText('left jab');
  await page.click('#trial');
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#report-rows')).toContainText('1/1 (100%)');
});
