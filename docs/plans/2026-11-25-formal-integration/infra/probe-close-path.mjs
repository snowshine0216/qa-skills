// Round 2 (task 3 + the seam endpoint): enter the editor from a report's consumption URL with Edit, "x" one chip,
// then title-bar Close and "Don't Save". Records every URL on the way, whether report mode held (the object left
// Report Objects), whether the save question came up, and the page's own API requests (method + path, ids masked)
// for the "x" and the Close. Never presses Save: the only buttons it presses are Edit, a chip "x", the title-bar
// Close and "Don't Save". Run close-lane-sessions.mjs afterwards.
// Usage: ENV_FILE=<main .env> node --use-system-ca probe-close-path.mjs <start path> <chip name> <outDir>
//   A start path ending in /edit opens the editor directly (no consumption, no Edit); after Don't Save the probe
//   goes Back once and records where that lands.
//   <start path>: e.g. /app/config/<app>/<project>/<report> (report-mode app) or /app/<project>/<report> (default)
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { readEnv } from './rest.mjs';

const [START, CHIP, OUT] = process.argv.slice(2);
if (!START || !CHIP || !OUT) throw new Error('usage: node probe-close-path.mjs <start path> <chip name> <outDir>');
const env = readEnv();
const LIB = env.QA_ENV_TEC_L_1183620_LIBRARY_URL.replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mask = (u) => u.replace(/^https?:\/\/[^/]+/, '').replace(/[0-9A-F]{32}/gi, '<id>').split('?')[0];
const path = (page) => mask(page.url());
fs.mkdirSync(OUT, { recursive: true });

const state = (page) => page.evaluate(() => {
  const zone = (c) => [...document.querySelectorAll('.template-editor-content-' + c)].filter((e) => e.offsetHeight > 0)
    .flatMap((z) => [...z.querySelectorAll('.object-card-item-unit')].map((u) => u.textContent.trim()));
  const list = [...document.querySelectorAll('[role=listbox][aria-label^="Press Enter to browse"]')].find((l) => !l.closest('[role=tabpanel]'));
  const dialogs = [...document.querySelectorAll('[role=dialog], [role=alertdialog], .ant-modal')].filter((n) => n.offsetParent !== null)
    .map((n) => (n.innerText || '').replace(/\s+/g, ' ').slice(0, 160));
  return { chips: ['pageby', 'rows', 'columns', 'metrics'].flatMap(zone), ro: list ? [...list.querySelectorAll('[role=option]')].map((o) => o.textContent.trim()) : null,
    edit: !!document.querySelector('[data-feature-id=navbar-authoring-enter]'), dialogs };
});

async function login(page) {
  await page.goto(LIB + START, { timeout: 90000 });
  await page.waitForSelector('#loginForm #loginButton', { timeout: 60000 });
  await sleep(1500);
  await page.locator('#loginForm input[name=username]').fill(env.QA_FORMAL_BACKTEST_USER);
  await page.locator('#loginForm input[name=password]').fill(env.QA_FORMAL_BACKTEST_PASS);
  await page.locator('#loginButton').click({ noWaitAfter: true });
  await page.waitForURL((u) => !String(u).includes('/auth/'), { timeout: 60000 });
  await sleep(8000);
}

const waitFor = async (page, sel, s) => { for (let i = 0; i < s && !(await page.locator(sel).count()); i++) await sleep(1000); return page.locator(sel).count(); };

async function chipX(page, name) {
  const unit = page.locator('.object-card-item-unit').filter({ hasText: new RegExp('^' + name + '$') }).first();
  await unit.hover();
  await sleep(600);
  await unit.locator('span.clear-icon').click({ timeout: 10000 });
}

// A fresh profile under PROFILE_ROOT (default <tmpdir>/formal-probe-profiles), so `pkill -f -- --user-data-dir=<root>`
// can stop a left-over Chrome without touching other browsers.
const root = process.env.PROFILE_ROOT || join(tmpdir(), 'formal-probe-profiles');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(join(root, 'probe-'));
// The markup of the save question: the classes of the element holding its text, its ancestors, and Don't Save.
function saveDialogMarkup() {
  const all = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent !== null);
  const text = all.filter((e) => /do you want to save/i.test(e.textContent || '') && e.children.length === 0)[0];
  const dont = all.filter((e) => /^don['’]?t save$/i.test((e.textContent || '').trim())).pop();
  const chain = (e) => { const out = []; for (let n = e, k = 0; n && k < 8; n = n.parentElement, k++) out.push(`${n.tagName.toLowerCase()}.${String(n.getAttribute('class') || '').trim().replace(/\s+/g, '.')}${n.getAttribute('role') ? `[role=${n.getAttribute('role')}]` : ''}`); return out; };
  return { text: text ? chain(text) : null, dontSave: dont ? chain(dont) : null };
}

const DIRECT = /\/edit([?#].*)?$/.test(START);
const browser = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width: 1024, height: 768 } });
const page = browser.pages()[0] ?? await browser.newPage();
const requests = [];
let phase = 'open';
page.on('request', (r) => { if (/\/api\//.test(r.url())) requests.push({ phase, method: r.method(), path: mask(r.url()) }); });
page.on('response', (r) => { const q = requests.findLast((x) => x.path === mask(r.url()) && x.status === undefined); if (q) q.status = r.status(); });
const out = { start: mask(LIB + START), steps: [] };
const step = async (name) => { out.steps.push({ name, url: path(page), ...(await state(page)) }); await page.screenshot({ path: `${OUT}/${out.steps.length}-${name}.png` }); };
try {
  await login(page);
  await page.goto(LIB + START, { timeout: 90000 });
  if (DIRECT) {
    await waitFor(page, '.object-card-item-unit', 90);
    await sleep(5000);
    await step('editor');
  } else {
    await waitFor(page, '[data-feature-id=navbar-authoring-enter]', 90);
    await sleep(3000);
    // A fresh profile shows a first-use tour over the toolbar ("Skip" or "Got It"). The steps chain (Filters,
    // Bookmarks, ...), so dismiss up to 8.
    const gotIt = page.getByText(/^(got it|skip)$/i).filter({ visible: true });
    for (let k = 0; k < 8 && await gotIt.count(); k++) { await gotIt.first().click(); await sleep(2000); }
    await step('consumption');
    phase = 'edit';
    await page.locator('[data-feature-id=navbar-authoring-enter]').first().click();
    await waitFor(page, '.object-card-item-unit', 90);
    await sleep(5000);
    await step('editor');
  }
  phase = 'x';
  await chipX(page, CHIP);
  await sleep(8000);
  await step('after-x');
  phase = 'close';
  const close = page.locator('[role=button][aria-label=Close], button[aria-label=Close]').filter({ visible: true });
  const boxes = await close.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  const k = boxes.findIndex((top) => top < 45);
  if (k < 0) throw new Error('no title-bar Close');
  await close.nth(k).click();
  await sleep(3000);
  await step('after-close');
  out.saveDialog = await page.evaluate(saveDialogMarkup);
  // The save question is not a role=dialog and its Don't Save is not a role=button (first probe): find it by text.
  const dontSave = page.getByText(/^don['’]?t save$/i).filter({ visible: true });
  out.saveQuestion = (await dontSave.count()) > 0;
  if (out.saveQuestion) {
    phase = 'dontSave';
    await dontSave.first().click();
    await sleep(10000);
    await step('after-dont-save');
    phase = 'back';
    await page.goBack({ timeout: 60000 }).catch(() => null);
    await waitFor(page, '.object-card-item-unit, [data-feature-id=navbar-authoring-enter]', 60);
    await sleep(4000);
    await step('after-back');
  }
} catch (e) {
  out.error = String(e.message || e).split('\n')[0].slice(0, 300);
  await page.screenshot({ path: `${OUT}/error.png` }).catch(() => {});
} finally {
  await page.evaluate((l) => fetch(`${l}/api/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => null), LIB).catch(() => null);
  await browser.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
out.requests = requests.filter((r) => r.phase !== 'open');
fs.writeFileSync(`${OUT}/probe.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ...out, requests: out.requests.filter((r) => r.method !== 'GET') }, null, 1));
