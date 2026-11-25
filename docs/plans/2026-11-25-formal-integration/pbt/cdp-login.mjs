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

await send('Page.navigate', { url: target });
for (let i = 0; i < 120 && !(await evalJs('!!document.querySelector("#loginForm")')); i++) await sleep(500);
// The values go into the page as JSON string literals, never into a log.
await evalJs(`(() => { const f = document.querySelector('#loginForm'); const set = (s, v) => { const el = f.querySelector(s); el.focus(); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); }; set('input[name=username]', ${JSON.stringify(user)}); set('input[name=password]', ${JSON.stringify(pass)}); document.querySelector('#loginButton').click(); return true; })()`);
const started = Date.now();
let url = '';
for (let i = 0; i < 240; i++) {
  url = await evalJs('location.href');
  if (url.startsWith(target) && await evalJs('!!document.querySelector(".object-card-item-unit, table, [class*=grid i]")')) break;
  await sleep(500);
}
console.log(JSON.stringify({ loggedIn: url.startsWith(target), url, seconds: Math.round((Date.now() - started) / 1000) }));
ws.close();
