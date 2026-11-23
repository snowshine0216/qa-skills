import fs from 'node:fs';
import { spawn } from 'node:child_process';
const env = Object.fromEntries(fs.readFileSync(process.env.ENV_FILE,'utf8').split('\n').filter(l=>/^[A-Z0-9_]+=/.test(l)).map(l=>{const i=l.indexOf('=');return [l.slice(0,i), l.slice(i+1).replace(/^"|"$/g,'')];}));
const [port, profile, target] = process.argv.slice(2);
const chrome = spawn(process.env.CHROME, ['--headless=new', '--remote-debugging-port='+port, '--user-data-dir='+profile, '--no-first-run', '--window-size=1024,768', 'about:blank'], {detached: true, stdio: 'ignore'});
chrome.unref();
fs.writeFileSync(profile + '.pid', String(chrome.pid));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let tabs; for (let i = 0; i < 50; i++) { try { tabs = await (await fetch('http://127.0.0.1:'+port+'/json')).json(); break; } catch { await sleep(200); } }
const page = tabs.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, {once: true}));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({id: i, method, params})); });
const evalJs = async (expr) => (await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true})).result?.result?.value;
await send('Page.navigate', {url: target});
for (let i = 0; i < 120 && !(await evalJs('!!document.querySelector("#loginForm")')); i++) await sleep(500);
const fill = `(() => { const f = document.querySelector('#loginForm'); const set = (s, v) => { const el = f.querySelector(s); el.focus(); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); }; set('input[name=username]', ${JSON.stringify(env.QA_LANE_1_USER)}); set('input[name=password]', ${JSON.stringify(env.QA_LANE_1_PASS)}); document.querySelector('#loginButton').click(); return true; })()`;
await evalJs(fill);
let url = ''; const t0 = Date.now();
for (let i = 0; i < 240; i++) { url = await evalJs('location.href'); if (url.startsWith(target) && await evalJs('!!document.querySelector("table, [class*=grid i]")')) break; await sleep(500); }
console.log(JSON.stringify({loggedIn: url.startsWith(target), url, seconds: Math.round((Date.now()-t0)/1000)}));
ws.close();
