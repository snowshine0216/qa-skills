const [port, stepsJson] = process.argv.slice(2);
const steps = JSON.parse(stepsJson);
const tabs = await (await fetch('http://127.0.0.1:'+port+'/json')).json();
const page = tabs.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, {once: true}));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({id: i, method, params})); });
const ev = async (expr) => (await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true})).result?.result?.value;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const find = (sel, text) => `(() => { const els = Array.from(document.querySelectorAll(${JSON.stringify(sel)})).filter(e => e.offsetParent !== null); return els.find(e => !${JSON.stringify(text||'')} || (e.innerText||e.getAttribute('aria-label')||'').trim() === ${JSON.stringify(text||'')}) || null; })()`;
const log = [];
for (const s of steps) {
  if (s.nav) { await send('Page.navigate', {url: s.nav}); log.push('nav'); continue; }
  if (s.sleep) { await sleep(s.sleep); continue; }
  let ok = false;
  for (let i = 0; i < (s.tries ?? 120); i++) { ok = await ev(`(() => { const el = ${find(s.sel, s.text)}; if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true; })()`); if (ok) break; await sleep(500); }
  log.push((ok ? 'ok ' : 'MISSING ') + (s.text || s.sel));
  if (!ok) break;
  await sleep(s.after ?? 1000);
}
await sleep(2500);
const err = await ev(`Array.from(document.querySelectorAll('[role=dialog], .ant-modal')).filter(n => n.offsetParent !== null).map(n => n.innerText.slice(0,200)).join(' || ')`);
const shot = await send('Page.captureScreenshot', {format: 'png'});
(await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(shot.result.data, 'base64'));
console.log(JSON.stringify({log, dialogs: err}));
ws.close();
