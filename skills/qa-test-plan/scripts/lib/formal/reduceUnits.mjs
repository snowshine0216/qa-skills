// The reduction units of a replay window (replayWindow.mjs replayPlan steps). Positions are indexes into
// plan.steps (the original window). Pure.
// - prePass: the steps that cannot matter to the product (a Bombadil Wait, a step with no replay, a scroll that
//   changed neither the window scroll nor the clickable points, a click whose recorded fingerprint is empty, and,
//   since round 5, a step replayPlan marked inert from the recording: inertSteps.mjs, a title-bar Close the run
//   stayed through). The
//   reduction verifies the pre-pass result with one replay before ddmin starts.
// - bindUnits: one unit per step, except that a network seam joins the next action after it (the action whose
//   request it was armed for): ddmin drops a seam with its action, and a kept action keeps its seam before it.
const NOT_AN_ACTION = new Set(['seam', 'pause', 'skip']);
const CLICKS = new Set(['click', 'doubleClick']);

const emptyFingerprint = fp => Object.values(fp ?? {}).every(v => v === null || v === undefined || v === '');

function dropReason(step) {
  if (typeof step.inert === 'string') return step.inert;
  if (step.type === 'pause') return 'wait';
  if (step.type === 'skip') return 'no replay';
  if (step.type === 'scroll' && step.noEffect === true) return 'scroll with no effect';
  if (CLICKS.has(step.type) && emptyFingerprint(step.fingerprint)) return 'click with no fingerprint';
  return null;
}

export function prePass(steps) {
  const marked = steps.map((step, position) => ({ position, index: step.index, type: step.type, reason: dropReason(step) }));
  return {
    kept: marked.filter(m => m.reason === null).map(m => m.position),
    dropped: marked.filter(m => m.reason !== null),
  };
}

// positions: the window positions the reduction starts from (ascending). Returns units: lists of positions.
export function bindUnits(steps, positions) {
  const { units, seams } = positions.reduce((acc, position) => {
    const type = steps[position].type;
    if (type === 'seam') return { ...acc, seams: [...acc.seams, position] };
    if (NOT_AN_ACTION.has(type)) return { ...acc, units: [...acc.units, [position]] };
    return { units: [...acc.units, [...acc.seams, position]], seams: [] };
  }, { units: [], seams: [] });
  return seams.length ? [...units, seams] : units;
}

export const unitPositions = (units, chosen) => chosen.flatMap(u => units[u]).sort((a, b) => a - b);

export const unitSteps = (steps, units, chosen) => unitPositions(units, chosen).map(position => steps[position]);
