// One replay session: a fresh Chrome (Playwright, channel chrome, 1024x768 like the run), the lane login (values go
// into the page as evaluate arguments, never argv or logs), the 8 s settle (the Library session trap), the editor,
// the plan's steps at ~paceMs each, then the oracle's hold window and the oracle check. Logs out before closing.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { requireConfig } from '../../../../lib/env.mjs';
import { credentialsFor, readEnvFile } from '../../../../skills/qa-test-explore/scripts/rest/session.mjs';
import { evaluateOracle } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayOracle.mjs';
import { invalidReason } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayVerdict.mjs';
import { errorOkPoint, installRecorder, readPage } from './replay-page.mjs';
import { askObservation, dropObservation, recordRequests } from './replay-seam.mjs';
import { runStep } from './replay-steps.mjs';

const sleep = ms => new Promise(done => setTimeout(done, ms));
const EDITOR = '.object-card-item-unit, .reportObjectsContainer, [data-feature-id=report-authoring-toolbar-undo]';

// ALLOW_EMPTY_PASS=1 (qa-test-explore's exploration account, ADR 0061): an empty password is valid; a missing
// variable is still an error. Values never reach a log.
function account() {
  const envFile = requireConfig(process.env, 'ENV_FILE');
  if (!existsSync(envFile)) throw new Error(`ENV_FILE not found: ${envFile}`);
  const env = readEnvFile(envFile);
  const vars = { user: requireConfig(process.env, 'USER_VAR'), pass: requireConfig(process.env, 'PASS_VAR') };
  const { username, password } = credentialsFor(env, vars, { allowEmptyPassword: process.env.ALLOW_EMPTY_PASS === '1' });
  return { env, user: username, pass: password };
}

export function libraryUrl() {
  const { env } = account();
  return requireConfig(env, process.env.LIB_VAR || 'QA_ENV_TEC_L_1183620_LIBRARY_URL').replace(/\/$/, '');
}

const bodyText = page => page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
const onAuth = page => page.url().includes('/auth/');

// The login response carries the session's auth token: the logout needs it (a cookie-only logout returns 401 and
// leaves the session's connections open; probe 2026-11-27).
const tokenFrom = page => page.waitForResponse(r => /\/api\/auth\/login(?:[?#]|$)/.test(r.url()), { timeout: 120000 })
  .then(r => r.headerValue('x-mstr-authtoken'), () => null);

async function login(page, start) {
  const { user, pass } = account();
  const token = tokenFrom(page);
  await page.goto(start, { timeout: 90000 });
  for (let attempt = 0; attempt < 3 && onAuth(page); attempt += 1) {
    await page.waitForSelector('#loginForm #loginButton', { timeout: 60000 }).catch(() => null);
    await sleep(1500);
    await page.evaluate(({ u, p }) => {
      const f = document.querySelector('#loginForm');
      const set = (s, v) => { const el = f.querySelector(s); el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('input[name=username]', u); set('input[name=password]', p); document.querySelector('#loginButton').click();
    }, { u: user, p: pass }).catch(() => null);
    for (let i = 0; i < 40 && onAuth(page); i += 1) await sleep(500);
  }
  return onAuth(page) ? null : token;
}

async function openEditor(page, start, held) {
  held.token = await login(page, start);
  if (onAuth(page)) return { onAuth: true, editor: false, text: await bodyText(page) };
  await sleep(8000);
  await page.goto(start, { timeout: 90000 });
  const editor = await page.waitForSelector(EDITOR, { timeout: 90000 }).then(() => true, () => false);
  if (editor) await sleep(4000);
  const text = (await bodyText(page)).slice(0, 2000);
  return { onAuth: onAuth(page), editor: editor && !/resource not found|session timed out/i.test(text), text };
}

const heldAll = (samples, key) => samples.reduce((acc, s, k) => (k === 0 ? s[key] : acc.filter(v => s[key].includes(v))), []);
const longestTrue = (samples, key, dtMs) => samples.reduce(([best, run], s) => (s[key] ? [Math.max(best, run + dtMs), run + dtMs] : [best, 0]), [0, 0])[0] / 1000;

// Samples once a second for the oracle's hold window; held readings must be there in every sample.
async function hold(page, holdMs, consoleErrors, roSamples, live) {
  const samples = [];
  for (let t = 0; t <= holdMs; t += 1000) {
    samples.push(await page.evaluate(readPage));
    await sleep(1000);
  }
  const last = samples[samples.length - 1];
  const all = [...live.samples, ...samples];
  const rec = last.rec;
  return {
    ask: askObservation(rec, all, live.requests, live.editorAt), drops: dropObservation(rec, all, live.requests), seamLog: live.seamLog,
    xClicked: last.xClicked, removeAllClicked: last.removeAllClicked, roSamples, roAtEnd: last.ro, undoEnabled: last.undoEnabled,
    dialogs: [...new Set(samples.flatMap(s => s.dialogs))], consoleErrors: [...consoleErrors],
    gridNotInReport: heldAll(samples, 'gridNotInReport'), staleGrid: heldAll(samples, 'staleGrid'),
    panelsGone: samples.every(s => s.panelsGone), spinnerSeconds: longestTrue(samples, 'spinning', 1000),
  };
}

// --then-ok (BCIN-10869: after the refusal's OK the editor panels vanish): press the error dialog's OK, then hold
// for 15 s and read whether the panels stayed gone the whole time.
async function okThenPanels(page) {
  const p = await page.evaluate(errorOkPoint);
  if (!p) return { pressed: false };
  await page.mouse.move(p.x, p.y);
  await sleep(400);
  await page.mouse.click(p.x, p.y);
  await sleep(3000);
  const samples = [];
  for (let t = 0; t < 15; t += 1) {
    samples.push(await page.evaluate(readPage).catch(() => null));
    await sleep(1000);
  }
  const read = samples.filter(Boolean);
  return { pressed: true, panelsGone: read.length > 0 && read.every(s => s.panelsGone), url: page.url().split('?')[0] };
}

// Inside the boundary: the report's prefix, or (--allow-home) exactly the Library home Don't Save lands on.
const inside = (url, allowUrl, allowHome) => url.startsWith(allowUrl) || (allowHome !== null && url.split(/[?#]/)[0].replace(/\/$/, '') === allowHome);

async function replaySteps(page, plan, { allowUrl, allowHome, paceMs, live }) {
  const steps = [];
  const roSamples = [];
  for (const step of plan.steps) {
    const result = await runStep(page, step, live);
    await sleep(paceMs);
    const now = await page.evaluate(readPage).catch(() => null);
    steps.push({ index: step.index, type: step.type, result });
    if (now) { roSamples.push({ xSoFar: now.xClicked, removeAllSoFar: now.removeAllClicked, ro: now.ro }); live.samples.push(now); }
    if (!inside(page.url(), allowUrl, allowHome)) return { steps, roSamples, left: page.url().split('?')[0] };
  }
  return { steps, roSamples, left: null };
}

// A fresh profile per session under profileRoot, so a left-over Chrome can be found (and stopped) by its
// --user-data-dir without touching anyone else's browser.
export async function runSession({ plan, start, allowUrl, lib, paceMs, shot, profileRoot, thenOk = false, allowHome = null }) {
  mkdirSync(profileRoot, { recursive: true });
  const profile = mkdtempSync(join(profileRoot, 'session-'));
  const browser = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width: 1024, height: 768 } });
  const at = new Date().toISOString();
  const page = browser.pages()[0] ?? await browser.newPage();
  const held = { token: null };
  const login = { start: Date.now(), end: null };
  try {
    await page.addInitScript(installRecorder);
    // A navigation timeout during login or open is an infrastructure failure too: the editor did not load.
    const opened = await openEditor(page, start, held).catch(e => ({ onAuth: false, editor: false, text: `open failed: ${String(e.message || e).split('\n')[0]}` }));
    login.end = Date.now();
    const invalid = invalidReason(opened);
    if (invalid) {
      await page.screenshot({ path: shot }).catch(() => null);
      return { at, login, valid: false, invalidReason: invalid, reproduced: false, note: opened.text.replace(/\s+/g, ' ').slice(0, 160) };
    }
    const consoleErrors = [];
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
    page.on('pageerror', e => consoleErrors.push(String(e.message || e).slice(0, 300)));
    const live = { requests: recordRequests(page), samples: [], seamLog: [], editorAt: Date.now() };
    const replayed = await replaySteps(page, plan, { allowUrl, allowHome, paceMs, live });
    const observation = replayed.left ? null : await hold(page, plan.oracle.holdMs, consoleErrors, replayed.roSamples, live);
    await page.screenshot({ path: shot }).catch(() => null);
    if (!observation) return { at, login, valid: true, reproduced: false, note: `left the boundary: ${replayed.left}`, steps: replayed.steps };
    const verdict = evaluateOracle(plan.oracle, observation);
    const afterOk = thenOk && verdict.reproduced ? await okThenPanels(page) : undefined;
    if (afterOk) await page.screenshot({ path: shot.replace(/\.png$/, '-after-ok.png') }).catch(() => null);
    return { at, login, valid: true, ...verdict, afterOk, steps: replayed.steps, observation: { ...observation, roSamples: observation.roSamples.length, requests: live.requests.length } };
  } finally {
    await page.evaluate(({ l, t }) => fetch(`${l}/api/auth/logout`, { method: 'POST', credentials: 'include', headers: t ? { 'X-MSTR-AuthToken': t } : {} }).catch(() => null), { l: lib, t: held.token }).catch(() => null);
    await browser.close();
    rmSync(profile, { recursive: true, force: true });
  }
}
