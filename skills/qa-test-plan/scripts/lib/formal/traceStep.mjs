// One `bombadil trace --json` state to the replay step that made it. Pure.
// State i's metadata.action is the action that led to state i; state i-1's featureTargets snapshot names the
// control a click aimed at (spec targets.ts), so a chip "x" click becomes "x on <chip>" rather than a bare point.
export const MAX_PAUSE_MS = 10000;
const FP_FIELDS = [['tag', 'tag'], ['id', 'id'], ['role', 'role'], ['testId', 'test_id'], ['accessibleName', 'accessible_name'],
  ['textContent', 'text_content'], ['structuralPath', 'structural_path']];
const COMPARED = ['tag', 'id', 'role', 'testId', 'accessibleName', 'textContent'];

export const actionOf = state => state?.metadata?.action ?? null;
export const isWait = action => action === 'Wait';
export const snapshot = (state, name) => (state?.metadata?.snapshots ?? []).find(item => item?.name === name)?.value;
export const millis = state => Math.round((state?.metadata?.timestamp ?? 0) / 1000);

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
  // Round 2: the network seam (report-editor spec/net.ts t33Seam) is re-armed at the same step (replay-seam.mjs).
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
