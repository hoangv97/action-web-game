/**
 * MediaPipe sends usage metrics to Google and has no setting to turn that off.
 * This app promises that nothing leaves the device, so requests to any other
 * site are refused. MediaPipe handles that by giving up on its metrics.
 * The Content-Security-Policy in index.html and vite.config.ts does the same;
 * this also covers hosts that do not send that header to workers.
 */
export function blockOtherSites(scope: { fetch: typeof fetch; location: { origin: string; href: string } }): void {
  const original = scope.fetch.bind(scope);
  scope.fetch = (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input), scope.location.href);
    const local = target.origin === scope.location.origin || ['blob:', 'data:'].includes(target.protocol);
    return local ? original(input, init) : Promise.reject(new TypeError(`Blocked request to ${target.origin}`));
  };
}
