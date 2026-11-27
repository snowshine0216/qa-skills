// Loop B (ADR 0061 decision 4): bounded tuning of the report-editor profile's action weights from what a run reached.
// A feature control offered in many states but rarely clicked gets more weight; one that takes most feature clicks
// gets a little less. Every weight stays inside its bounds; the history keeps each previous set for a rollback. Pure.
// The weights are the spec's REPORT_MODE generator weights (profiles/report-editor/spec/spec.ts); the spec reads the
// overrides from config.ts TUNING (variant.sh writes it).
export const DEFAULT_WEIGHTS = Object.freeze({ xReady: 250, removeAll: 150, addWanted: 60, menuReady: 60, dragOut: 15 });
export const BOUNDS = Object.freeze(Object.fromEntries(Object.entries(DEFAULT_WEIGHTS).map(([k, v]) => [k, [Math.round(v / 2), v * 2]])));
const KNOB = Object.freeze({ x: 'xReady', removeAll: 'removeAll', addWanted: 'addWanted', menu: 'menuReady', drag: 'dragOut' });
const MIN_OFFERED = 50;
const RARE = 0.05;
const DOMINANT = 0.4;

const clamp = (knob, v) => Math.min(BOUNDS[knob][1], Math.max(BOUNDS[knob][0], Math.round(v)));

function factorOf({ offered, clicked }, totalClicks) {
  if (offered < MIN_OFFERED) return 1;
  if (clicked / offered < RARE) return 1.25;
  return totalClicks > 0 && clicked / totalClicks > DOMINANT ? 0.9 : 1;
}

// reach: { kind: { offered: states it was offered in, clicked: times it was clicked } }
export function nextTuning(tuning, reach) {
  const totalClicks = Object.values(reach).reduce((n, r) => n + r.clicked, 0);
  const changes = Object.entries(reach).filter(([kind]) => KNOB[kind]).flatMap(([kind, r]) => {
    const knob = KNOB[kind];
    const from = tuning.weights[knob] ?? DEFAULT_WEIGHTS[knob];
    const to = clamp(knob, from * factorOf(r, totalClicks));
    return to === from ? [] : [{ knob, from, to, why: `${kind}: offered in ${r.offered} states, clicked ${r.clicked}` }];
  });
  const weights = { ...tuning.weights, ...Object.fromEntries(changes.map(c => [c.knob, c.to])) };
  return { tuning: { weights, history: [...tuning.history, { weights: tuning.weights }] }, changes };
}

export function rollback(tuning) {
  if (!tuning.history.length) return null;
  return { weights: tuning.history.at(-1).weights, history: tuning.history.slice(0, -1) };
}
