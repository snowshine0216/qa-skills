// The window of a replay, by rule only (the owner's evidence rule: no window end or start is set by hand). Pure.
// - anchorIndex: the window end per property. A property with a rule whose rule finds nothing throws
//   "no anchor: ..." (round 4): never a fallback to the onset. A property with no rule keeps the onset, because its
//   reading is the state the last action made (an error dialog, a console error).
// - windowFloor: a state the window must reach back to (INV_PANELS_STAY: the press that raised the dialog).
// - loadStart (--from-load): the first state after the last page load (Reload, Back, Forward or a navigation)
//   before the anchor, so a replay rebuilds the run's page state from a fresh load; 1 when there is none.
import { actionOf, isWait, millis, snapshot, stepOf } from './traceStep.mjs';

const DROP_MS = 10000;
const METRIC_NAMES = 'Metric Names';
const LOADS = new Set(['Reload', 'Back', 'Forward']);

const noAnchor = (property, why) => { throw new Error(`no anchor: ${property}: ${why}`); };
// The last state index in 1..end that passes `test(state, i)`, or null.
export const lastBefore = (states, end, test) => {
  for (let i = end; i > 0; i -= 1) if (test(states[i], i)) return i;
  return null;
};
const stepAt = (states, i) => stepOf(states[i - 1], states[i]);
const label = step => step.fingerprint?.accessibleName ?? step.fingerprint?.textContent ?? '';
const isXPress = step => step.type === 'chipX' || (step.type === 'hoverClick' && step.kind === 'x');
const isRemoveAll = step => (step.type === 'hoverClick' && step.kind === 'removeAll') || step.target?.kind === 'removeAll'
  || (step.type === 'click' && /^(remove all|clear all)$/i.test(label(step).trim()));
// A removal of one of `names`: an "x" on it, an "x" on Metric Names (it removes every metric), or Remove All.
const removes = names => step => (isXPress(step) && (names.includes(step.name) || step.name === METRIC_NAMES)) || isRemoveAll(step);
const removalBefore = (states, end, test) => lastBefore(states, end, (_, i) => test(stepAt(states, i)));

// INV_RFR_RESETS_UNDO: the last removal of an object the Undo reading names, before the onset.
function undoAnchor(states, onset) {
  const reading = (snapshot(states[onset], 'tracker')?.undoArmed ?? [])[0] ?? '';
  const names = reading.replace(/^Undo enabled after removing\s*/, '').split(',').map(s => s.trim()).filter(Boolean);
  if (!names.length) noAnchor('INV_RFR_RESETS_UNDO', 'no Undo reading at the onset');
  return removalBefore(states, onset, removes(names)) ?? noAnchor('INV_RFR_RESETS_UNDO', `no removal of ${names.join(', ')} before state ${onset}`);
}

// INV_PANELS_STAY: the OK press on an error dialog (the dialog was up in the state before it), before the onset.
const isOkPress = (states, i) => snapshot(states[i - 1], 'errorDialog') && /^ok$/i.test(label(stepAt(states, i)).trim());
const panelsAnchor = (states, onset) => lastBefore(states, onset, (_, i) => isOkPress(states, i))
  ?? noAnchor('INV_PANELS_STAY', `no error-dialog OK press before state ${onset}`);

// INV_GONE_STAYS_GONE: the tracker's reading names the object and how it was removed ("Year stayed (x)"); the
// watch stretch starts at the press, and the anchor is the last such removal press at or before that start.
const watching = (state, name) => (snapshot(state, 'tracker')?.watch ?? []).some(entry => entry.startsWith(`${name} `));
function goneAnchor(states, onset) {
  const m = /^(.*) (stayed|back) \((.*)\)$/.exec((snapshot(states[onset], 'tracker')?.gone ?? [])[0] ?? '');
  if (!m) noAnchor('INV_GONE_STAYS_GONE', 'no tracker reading at the onset');
  const [, name, , via] = m;
  let start = onset;
  while (start > 1 && watching(states[start - 1], name)) start -= 1;
  const test = via === 'removeAll' ? isRemoveAll : step => isXPress(step) && (step.name === name || step.name === METRIC_NAMES);
  return removalBefore(states, start, test) ?? noAnchor('INV_GONE_STAYS_GONE', `no ${via} removal of ${name} at or before state ${start}`);
}

const isClose = state => {
  const fp = actionOf(state)?.Click?.fingerprint ?? {};
  return (fp.accessibleName ?? fp.accessible_name) === 'Close';
};
// INV_ASK is read in the state after the Close (the page is already leaving): the window ends at that Close.
const askAnchor = (states, onset) => lastBefore(states, onset, isClose) ?? noAnchor('INV_ASK', `no Close before state ${onset}`);
// CLICK_DROPPED is read DROP_MS after the press: the window ends at the last "x" on the named chip that old.
function dropAnchor(states, onset) {
  const name = /^x on (.*): no request/.exec((snapshot(states[onset], 'dropReading')?.dropped ?? [])[0] ?? '')?.[1];
  if (!name) noAnchor('CLICK_DROPPED', 'no drop reading at the onset');
  const latest = millis(states[onset]) - DROP_MS;
  const pressOn = (state, i) => millis(state) <= latest && isXPress(stepAt(states, i)) && stepAt(states, i).name === name;
  return lastBefore(states, onset, pressOn) ?? noAnchor('CLICK_DROPPED', `no "x" on ${name} ${DROP_MS / 1000} s before state ${onset}`);
}

const ANCHORS = {
  INV_GONE_STAYS_GONE: goneAnchor, INV_ASK: askAnchor, CLICK_DROPPED: dropAnchor,
  INV_RFR_RESETS_UNDO: undoAnchor, INV_PANELS_STAY: panelsAnchor,
};
export function anchorIndex(states, property, onset) {
  return ANCHORS[property] ? ANCHORS[property](states, onset) : onset;
}

// INV_PANELS_STAY: the last non-Wait action at or before the first state of the dialog the OK closed.
export function windowFloor(states, property, anchor) {
  if (property !== 'INV_PANELS_STAY') return null;
  let first = anchor - 1;
  while (first > 1 && snapshot(states[first - 1], 'errorDialog')) first -= 1;
  return lastBefore(states, first, state => actionOf(state) !== null && !isWait(actionOf(state))) ?? first;
}

const page = state => String(state?.metadata?.state?.url ?? '').split('#')[0];
const isLoad = (states, i) => LOADS.has(actionOf(states[i])) || page(states[i]) !== page(states[i - 1]);
// The state index of the last load before `anchor`, or null. The anchor's own navigation (a Close whose state is
// already the next page) is the window's last step, not its load.
export const lastLoad = (states, anchor) => lastBefore(states, anchor - 1, (_, i) => isLoad(states, i));
export function loadStart(states, anchor) {
  const load = lastLoad(states, anchor);
  return load === null ? 1 : load + 1;
}
