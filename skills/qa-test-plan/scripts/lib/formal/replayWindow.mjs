// A `bombadil trace --json` run and one violated property to a replay plan: the action window before the onset,
// as replay steps a human-paced Playwright session can perform, plus the oracle to check after it. Pure.
// State i's metadata.action is the action that led to state i; state i-1's featureTargets snapshot names the
// control a click aimed at (spec targets.ts), so a chip "x" click becomes "x on <chip>" rather than a bare point.
import { oracleFor } from './replayOracle.mjs';

const MAX_PAUSE_MS = 10000;
const DROP_MS = 10000;
const FP_FIELDS = [['tag', 'tag'], ['id', 'id'], ['role', 'role'], ['testId', 'test_id'], ['accessibleName', 'accessible_name'],
  ['textContent', 'text_content'], ['structuralPath', 'structural_path']];
const COMPARED = ['tag', 'id', 'role', 'testId', 'accessibleName', 'textContent'];

export function parseTraceText(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) return JSON.parse(trimmed);
  return trimmed.split('\n').filter(line => line.trim() !== '').map(line => JSON.parse(line));
}

const actionOf = state => state?.metadata?.action ?? null;
const isWait = action => action === 'Wait';
const snapshot = (state, name) => (state?.metadata?.snapshots ?? []).find(item => item?.name === name)?.value;
const millis = state => Math.round((state?.metadata?.timestamp ?? 0) / 1000);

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

function camelFingerprint(fp = {}) {
  return Object.fromEntries(FP_FIELDS.map(([camel, snake]) => [camel, fp[camel] ?? fp[snake] ?? null]).filter(([, v]) => v !== null));
}

export function fingerprintDiffs(recorded, seen) {
  return COMPARED.filter(key => recorded[key] !== undefined && recorded[key] !== null && recorded[key] !== seen?.[key]);
}

const samePoint = (a, b) => a && b && a.x === b.x && a.y === b.y;
const targetAt = (prev, point) => (snapshot(prev, 'featureTargets') ?? []).find(t => samePoint(t.point, point)) ?? null;

function clickStep(index, prev, { fingerprint, point }) {
  const fp = camelFingerprint(fingerprint);
  const target = targetAt(prev, point);
  if (target && !target.ready) {
    return { index, type: 'hover', point, fingerprint: fp, note: `hover click on ${target.kind} ${target.name}: in the run the press landed on ${fp.tag ?? 'an overlay'}` };
  }
  if (target?.kind === 'x') return { index, type: 'chipX', name: target.name, point, fingerprint: fp };
  return { index, type: 'click', point, fingerprint: fp, ...(target ? { target: { kind: target.kind, name: target.name } } : {}) };
}

function customStep(index, { name, arguments: args1, args: args2 }) {
  const args = args1 ?? args2 ?? [];
  // Round 2: the network seam (pbt/net.ts t33Seam) is re-armed at the same step (replay-seam.mjs).
  if (name === 't33Seam') return { index, type: 'seam', kind: args[0], mode: args[1], holdMs: args[2] };
  if (name !== 't32SyntheticClicks') return { index, type: 'skip', note: `custom action ${name} has no replay` };
  const [kind, target, times, gapMs] = args;
  return { index, type: 'hoverClick', kind, name: target, times, gapMs };
}

const SIMPLE = {
  DoubleClick: (index, a) => ({ index, type: 'doubleClick', point: a.point, fingerprint: camelFingerprint(a.fingerprint) }),
  TypeText: (index, a) => ({ index, type: 'typeText', text: String(a.text ?? '') }),
  PressKey: (index, a) => ({ index, type: 'pressKey', code: a.code }),
  ScrollUp: (index, a) => ({ index, type: 'scroll', origin: a.origin, dy: -a.distance }),
  ScrollDown: (index, a) => ({ index, type: 'scroll', origin: a.origin, dy: a.distance }),
  MouseDrag: (index, a) => ({ index, type: 'drag', from: a.from, to: a.to, steps: a.steps }),
};
const NAMED = { Reload: 'reload', Back: 'back', Forward: 'forward' };
const SCROLLS = new Set(['ScrollUp', 'ScrollDown']);
// A scroll had no effect when neither the window scroll nor the clickable points changed (both recorded).
const VIEW = ['window', 'clickablePoints'];
const sameView = (prev, state) => VIEW.every(name => snapshot(prev, name) !== undefined
  && JSON.stringify(snapshot(prev, name)) === JSON.stringify(snapshot(state, name)));

export function stepOf(prev, state) {
  const index = state.index;
  const action = actionOf(state);
  if (action === null) return { index, type: 'skip', note: 'no action (initial state)' };
  if (isWait(action)) return { index, type: 'pause', ms: Math.min(MAX_PAUSE_MS, Math.max(0, millis(state) - millis(prev))) };
  if (typeof action === 'string') return NAMED[action] ? { index, type: NAMED[action] } : { index, type: 'skip', note: action };
  const [kind] = Object.keys(action);
  if (kind === 'Click') return clickStep(index, prev, action.Click);
  if (kind === 'Custom') return customStep(index, action.Custom);
  if (SCROLLS.has(kind)) return { ...SIMPLE[kind](index, action[kind]), noEffect: sameView(prev, state) };
  if (SIMPLE[kind]) return SIMPLE[kind](index, action[kind]);
  return { index, type: 'skip', note: `${kind} has no replay` };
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
