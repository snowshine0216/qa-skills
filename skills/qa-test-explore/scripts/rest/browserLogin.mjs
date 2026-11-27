// Browser session for the exploration account (Playwright, I/O edge). Logs a persistent headless Chrome in to Library
// and leaves its debugging port open so Bombadil can attach. Credentials go only into page.fill; nothing returned
// holds a credential or the session token (logout keeps the token in a closure).
export const EDITOR_SELECTOR = '.object-card-item-unit, .reportObjectsContainer, [data-feature-id=report-authoring-toolbar-undo]';
const LOGIN_BUTTON = '#loginForm #loginButton';
const LIBRARY = '/MicroStrategyLibrary/';

export function libraryBase(start) {
  const cut = start.indexOf(LIBRARY);
  return cut < 0 ? `${new URL(start).origin}/` : start.slice(0, cut + LIBRARY.length);
}

// A failed step reports only its own name, never Playwright's message (which may quote a filled value).
async function step(name, action) {
  try {
    return await action();
  } catch {
    throw new Error(name);
  }
}

const isLoginResponse = response => /\/api\/auth\/login(?:[?#]|$)/.test(response.url());

const tokenOf = async response => (response ? response.headerValue('x-mstr-authtoken').catch(() => null) : null);

async function submitLogin(page, { start, username, password, timeoutMs }) {
  await step('start page did not load', () => page.goto(start, { waitUntil: 'domcontentloaded' }));
  await step('login form not found', () => page.waitForSelector(LOGIN_BUTTON, { timeout: timeoutMs }));
  await step('login form not fillable', () => page.fill('input[name=username]', username));
  await step('login form not fillable', () => page.fill('input[name=password]', password));
  const response = page.waitForResponse(isLoginResponse, { timeout: timeoutMs }).catch(() => null);
  await step('login button not clickable', () => page.click('#loginButton'));
  await step('login did not leave /auth/', () => page.waitForURL(url => !url.pathname.includes('/auth/'), { timeout: timeoutMs }));
  return tokenOf(await response);
}

// Library session trap (pilot infra/README.md): an editor URL opened right after login timed out; settle, then reopen.
async function openEditor(page, { start, settleMs, timeoutMs }) {
  await page.waitForTimeout(settleMs);
  const reloaded = await page.goto(start, { waitUntil: 'domcontentloaded' }).then(() => true, () => false);
  if (!reloaded) return false;
  return page.waitForSelector(EDITOR_SELECTOR, { timeout: timeoutMs }).then(() => true, () => false);
}

export async function logoutBrowser(page, lib, token) {
  const withToken = Boolean(token);
  const post = async ({ url, token: value }) => {
    const headers = value ? { 'X-MSTR-AuthToken': value } : {};
    return (await fetch(url, { method: 'POST', credentials: 'include', headers })).status;
  };
  try {
    return { status: await page.evaluate(post, { url: `${lib}api/auth/logout`, token: token ?? null }), withToken };
  } catch (error) {
    return { status: null, withToken, error: error.message };
  }
}

async function launch({ chromium, userDataDir, port }) {
  const options = { channel: 'chrome', headless: true, args: [`--remote-debugging-port=${port}`] };
  const context = await chromium.launchPersistentContext(userDataDir, options);
  return { context, page: context.pages()[0] ?? (await context.newPage()) };
}

export async function loginBrowser({ chromium, userDataDir, port, start, username, password, settleMs = 8000, timeoutMs = 90000 }) {
  const { context, page } = await launch({ chromium, userDataDir, port });
  const lib = libraryBase(start);
  const close = () => context.close();
  try {
    const token = await submitLogin(page, { start, username, password, timeoutMs });
    const editor = await openEditor(page, { start, settleMs, timeoutMs });
    return { loggedIn: true, editor, url: page.url(), close, logout: () => logoutBrowser(page, lib, token) };
  } catch (error) {
    return { loggedIn: false, editor: false, url: page.url(), close, logout: () => logoutBrowser(page, lib), error: error.message };
  }
}
