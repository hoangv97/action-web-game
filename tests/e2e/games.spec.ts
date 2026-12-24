import { expect, test, type Page } from '@playwright/test';

// These follow the game flow, not the picture, so a small window keeps software 3D quick.
test.use({ viewport: { width: 480, height: 320 } });

let problems: string[];

test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
});

test.afterEach(() => expect(problems).toEqual([]));

/** Opens the menu with the keyboard chosen. Low graphics and extra speed keep software 3D quick. */
async function openMenu(page: Page, speed = 1): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('motion-games:app:settings', JSON.stringify({ input: 'keyboard', quality: 'low' }));
    localStorage.setItem('motion-games:app:welcomed:boxing', 'true');
  });
  await page.goto(`/?speed=${speed}`);
  await onScreen(page, 'menu');
}

const onScreen = (page: Page, name: string) => expect(page.locator('body')).toHaveAttribute('data-screen', name, { timeout: 20_000 });
const inMatch = (page: Page, state: string) => expect(page.locator('body')).toHaveAttribute('data-match', state, { timeout: 20_000 });
const choose = (page: Page, game: string, mode: string) => page.locator(`#game-${game}`).getByRole('button', { name: mode }).click();
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('boxing: two players fight, pause and leave', async ({ page }) => {
  await openMenu(page);
  await choose(page, 'boxing', '2 players');
  await expect(page.locator('.advice')).toContainText('P1: left hand in front, P2: left hand in front', { timeout: 15_000 });
  await inMatch(page, 'playing');

  const health = page.locator('#p2-panel .bar-fill').first();
  await expect(health).toHaveAttribute('style', /100%/);
  await page.keyboard.press('f');
  await expect(health).toHaveAttribute('style', /9\d%/);

  await page.keyboard.press('Escape');
  await onScreen(page, 'paused');
  const clock = await page.locator('.centre').textContent();
  await page.waitForTimeout(1200);
  await expect(page.locator('.centre')).toHaveText(clock!);
  await press(page, 'Resume');
  await inMatch(page, 'playing');
  await page.keyboard.press('Escape');
  await press(page, 'Leave game');
  await onScreen(page, 'menu');
  await expect(page.locator('.hud')).toHaveCount(0);
});

test('boxing: a match against the computer reaches a result, and can be played again', async ({ page }) => {
  await openMenu(page, 20);
  await choose(page, 'boxing', 'Against the computer');
  await page.locator('[data-option=hard]').click();
  await onScreen(page, 'results');
  await expect(page.locator('h1')).toContainText('Computer');
  await press(page, 'Play again');
  await inMatch(page, 'playing');
});

test('boxing: a finished lesson keeps its stars after a reload', async ({ page }) => {
  await openMenu(page, 6);
  await choose(page, 'boxing', 'Practice');
  await expect(page.locator('.option-list button')).toHaveCount(11);
  await page.locator('[data-option=stance]').click();
  await inMatch(page, 'playing');
  // Guard whenever it is asked for: raising the hands again starts a new repetition.
  let up = false;
  while ((await page.locator('body').getAttribute('data-screen')) === 'playing') {
    up = !up;
    await page.keyboard[up ? 'down' : 'up']('s');
    await page.waitForTimeout(up ? 1200 : 250);
  }
  await onScreen(page, 'results');
  await page.reload();
  await choose(page, 'boxing', 'Practice');
  await expect(page.locator('[data-option=stance] .stars')).toHaveAttribute('aria-label', /[1-3] of 3/);
});

test('penalty: a kick is taken and roles swap', async ({ page }) => {
  await openMenu(page);
  await choose(page, 'penalty', '2 players');
  await inMatch(page, 'playing');
  await expect(page.locator('.task-text')).toContainText('P1, kick!', { timeout: 15_000 });
  await page.keyboard.press('r');
  await expect(page.locator('#announce')).toHaveText(/Goal!|Saved!|Off the post!|Missed!/, { timeout: 10_000 });
  await expect(page.locator('#announce')).toHaveText('P2 kicks, P1 saves', { timeout: 10_000 });
});

test('penalty: a shootout against the computer reaches a result', async ({ page }) => {
  await openMenu(page, 20);
  await choose(page, 'penalty', 'Against the computer');
  await page.locator('[data-option=hard]').click();
  await onScreen(page, 'results');
  await expect(page.locator('h1')).toContainText('Computer wins');
});

test('dodge ball: one player plays to a result', async ({ page }) => {
  await openMenu(page, 10);
  await choose(page, 'dodgeball', '1 player');
  await onScreen(page, 'results');
  await expect(page.locator('h1')).toContainText('You dodged');
});

test('a missing camera is explained, and the keyboard is offered', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('none', 'NotFoundError'));
  });
  await page.goto('/');
  await choose(page, 'boxing', '2 players');
  // New players are offered the first lesson, once.
  await expect(page.locator('h1')).toHaveText('New to boxing?');
  await press(page, 'Go to the match');
  await onScreen(page, 'problem');
  await expect(page.locator('.problem')).toContainText('No camera was found');
  await press(page, 'Play with the keyboard');
  await expect(page.getByLabel('Keyboard')).toBeChecked();
});
