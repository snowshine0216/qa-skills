// Starts a headless Chrome with remote debugging and logs it in to <target> before Bombadil attaches (the phase 0
// cdp-login.mjs, with the account chosen by name). Credentials come only from ENV_FILE, under the variable names
// in USER_VAR and PASS_VAR; argv carries no secret, and nothing here prints a value.
// Usage: ENV_FILE=... USER_VAR=... PASS_VAR=... CHROME=... node cdp-login.mjs <port> <profile-dir> <target-url>
import { existsSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { loadDotenv, requireConfig } from '../../../../lib/env.mjs';

const need = (name) => requireConfig(process.env, name);
const envFile = need('ENV_FILE');
if (!existsSync(envFile)) throw new Error(`ENV_FILE not found: ${envFile}`);
const env = loadDotenv(envFile);
const user = requireConfig(env, need('USER_VAR'));
const pass = requireConfig(env, need('PASS_VAR'));
const [port, profile, target] = process.argv.slice(2);
if (!port || !profile || !target) throw new Error('usage: node cdp-login.mjs <port> <profile-dir> <target-url>');

const chrome = spawn(need('CHROME'), ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1024,768', 'about:blank'], { detached: true, stdio: 'ignore' });
chrome.unref();
writeFileSync(`${profile}.pid`, String(chrome.pid));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function pageTarget() {
  for (let i = 0; i < 50; i++) {
    try { return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); }
  }
  throw new Error('Chrome did not open its debugging port');
}

const ws = new WebSocket((await pageTarget()).webSocketDebuggerUrl);
await new Promise((open) => ws.addEventListener('open', open, { once: true }));
const pending = new Map();
let lastId = 0;
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((done) => { const id = ++lastId; pending.set(id, done); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;

const onAuth = async () => String(await evalJs('location.pathname')).includes('/auth/');
// The values go into the page as JSON string literals, never into a log. Up to 3 attempts: a fill sent before the
// form is wired did nothing in run t32-grid-F4-r3 (still on the login page after 99 s).
const fillAndSubmit = () => evalJs(`(() => { const f = document.querySelector('#loginForm'); const set = (s, v) => { const el = f.querySelector(s); el.focus(); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); }; set('input[name=username]', ${JSON.stringify(user)}); set('input[name=password]', ${JSON.stringify(pass)}); document.querySelector('#loginButton').click(); return true; })()`);
await send('Page.navigate', { url: target });
for (let i = 0; i < 120 && !(await evalJs('!!document.querySelector("#loginForm")')); i++) await sleep(500);
for (let attempt = 0; attempt < 3 && await onAuth(); attempt++) {
  for (let i = 0; i < 120 && !(await evalJs('!!document.querySelector("#loginForm #loginButton")')); i++) await sleep(500);
  await sleep(1500);
  await fillAndSubmit();
  for (let i = 0; i < 40 && await onAuth(); i++) await sleep(500);
}
const started = Date.now();
// Library session trap (infra/README.md): an editor URL opened right after login showed "Session Timed Out" (6 of 7
// fixtures; run t32-grid-F4-r1 lost its session at 1.85 s). Settle 8 s, then open the editor URL fresh.
await sleep(8000);
await send('Page.navigate', { url: target });
// A chip, Report Objects or the editor toolbar: a new Blank Report (F7, NEW=1) has no chip yet. Its URL gains a
// /K53--K46 page key (live F7 run, 2026-11-25), so the URL is compared with the boundary (the path up to the id).
const EDITOR = '.object-card-item-unit, .reportObjectsContainer, [data-feature-id=report-authoring-toolbar-undo]';
const base = target.replace(/(\/K53--K46)?\/edit([?#].*)?$/, '');
const inEditor = async () => (await evalJs('location.href')).startsWith(base) && await evalJs(`!!document.querySelector(${JSON.stringify(EDITOR)})`);
let url = '';
for (let i = 0; i < 180; i++) {
  url = await evalJs('location.href');
  if (await inEditor()) break;
  await sleep(500);
}
const editor = await inEditor();
// On a failed login, the page's visible text says why (input values are not part of innerText, so no secret).
const authText = url.includes('/auth/') ? String(await evalJs('document.body ? document.body.innerText : ""')).replace(/\s+/g, ' ').slice(0, 300) : undefined;
console.log(JSON.stringify({ loggedIn: !url.includes('/auth/'), editor, url, seconds: Math.round((Date.now() - started) / 1000), authText }));
ws.close();
