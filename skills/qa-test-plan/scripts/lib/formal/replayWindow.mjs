// A `bombadil trace --json` run and one violated property to a replay plan: the action window before the onset,
// as replay steps a human-paced Playwright session can perform, plus the oracle to check after it. Pure.
// The step conversion is traceStep.mjs (re-exported here).
import { oracleFor } from './replayOracle.mjs';
import { anchorIndex, lastBefore, lastLoad, loadStart, windowFloor } from './replayAnchors.mjs';
import { inertReason } from './inertSteps.mjs';
import { actionOf, isWait, MAX_PAUSE_MS, snapshot, stepOf } from './traceStep.mjs';

export { anchorIndex } from './replayAnchors.mjs';
export { fingerprintDiffs, stepOf } from './traceStep.mjs';

export function parseTraceText(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) return JSON.parse(trimmed);
  return trimmed.split('\n').filter(line => line.trim() !== '').map(line => JSON.parse(line));
}

export function findOnset(states, property) {
  const hit = states.find(state => (state.metadata?.violations ?? []).some(v => v?.name === property));
  return hit ? states.indexOf(hit) : null;
}

// The last n non-Wait actions up to and including `to`, with the Waits between them.
export function windowRange(states, to, n) {
  const picked = states.slice(1, to + 1).map((state, k) => ({ i: k + 1, action: actionOf(state) }))
    .filter(({ action }) => action !== null && !isWait(action)).slice(-n);
  return { from: picked.length ? picked[0].i : to, to };
}

// Consecutive pauses fold into one, so a run of Bombadil Waits is one human pause.
const foldPauses = steps => steps.reduce((acc, step) => {
  const last = acc[acc.length - 1];
  if (step.type === 'pause' && last?.type === 'pause') return [...acc.slice(0, -1), { ...last, ms: Math.min(MAX_PAUSE_MS, last.ms + step.ms) }];
  return [...acc, step];
}, []);

const violatedAt = (state, property) => (state?.metadata?.violations ?? []).some(v => v?.name === property);

// The window: the last `window` non-Wait actions up to the anchor, or (fromLoad) everything after the last page
// load; an INV_PANELS_STAY window always reaches back to the press that raised the dialog (replayAnchors.mjs).
function planWindow(states, property, anchor, { window, fromLoad }) {
  const range = fromLoad ? { from: loadStart(states, anchor), to: anchor } : windowRange(states, anchor, window);
  const floor = windowFloor(states, property, anchor);
  const from = floor === null ? range.from : Math.min(range.from, floor);
  return { from, to: range.to, windowMode: fromLoad ? 'from-load' : 'actions', load: fromLoad ? lastLoad(states, anchor) : null };
}

// at: a later violating state (another class of the same property); default the first. onset: the window end.
export function replayPlan(states, property, { window = 8, onset: given, at, fromLoad = false } = {}) {
  if (Number.isInteger(at) && !violatedAt(states[at], property)) throw new Error(`${property} is not violated at state ${at}`);
  const onset = Number.isInteger(at) ? at : findOnset(states, property);
  if (onset === null) throw new Error(`${property} is never violated in this trace`);
  const anchor = Number.isInteger(given) ? given : anchorIndex(states, property, onset);
  const { from, to, windowMode, load } = planWindow(states, property, anchor, { window, fromLoad });
  const carried = carriedSeam(states, from);
  const own = foldPauses(states.slice(from, to + 1).map((state, k) => markInert(states, from + k, stepOf(states[from + k - 1], state))));
  const steps = carried === null ? own : [{ ...stepOf(states[carried - 1], states[carried]), carried: true }, ...own];
  return { property, onset, anchor, from, to, window: fromLoad ? null : window, windowMode, load, carriedSeam: carried, steps, oracle: oracleFor(states, property, onset) };
}

// Round 5: a step the recorded run proves inert carries the reason; the reduction's pre-pass drops it.
function markInert(states, i, step) {
  const inert = inertReason(states, i);
  return inert === null ? step : { ...step, inert };
}

// Round 3: a seam armed before the window and still armed when it starts is part of the page state the window
// starts in, so its arming (the last t33Seam before the window) is carried in as the first step. Else null.
function carriedSeam(states, from) {
  if (!snapshot(states[from - 1], 'netState')?.armed) return null;
  return lastBefore(states, from - 1, state => actionOf(state)?.Custom?.name === 't33Seam');
}
