// Steps the recorded run proves had no effect, so the reduction's pre-pass (reduceUnits.mjs) may drop them. Pure.
// Round 5 (owner, 2026-11-26): a title-bar Close is inert when, for CLOSE_SETTLE_MS after the press, every recorded
// state stays on the page it was pressed on, shows no save question, and no Reload, Back or Forward comes in between.
// Round 4's from-load windows for BCIN-10868 and BCIN-10888 start with Close bursts made while the editor was still
// loading: they did nothing in the run, but in a fresh replay session the first one leaves the editor.
// The settle time is well above what the recorded runs show for a Close that acts: the save question or the next
// page is in the first state after the press, at most about 200 ms later (r2-F2-10868, r2-/r4-F4-10888).
import { actionOf, millis, snapshot } from './traceStep.mjs';

export const CLOSE_SETTLE_MS = 5000;
const TITLE_BAR_MAX_Y = 45; // report-editor spec/ask.ts titleClose
const LOADS = new Set(['Reload', 'Back', 'Forward']);

const nameOf = fp => fp?.accessibleName ?? fp?.accessible_name ?? null;

export function isTitleClose(action) {
  const click = action?.Click;
  return Boolean(click) && nameOf(click.fingerprint) === 'Close' && click.point?.y < TITLE_BAR_MAX_Y;
}

const location = state => {
  const loc = snapshot(state, 'abstractLocation');
  return loc ? `${loc.pathname}${loc.hash ?? ''}` : null;
};

// One state after the press: 'settled' (evidence complete), 'acted' (the Close or something else changed the page),
// or null (keep looking).
function reading(state, start, pressedAt, isPress) {
  if (millis(state) - pressedAt >= CLOSE_SETTLE_MS) return 'settled';
  if (!isPress && LOADS.has(actionOf(state))) return 'acted';
  if (snapshot(state, 'saveDialog') === true || location(state) !== start) return 'acted';
  return null;
}

function closeStayed(states, i) {
  const start = location(states[i - 1]);
  if (start === null) return false;
  const pressedAt = millis(states[i]);
  const first = states.slice(i).map((state, k) => reading(state, start, pressedAt, k === 0)).find(r => r !== null);
  return first === 'settled';
}

// The reason state i's action is inert in the recorded run, or null when the run does not prove it.
export function inertReason(states, i) {
  if (!isTitleClose(actionOf(states[i]))) return null;
  return closeStayed(states, i) ? 'close with no effect' : null;
}
