// What a run reached (loop B input): per feature kind, the states it was offered in (spec featureTargets) and the
// clicks that hit it (the click point matches a target of the state before, the way traceStep.stepOf maps clicks).
// Pure.
const targetsOf = state => (state?.metadata?.snapshots ?? []).find(s => s?.name === 'featureTargets')?.value ?? [];
const clickPoint = state => state?.metadata?.action?.Click?.point ?? null;
const same = (a, b) => a && b && a.x === b.x && a.y === b.y;
const bump = (acc, kind, key) => ({ ...acc, [kind]: { offered: 0, clicked: 0, ...acc[kind], [key]: (acc[kind]?.[key] ?? 0) + 1 } });

export function reachOf(states) {
  return states.reduce((acc, state, i) => {
    const offered = [...new Set(targetsOf(state).map(t => t.kind))].reduce((a, kind) => bump(a, kind, 'offered'), acc);
    const p = clickPoint(state);
    const hit = p && i > 0 ? targetsOf(states[i - 1]).find(t => same(t.point, p)) : null;
    return hit ? bump(offered, hit.kind, 'clicked') : offered;
  }, {});
}
