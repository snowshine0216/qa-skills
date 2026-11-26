// Replay step executors: each performs one plan step (replayWindow.mjs stepOf) on a Playwright page with a real
// mouse (move, a short hover, then press) and returns a short result line. Every click first reads the element on
// top at its point: a label the D6 rules block (Save, Save As, Delete, ...) is never clicked.
import { blockedLabel } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayVerdict.mjs';
import { fingerprintDiffs } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayWindow.mjs';
import { buttonPoint, chipPoint, elementAt } from './replay-page.mjs';
import { armSeam } from './replay-seam.mjs';

const HOVER_MS = 400;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const KEYS = { 8: 'Backspace', 9: 'Tab', 13: 'Enter', 27: 'Escape', 32: 'Space', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 46: 'Delete' };

// Reads what is on top at p; refuses a blocked label; otherwise reports how it differs from the recorded fingerprint.
// xOf: for a chip "x" press, the chip whose "x" must be on top (then the label rule does not apply).
async function guard(page, p, recorded, xOf = null) {
  const seen = await page.evaluate(elementAt, p);
  if (!seen) return { ok: false, line: 'nothing at the point' };
  if (xOf !== null) return seen.xOf === xOf ? { ok: true, line: '"x" on top' } : { ok: false, line: `"x" of ${xOf} not on top (${seen.fp.tag})` };
  if (blockedLabel(seen.label)) return { ok: false, line: `BLOCKED: "${seen.label.slice(0, 40)}" on top` };
  const diffs = recorded ? fingerprintDiffs(recorded, seen.fp) : [];
  return { ok: true, line: diffs.length ? `fingerprint differs (${diffs.join(', ')}: now ${seen.fp.tag} ${seen.fp.accessibleName ?? seen.fp.textContent ?? ''})` : 'fingerprint ok' };
}

async function pressAt(page, p, recorded, { times = 1, gapMs = 0, dbl = false, xOf = null } = {}) {
  await page.mouse.move(p.x, p.y);
  await sleep(HOVER_MS);
  const g = await guard(page, p, recorded, xOf);
  if (!g.ok) return g.line;
  for (let k = 0; k < times; k += 1) {
    await (dbl ? page.mouse.dblclick(p.x, p.y) : page.mouse.click(p.x, p.y));
    if (gapMs) await sleep(gapMs);
  }
  return g.line;
}

// Hover the named chip, then press its "x" (looked up after the hover: it may render only then).
async function chipX(page, name, times = 1, gapMs = 0) {
  const chip = await page.evaluate(chipPoint, { name, x: false });
  if (!chip) return `no chip ${name}`;
  await page.mouse.move(chip.x, chip.y);
  await sleep(HOVER_MS);
  if (times === 0) return `hover ${name}`;
  const x = await xOnTop(page, name, chip);
  if (!x) return `no "x" on ${name} on top after ${X_TRIES} hovers`;
  return `x on ${name} x${times}: ${await pressAt(page, x, null, { times, gapMs, xOf: name })}`;
}

// The editor curtain can cover the "x" for a while after a load (first live replay: 2 of 3 sessions saw a div on
// top 4 s after the editor showed). Re-hover once a second until the "x" itself is on top, as a person would.
const X_TRIES = 10;
async function xOnTop(page, name, chip) {
  for (let k = 0; k < X_TRIES; k += 1) {
    const x = await page.evaluate(chipPoint, { name, x: true });
    const seen = x && await page.evaluate(elementAt, x);
    if (seen?.xOf === name) return x;
    await page.mouse.move(chip.x, chip.y - 60);
    await sleep(500);
    await page.mouse.move(chip.x, chip.y);
    await sleep(500);
  }
  return null;
}

async function namedButton(page, name, times, gapMs) {
  const p = await page.evaluate(buttonPoint, name);
  if (!p) return `no button ${name}`;
  if (blockedLabel(name)) return `BLOCKED: ${name}`;
  return `${name} x${times}: ${await pressAt(page, p, null, { times, gapMs })}`;
}

const EXEC = {
  chipX: (page, s) => chipX(page, s.name),
  hover: async (page, s) => { await page.mouse.move(s.point.x, s.point.y); await sleep(HOVER_MS); return 'hover only'; },
  click: async (page, s) => `click ${s.target ? `${s.target.kind} ${s.target.name}` : ''}: ${await pressAt(page, s.point, s.fingerprint)}`,
  doubleClick: async (page, s) => `double-click: ${await pressAt(page, s.point, s.fingerprint, { dbl: true })}`,
  typeText: async (page, s) => { await page.keyboard.type(s.text, { delay: 30 }); return `typed ${s.text.length} chars`; },
  pressKey: async (page, s) => { const key = KEYS[s.code] ?? String.fromCharCode(s.code); await page.keyboard.press(key); return `key ${key}`; },
  scroll: async (page, s) => { await page.mouse.move(s.origin.x, s.origin.y); await page.mouse.wheel(0, s.dy); return `scroll ${s.dy}`; },
  drag: async (page, s) => {
    await page.mouse.move(s.from.x, s.from.y); await sleep(HOVER_MS); await page.mouse.down();
    await page.mouse.move(s.to.x, s.to.y, { steps: s.steps || 10 }); await page.mouse.up(); return 'drag';
  },
  reload: async page => { await page.reload({ timeout: 90000 }); return 'reload'; },
  back: async page => { await page.goBack({ timeout: 30000 }); return 'back'; },
  forward: async page => { await page.goForward({ timeout: 30000 }); return 'forward'; },
  hoverClick: (page, s) => (s.kind === 'button' ? namedButton(page, s.name, s.times, s.gapMs) : chipX(page, s.name, s.times, s.gapMs)),
  pause: async (page, s) => { await sleep(s.ms); return `pause ${s.ms} ms`; },
  seam: (page, s, ctx) => armSeam(page, s, ctx.seamLog),
  skip: async (page, s) => `skipped: ${s.note}`,
};

// ctx: { seamLog } (round 2: the seam step logs its arming and the request it hit there).
export async function runStep(page, step, ctx = { seamLog: [] }) {
  const exec = EXEC[step.type];
  if (!exec) return `unknown step ${step.type}`;
  try {
    return await exec(page, step, ctx);
  } catch (e) {
    return `ERR ${String(e.message || e).split('\n')[0].slice(0, 100)}`;
  }
}
