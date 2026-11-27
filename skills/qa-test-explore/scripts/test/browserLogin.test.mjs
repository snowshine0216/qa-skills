import { describe, it, expect, vi, afterEach } from 'vitest';
import { loginBrowser, logoutBrowser, libraryBase, EDITOR_SELECTOR } from '../rest/browserLogin.mjs';

const LIB = 'https://host/MicroStrategyLibrary/';
const START = `${LIB}app/config/${'A'.repeat(32)}/${'B'.repeat(32)}/${'C'.repeat(32)}/K53--K46/edit`;
const SECRET = { username: 'xpl-user', password: 'pw-secret' };

const loginResponse = (url = `${LIB}api/auth/login`) => ({
  url: () => url, status: () => 204, headerValue: async name => (name === 'x-mstr-authtoken' ? 'TOKEN-1' : null),
});

function fakePage({ editorFound = true, formFound = true, evaluate } = {}) {
  const calls = [];
  const state = { url: 'about:blank' };
  const page = {
    calls,
    goto: async (url, opts) => { calls.push(['goto', url, opts]); state.url = url.replace(/app.*$/, 'auth/login.jsp'); },
    waitForSelector: async (selector, opts) => {
      calls.push(['waitForSelector', selector]);
      if (selector === EDITOR_SELECTOR && !editorFound) throw new Error('timeout');
      if (selector !== EDITOR_SELECTOR && !formFound) throw new Error(`timeout waiting for ${selector}`);
      if (selector === EDITOR_SELECTOR) state.url = START;
      return opts;
    },
    fill: async (selector, value) => { calls.push(['fill', selector, value]); },
    click: async selector => { calls.push(['click', selector]); },
    waitForResponse: async predicate => {
      calls.push(['waitForResponse', predicate(loginResponse(`${LIB}api/other`)), predicate(loginResponse())]);
      return loginResponse();
    },
    waitForURL: async predicate => {
      calls.push(['waitForURL', predicate(new URL(`${LIB}auth/login.jsp`)), predicate(new URL(`${LIB}app`))]);
      state.url = `${LIB}app`;
    },
    waitForTimeout: async ms => { calls.push(['waitForTimeout', ms]); },
    url: () => state.url,
    evaluate: evaluate ?? (async (fn, arg) => { calls.push(['evaluate', arg]); return 204; }),
  };
  return page;
}

function fakeChromium(page) {
  const launches = [];
  const closed = [];
  const chromium = {
    launchPersistentContext: async (dir, opts) => {
      launches.push([dir, opts]);
      return { pages: () => [page], newPage: async () => page, close: async () => closed.push(true) };
    },
  };
  return { chromium, launches, closed };
}

const run = (page, extra = {}) => {
  const fake = fakeChromium(page);
  const result = loginBrowser({ chromium: fake.chromium, userDataDir: '/tmp/p', port: 9333, start: START, ...SECRET, ...extra });
  return { fake, result };
};

describe('loginBrowser', () => {
  it('launches headless Chrome with a debugging port for Bombadil', async () => {
    const { fake, result } = run(fakePage());
    await result;
    expect(fake.launches).toEqual([['/tmp/p', { channel: 'chrome', headless: true, args: ['--remote-debugging-port=9333'] }]]);
  });
  it('logs in through the form, settles 8 s, reopens the start URL and waits for the editor', async () => {
    const page = fakePage();
    await run(page).result;
    expect(page.calls).toEqual([
      ['goto', START, { waitUntil: 'domcontentloaded' }],
      ['waitForSelector', '#loginForm #loginButton'],
      ['fill', 'input[name=username]', 'xpl-user'],
      ['fill', 'input[name=password]', 'pw-secret'],
      ['waitForResponse', false, true],
      ['click', '#loginButton'],
      ['waitForURL', false, true],
      ['waitForTimeout', 8000],
      ['goto', START, { waitUntil: 'domcontentloaded' }],
      ['waitForSelector', EDITOR_SELECTOR],
    ]);
  });
  it('fills an empty password', async () => {
    const page = fakePage();
    await run(page, { password: '' }).result;
    expect(page.calls).toContainEqual(['fill', 'input[name=password]', '']);
  });
  it('returns editor, url and close, and no credential or token', async () => {
    const { result } = run(fakePage());
    const out = await result;
    expect(out.editor).toBe(true);
    expect(out.url).toBe(START);
    expect(JSON.stringify(out)).not.toMatch(/xpl-user|pw-secret|TOKEN-1/);
  });
  it('reports editor false when the editor never shows', async () => {
    const out = await run(fakePage({ editorFound: false })).result;
    expect(out).toMatchObject({ editor: false, loggedIn: true });
  });
  it('does not throw when the login form is missing and names the step only', async () => {
    const out = await run(fakePage({ formFound: false })).result;
    expect(out).toMatchObject({ editor: false, loggedIn: false, error: 'login form not found' });
  });
  it('stays logged in when the reload after login fails', async () => {
    const page = fakePage();
    const goto = page.goto;
    page.goto = async (url, opts) => { if (page.calls.some(call => call[0] === 'waitForTimeout')) throw new Error('net'); return goto(url, opts); };
    expect(await run(page).result).toMatchObject({ loggedIn: true, editor: false });
  });
  it('close closes the browser context', async () => {
    const { fake, result } = run(fakePage());
    await (await result).close();
    expect(fake.closed).toEqual([true]);
  });
  it('logout posts api/auth/logout with the captured token', async () => {
    const page = fakePage();
    const out = await run(page).result;
    expect(await out.logout()).toEqual({ status: 204, withToken: true });
    expect(page.calls.at(-1)).toEqual(['evaluate', { url: `${LIB}api/auth/logout`, token: 'TOKEN-1' }]);
  });
});

describe('logoutBrowser', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('runs a POST with credentials and the token header inside the page', async () => {
    const seen = [];
    vi.stubGlobal('fetch', async (url, init) => { seen.push([url, init]); return { status: 204 }; });
    const page = fakePage({ evaluate: async (fn, arg) => fn(arg) });
    expect(await logoutBrowser(page, LIB, 'T')).toEqual({ status: 204, withToken: true });
    expect(seen).toEqual([[`${LIB}api/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'X-MSTR-AuthToken': 'T' } }]]);
  });
  it('falls back to cookies only without a token', async () => {
    const page = fakePage({ evaluate: async () => 401 });
    expect(await logoutBrowser(page, LIB)).toEqual({ status: 401, withToken: false });
  });
  it('never throws', async () => {
    const page = fakePage({ evaluate: async () => { throw new Error('page closed'); } });
    expect(await logoutBrowser(page, LIB, 'T')).toEqual({ status: null, withToken: true, error: 'page closed' });
  });
});

describe('libraryBase', () => {
  it('cuts a Library URL after /MicroStrategyLibrary/', () => {
    expect(libraryBase(START)).toBe(LIB);
  });
  it('falls back to the origin', () => {
    expect(libraryBase('https://host/other/app')).toBe('https://host/');
  });
});
