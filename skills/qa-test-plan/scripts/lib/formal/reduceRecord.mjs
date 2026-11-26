// The control of an automatic reduction and the evidence labels. Pure.
// The control replays the final subsequence minus the defect's trigger. The trigger is chosen from ddmin's own
// results, never by hand: a unit is NECESSARY when the final subsequence without it was tested and did not
// reproduce. The trigger is the last necessary unit that is not the oracle's own action (the step whose effect the
// oracle reads: the Close for INV_ASK, the "x" on the named chip for CLICK_DROPPED / stayed / Undo). Dropping the
// oracle's own action makes the oracle unreadable, not false, so it is a trigger only when nothing else is left.
const key = units => units.join(',');

const isXOn = (step, name) => step.name === name && (step.type === 'chipX' || (step.type === 'hoverClick' && step.kind === 'x'));
const ACTS = {
  askMissing: (o, step) => step.type === 'click' && step.fingerprint?.accessibleName === 'Close',
  clickDropped: (o, step) => isXOn(step, o.name),
  goneStaysGone: (o, step) => o.objects.some(obj => obj.via === 'x' && isXOn(step, obj.name)),
  undoArmed: (o, step) => o.objects.some(name => isXOn(step, name)),
};

export const oracleActs = (oracle, step) => (ACTS[oracle.kind] ? ACTS[oracle.kind](oracle, step) : false);

const lastOf = list => (list.length ? list[list.length - 1] : null);

function pick(final, history, observed) {
  const failedWithout = new Set(history.filter(h => h.reproduced === false).map(h => key(h.units)));
  const necessary = final.filter(u => failedWithout.has(key(final.filter(v => v !== u))));
  const free = list => list.filter(u => !observed(u));
  const choices = [
    [lastOf(free(necessary)), 'last necessary step that is not the oracle\'s own action'],
    [lastOf(necessary), 'last necessary step (every necessary step is the oracle\'s own action)'],
    [lastOf(free(final)), 'last step that is not the oracle\'s own action (necessity not tested)'],
    [lastOf(final), final.length === 1 ? 'the only step (the oracle\'s own action)' : 'last step (the oracle\'s own action; necessity not tested)'],
  ];
  return choices.find(([unit]) => unit !== null);
}

// final: ddmin's final units; history: its tested candidates; units: unit -> window positions; steps: plan.steps.
export function triggerUnit({ final, history, units, steps, oracle }) {
  if (!final.length) return null;
  const observed = u => units[u].some(p => oracleActs(oracle, steps[p]));
  const [unit, rule] = pick(final, history, observed);
  const positions = units[unit];
  return { unit, positions, stateIndexes: positions.map(p => steps[p].index), rule };
}

// A recorded Bombadil run has the browser's resource counters in every state; a hand-built trace (the round-2
// scratch reducer wrote `state: { url }` only) does not. --reduce refuses a window with any such state.
export function notRecorded(states, from, to) {
  return states.slice(from, to + 1).filter(s => !s?.metadata?.state?.resources).map(s => s.index);
}

// CONFIRMED (window): the run window itself; (auto-reduced): a mechanical reduction of it; (hand window): the
// window end was set by hand (--onset), so the result can never carry either evidence label.
export function reductionLabel(verdict, { reduced, handWindow = false }) {
  if (handWindow) return `${verdict} (hand window)`;
  return `${verdict} (${reduced ? 'auto-reduced' : 'window'})`;
}
