// Shadow-DOM-piercing locate/click helpers for MicroStrategy's custom-rendered widgets.
//
// Why: on some MSTR envs many controls live inside shadow roots and use non-breaking spaces in
// their text. agent-browser's `find` pierces shadow DOM, but page `eval` (document.querySelectorAll)
// does NOT, and mstrmojo "buttons" are generic DIVs that only react to real mouse events (not
// element.click()). These helpers walk document + every shadowRoot, match by whitespace-normalized
// text / aria-label, and either call .click() (for elements with real click handlers, e.g. rows)
// or return the element's center so the caller can drive real mouse-down/up (for mstrmojo widgets).
//
// pierceExpr/builders are PURE (string in → string out) and unit-tested. The click helpers are
// effectful (run agent-browser) and live-verified, like the other handlers.

// Shared in-page walker + text normalizer, injected into every expression.
const PRELUDE = `
function* __walk(root){const els=root.querySelectorAll('*');for(const el of els){yield el;if(el.shadowRoot)yield* __walk(el.shadowRoot);}}
function __norm(s){return (s||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();}
function __own(el){return __norm(Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(''));}
function __vis(el){const r=el.getBoundingClientRect();return r.width>0&&r.height>0?r:null;}
function __match(el,S){
  if(S.tag&&el.tagName!==S.tag.toUpperCase())return false;
  if(S.cls&&!(el.classList&&el.classList.contains(S.cls)))return false;
  if(S.text!=null){const a=__norm(el.getAttribute&&el.getAttribute('aria-label'));if(__own(el)!==S.text&&a!==S.text)return false;}
  if(S.contains!=null&&__norm(el.innerText).indexOf(S.contains)<0)return false;
  return true;
}
function __center(r){return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};}`

// Find the first visible element matching `spec` and return its center {x,y,tag} (or null).
// spec: { text?, contains?, tag?, cls? }
export function pierceCenterExpr(spec = {}) {
  return `(function(){${PRELUDE}
const S=${JSON.stringify(spec)};
for(const el of __walk(document)){const r=__vis(el);if(!r)continue;if(__match(el,S)){const c=__center(r);c.tag=el.tagName;return c;}}
return null;})()`
}

// Find the first visible element matching `spec` and call .click() on it. Returns {clicked,tag} or null.
export function pierceClickExpr(spec = {}) {
  return `(function(){${PRELUDE}
const S=${JSON.stringify(spec)};
for(const el of __walk(document)){const r=__vis(el);if(!r)continue;if(__match(el,S)){el.click();return {clicked:true,tag:el.tagName};}}
return null;})()`
}

// Find the tightest visible row whose text contains `rowText` AND has a checkbox descendant,
// then return that checkbox's center {x,y,tag} (or null). Used for selectable tables in shadow DOM.
export function pierceRowCheckboxExpr(rowText) {
  return `(function(){${PRELUDE}
const want=${JSON.stringify(rowText)};
const CB='input[type=checkbox],[role=checkbox],[class*=heckBox],[class*=heckbox]';
let best=null,bestArea=Infinity;
for(const el of __walk(document)){const r=__vis(el);if(!r)continue;if(__norm(el.innerText).indexOf(want)<0)continue;if(!el.querySelector||!el.querySelector(CB))continue;const a=r.width*r.height;if(a<bestArea){best=el;bestArea=a;}}
if(!best)return null;
const cb=best.querySelector(CB);const r=__vis(cb)||cb.getBoundingClientRect();const c=__center(r);c.tag=cb.tagName;return c;})()`
}

// ---- effectful runtime helpers (run agent-browser via ctx.runCommand) ----

// Run an eval expression and parse its (pretty-printed JSON) result. Returns the parsed value,
// or null on not-found / non-zero exit / unparseable output.
export function evalValue(ctx, expr) {
  const out = ctx.runCommand(['eval', expr], { cwd: ctx.runDir })
  if (out.status !== 0) return null
  const s = (out.stdout || '').trim()
  if (s === '' || s === 'null' || s === 'undefined') return null
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}

// Drive a real mouse click at viewport (x,y) — needed for mstrmojo generic-DIV widgets.
export function mouseClickAt(ctx, x, y) {
  ctx.runCommand(['mouse', 'move', String(x), String(y)], { cwd: ctx.runDir })
  ctx.runCommand(['mouse', 'down'], { cwd: ctx.runDir })
  return ctx.runCommand(['mouse', 'up'], { cwd: ctx.runDir })
}

// Locate by `spec`, then real-mouse-click its center. Returns true on success.
export function pierceMouseClick(ctx, spec) {
  const c = evalValue(ctx, pierceCenterExpr(spec))
  if (!c || typeof c.x !== 'number') return false
  mouseClickAt(ctx, c.x, c.y)
  return true
}

// Locate by `spec`, then DOM .click() it (for elements with real click handlers, e.g. rows). Returns true.
export function pierceDomClick(ctx, spec) {
  const r = evalValue(ctx, pierceClickExpr(spec))
  return !!(r && r.clicked)
}

// Check the checkbox in the table row whose text contains `rowText` (real-mouse-click). Returns true.
export function pierceCheckRow(ctx, rowText) {
  const c = evalValue(ctx, pierceRowCheckboxExpr(rowText))
  if (!c || typeof c.x !== 'number') return false
  mouseClickAt(ctx, c.x, c.y)
  return true
}
