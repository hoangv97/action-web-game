import { expect, it, vi } from 'vitest';
import { blockOtherSites } from '../../src/vision/webcam/networkGuard';

it('allows this app and refuses every other site', async () => {
  const original = vi.fn(async () => new Response('ok'));
  const scope = { fetch: original as typeof fetch, location: { origin: 'http://localhost:5173', href: 'http://localhost:5173/x' } };
  blockOtherSites(scope);
  await scope.fetch('/mediapipe/model.task');
  await scope.fetch('http://localhost:5173/a');
  expect(original).toHaveBeenCalledTimes(2);
  await expect(scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })).rejects.toThrow('Blocked');
  await expect(scope.fetch(new Request('https://example.com'))).rejects.toThrow('Blocked');
  expect(original).toHaveBeenCalledTimes(2);
});
