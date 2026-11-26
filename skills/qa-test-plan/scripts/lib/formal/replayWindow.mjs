// A `bombadil trace --json` run and one violated property to a replay plan: the action window before the onset,
// as replay steps a human-paced Playwright session can perform, plus the oracle to check after it. Pure.
// The step conversion is traceStep.mjs (re-exported here).
import { oracleFor } from './replayOracle.mjs';
import { actionOf, isWait, MAX_PAUSE_MS, millis, snapshot, stepOf } from './traceStep.mjs';

export { fingerprintDiffs, stepOf } from './traceStep.mjs';

const DROP_MS = 10000;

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

const watching = (state, name) => (snapshot(state, 'tracker')?.watch ?? []).some(entry => entry.startsWith(`${name} `));
const stayedName = state => {
  const first = (snapshot(state, 'tracker')?.gone ?? [])[0] ?? '';
  const m = /^(.*) stayed \(/.exec(first);
  return m ? m[1] : null;
};

function stayedAnchor(states, onset) {
  const name = stayedName(states[onset]);
  if (!name) return onset;
  let i = onset;
  while (i > 1 && watching(states[i - 1], name)) i -= 1;
  return i;
}

// The last state index in 1..end that passes `test(state, i)`, or null.
const lastBefore = (states, end, test) => {
  for (let i = end; i > 0; i -= 1) if (test(states[i], i)) return i;
  return null;
};
const isClose = state => {
  const fp = actionOf(state)?.Click?.fingerprint ?? {};
  return (fp.accessibleName ?? fp.accessible_name) === 'Close';
};
// INV_ASK is read in the state after the Close (the page is already leaving): the window ends at that Close.
const askAnchor = (states, onset) => lastBefore(states, onset, isClose) ?? onset;
// CLICK_DROPPED is read DROP_MS after the press: the window ends at the last "x" on the named chip that old.
function dropAnchor(states, onset) {
  const name = /^x on (.*): no request/.exec((snapshot(states[onset], 'dropReading')?.dropped ?? [])[0] ?? '')?.[1];
  if (!name) return onset;
  const latest = millis(states[onset]) - DROP_MS;
  const pressOn = (state, i) => {
    const step = stepOf(states[i - 1], state);
    return millis(state) <= latest && step.name === name && (step.type === 'chipX' || (step.type === 'hoverClick' && step.kind === 'x'));
  };
  return lastBefore(states, onset, pressOn) ?? onset;
}

// The window end is a rule per property, never a hand pick: a "stayed" reading is a timer that ran out
// GONE_STAYED_MS after the click, so the window ends at that click (the start of the stretch where the tracker
// watched the object); INV_ASK and CLICK_DROPPED as above. Any other reading keeps the onset.
const ANCHORS = { INV_GONE_STAYS_GONE: stayedAnchor, INV_ASK: askAnchor, CLICK_DROPPED: dropAnchor };
export function anchorIndex(states, property, onset) {
  return ANCHORS[property] ? ANCHORS[property](states, onset) : onset;
}

// Consecutive pauses fold into one, so a run of Bombadil Waits is one human pause.
const foldPauses = steps => steps.reduce((acc, step) => {
  const last = acc[acc.length - 1];
  if (step.type === 'pause' && last?.type === 'pause') return [...acc.slice(0, -1), { ...last, ms: Math.min(MAX_PAUSE_MS, last.ms + step.ms) }];
  return [...acc, step];
}, []);

const violatedAt = (state, property) => (state?.metadata?.violations ?? []).some(v => v?.name === property);

// at: a later violating state (another class of the same property); default the first. onset: the window end.
export function replayPlan(states, property, { window = 8, onset: given, at } = {}) {
  if (Number.isInteger(at) && !violatedAt(states[at], property)) throw new Error(`${property} is not violated at state ${at}`);
  const onset = Number.isInteger(at) ? at : findOnset(states, property);
  if (onset === null) throw new Error(`${property} is never violated in this trace`);
  const anchor = Number.isInteger(given) ? given : anchorIndex(states, property, onset);
  const { from, to } = windowRange(states, anchor, window);
  const carried = carriedSeam(states, from);
  const own = foldPauses(states.slice(from, to + 1).map((state, k) => stepOf(states[from + k - 1], state)));
  const steps = carried === null ? own : [{ ...stepOf(states[carried - 1], states[carried]), carried: true }, ...own];
  return { property, onset, anchor, from, to, window, carriedSeam: carried, steps, oracle: oracleFor(states, property, onset) };
}

// Round 3: a seam armed before the window and still armed when it starts is part of the page state the window
// starts in, so its arming (the last t33Seam before the window) is carried in as the first step. Else null.
function carriedSeam(states, from) {
  if (!snapshot(states[from - 1], 'netState')?.armed) return null;
  return lastBefore(states, from - 1, state => actionOf(state)?.Custom?.name === 't33Seam');
}
