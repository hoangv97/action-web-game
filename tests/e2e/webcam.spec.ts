import { expect, test } from '@playwright/test';

// Chrome's test camera shows a moving pattern with nobody in it. This checks
// the camera, model, worker and privacy rules, not how well people are tracked.
test.use({
  launchOptions: {
    args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

test('the camera runs in a worker and nothing is sent to other sites', async ({ page, context }) => {
  const outside: string[] = [];
  await context.route(
    (url) => url.protocol.startsWith('http') && url.hostname !== 'localhost',
    (route) => {
      outside.push(route.request().url());
      return route.abort();
    },
  );
  await page.goto('/#lab');
  await page.selectOption('#model', 'lite');
  await page.selectOption('#delegate', 'CPU');
  await page.selectOption('#resolution', '480');
  await page.click('#use-camera');
  await expect(page.locator('#mode')).toContainText('in a worker', { timeout: 25_000 });
  await expect(page.locator('#stats')).toContainText(/detection [1-9]\d* ms/, { timeout: 15_000 });
  await expect(page.locator('#phase')).toContainText('Waiting for two people');
  await expect(page.locator('#error')).toBeHidden();

  await page.click('#use-simulator');
  await expect(page.locator('#mode')).toContainText('Simulated');
  expect(outside).toEqual([]);
});
