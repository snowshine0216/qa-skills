// The live cap: which unknown violation classes get a replay this run, and why the others wait. Pure.
// Order: the earliest class of each property first, then the rest, both by first index. Only the first
// maxClasses of that order may run; each must also fit under the live cap given the minutes already used.
export const LIMIT_REASON = 'over the per-run class limit';

const byFirst = (a, b) => a.first - b.first;

function replayOrder(classes) {
  const sorted = classes.filter(c => c.known === null).sort(byFirst);
  const leads = sorted.filter((c, i) => sorted.findIndex(d => d.property === c.property) === i);
  return [...leads, ...sorted.filter(c => !leads.includes(c))];
}

const capReason = (used, estimate, cap) => `live cap: ${used}+${estimate} > ${cap} min`;

function step({ capMinutes, maxClasses, estimateMinutes }) {
  return (plan, c, index) => {
    const defer = reason => ({ ...plan, deferred: [...plan.deferred, { classId: c.id, reason }] });
    if (index >= maxClasses) return defer(LIMIT_REASON);
    if (plan.used + estimateMinutes > capMinutes) return defer(capReason(plan.used, estimateMinutes, capMinutes));
    return { ...plan, used: plan.used + estimateMinutes, replay: [...plan.replay, c.id] };
  };
}

export function planReplays({ classes, usedMinutes, capMinutes = 90, maxClasses = 2, estimateMinutes = 60 }) {
  const start = { used: usedMinutes, replay: [], deferred: [] };
  const { replay, deferred } = replayOrder(classes).reduce(step({ capMinutes, maxClasses, estimateMinutes }), start);
  return { replay, deferred };
}

export const remainingMinutes = ({ usedMinutes, capMinutes = 90 }) => Math.max(0, capMinutes - usedMinutes);
