// Registers structured listeners, re-navigates the probe page, returns JSON.
// Tests whether the Playwright API (not the text CLI) yields numeric status,
// connection-refused as status 0, console message type/location, and timestamps.
async (page) => {
  const consoleEvents = [];
  const networkEvents = [];
  page.on('console', (msg) => {
    const loc = msg.location();
    consoleEvents.push({
      kind: 'console',
      type: msg.type(),
      text: msg.text(),
      url: loc?.url ?? '',
      lineNumber: loc?.lineNumber ?? null,
    });
  });
  page.on('pageerror', (err) => {
    consoleEvents.push({ kind: 'pageerror', type: 'error', text: String(err), name: err?.name });
  });
  page.on('requestfinished', async (req) => {
    const resp = await req.response();
    networkEvents.push({
      kind: 'requestfinished', method: req.method(), url: req.url(),
      status: resp ? resp.status() : null, statusText: resp ? resp.statusText() : null,
    });
  });
  page.on('requestfailed', (req) => {
    networkEvents.push({
      kind: 'requestfailed', method: req.method(), url: req.url(),
      status: null, failure: req.failure()?.errorText ?? null,
    });
  });
  await page.goto('http://127.0.0.1:8791/', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  return JSON.stringify({ consoleEvents, networkEvents }, null, 2);
}
