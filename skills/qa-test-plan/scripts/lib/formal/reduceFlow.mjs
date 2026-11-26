// The automatic reduction of a replay window and its gate. No I/O of its own: the session runner (`test`, one
// fresh session per call) and the gate (`gate`, 3 fresh sessions and the 2-of-3 rule) are injected by the CLI
// (pbt/replay-reduce.mjs). Order: the pre-pass result is replayed once; if it does not reproduce, the whole window
// is; ddmin starts from whichever reproduced (it needs a reproducing start) and runs to 1-minimality or the budget.
// An invalid session (login failure, session cap, app missing, ...) is retried, never counted as a pass or fail and
// not charged to the budget; a candidate with maxInvalid invalid retries in a row stops the reduction. Like the
// budget, that stop keeps the smallest reproducing candidate so far (round 5: BCIN-10868 had reproduced 14 of 56
// steps when the host began failing every session, and the flow had gated the 56).
import { ddminNext } from './ddmin.mjs';
import { reductionLabel, triggerUnit } from './reduceRecord.mjs';
import { bindUnits, prePass, unitPositions } from './reduceUnits.mjs';

const resultOf = s => (!s.valid ? 'invalid' : s.reproduced ? 'reproduced' : 'not reproduced');
const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// One candidate: sessions until one is valid (at most 1 + maxInvalid).
async function testCandidate(steps, positions, { test, maxInvalid, phase, n }) {
  const sessions = [];
  while (sessions.length <= maxInvalid && !sessions.some(s => s.valid)) {
    sessions.push(await test(positions.map(p => steps[p]), { phase, n, attempt: sessions.length + 1 }));
  }
  const last = sessions[sessions.length - 1];
  return { n, phase, positions, stateIndexes: positions.map(p => steps[p].index), result: resultOf(last), sessions };
}

async function chooseBase(steps, pre, all, run) {
  const tried = [];
  const prePassChanged = pre.dropped.length > 0 && pre.kept.length > 0;
  const options = [...(prePassChanged ? [['pre-pass', pre.kept]] : []), ['window', all]];
  for (const [phase, positions] of options) {
    const c = await run(positions, phase);
    tried.push(c);
    if (c.result !== 'not reproduced') return { tried, base: c.result === 'reproduced' ? { phase, positions } : null, invalid: c.result === 'invalid' };
  }
  return { tried, base: null, invalid: false };
}

// ddmin's current subset (the smallest reproducing candidate so far) when it must stop before 1-minimality.
function stoppedEarly(size, history) {
  const at = ddminNext(size, history, { budget: history.length });
  return { final: at.final, oneMinimal: false, budgetExhausted: false, stoppedBy: 'invalid sessions', tested: at.tested };
}

async function runDdmin(units, budget, run) {
  const tried = [];
  for (;;) {
    const history = tried.map(c => ({ units: c.units, reproduced: c.result === 'reproduced' }));
    const next = ddminNext(units.length, history, { budget });
    if (next.done) return { tried, history, ddmin: { final: next.final, oneMinimal: next.oneMinimal, budgetExhausted: next.budgetExhausted, tested: next.tested }, invalid: false };
    const c = { units: next.candidate, ...(await run(unitPositions(units, next.candidate), 'ddmin')) };
    if (c.result === 'invalid') return { tried: [...tried, c], history, ddmin: stoppedEarly(units.length, history), invalid: true };
    tried.push(c);
  }
}

const sessionCounts = candidates => {
  const all = candidates.flatMap(c => c.sessions);
  return { valid: all.filter(s => s.valid).length, invalid: all.filter(s => !s.valid).length };
};

function finish(plan, { pre, base, candidates, units, ddmin, history, status, budget }) {
  const all = plan.steps.map((_, p) => p);
  const finalPositions = ddmin ? unitPositions(units, ddmin.final) : (base?.positions ?? all);
  // Without a ddmin result (no reproducing base, nothing to reduce) the trigger comes from the final's own units
  // with no necessity results, in case the gate still confirms.
  const finalUnits = units ?? bindUnits(plan.steps, finalPositions);
  const chosen = ddmin ? ddmin.final : finalUnits.map((_, u) => u);
  const trigger = triggerUnit({ final: chosen, history: history ?? [], units: finalUnits, steps: plan.steps, oracle: plan.oracle });
  const left = trigger ? finalPositions.filter(p => !trigger.positions.includes(p)) : [];
  const controlPositions = left.length ? left : null;
  const at = positions => positions.map(p => plan.steps[p].index);
  const reduced = !sameList(finalPositions, all);
  return {
    budget, prePass: pre, base, units: units ?? null, candidates, ddmin: ddmin ?? null, sessions: sessionCounts(candidates),
    final: { positions: finalPositions, stateIndexes: at(finalPositions) }, trigger,
    control: controlPositions && { positions: controlPositions, stateIndexes: at(controlPositions) },
    reduced, status: status ?? (reduced ? 'reduced' : 'no step could be dropped'),
  };
}

export async function reduceWindow({ plan, budget = 30, test, maxInvalid = 3 }) {
  const steps = plan.steps;
  const all = steps.map((_, p) => p);
  const pre = prePass(steps);
  let n = 0;
  const run = (positions, phase) => testCandidate(steps, positions, { test, maxInvalid, phase, n: (n += 1) });
  if (!pre.dropped.length && bindUnits(steps, all).length <= 1) return finish(plan, { pre, candidates: [], status: 'nothing to reduce', budget });
  const chosen = await chooseBase(steps, pre, all, run);
  if (!chosen.base) return finish(plan, { pre, base: null, candidates: chosen.tried, status: chosen.invalid ? 'invalid sessions' : 'base did not reproduce', budget });
  const units = bindUnits(steps, chosen.base.positions);
  const left = budget - sessionCounts(chosen.tried).valid;
  const d = await runDdmin(units, left, run);
  const candidates = [...chosen.tried, ...d.tried];
  return finish(plan, { pre, base: chosen.base, candidates, units, ddmin: d.ddmin, history: d.history, status: d.invalid ? 'invalid sessions' : undefined, budget });
}

// The gate on the final subsequence, then (only when it confirms) the control: the final minus the trigger.
export async function gateReduction({ plan, reduction, gate, handWindow = false }) {
  const stepsAt = positions => positions.map(p => plan.steps[p]);
  const g = await gate(stepsAt(reduction.final.positions), 'gate');
  const control = g.verdict !== 'CONFIRMED' ? { skipped: 'the gate did not confirm' }
    : reduction.control ? await gate(stepsAt(reduction.control.positions), 'control') : { skipped: 'no control: dropping the trigger leaves no step' };
  const label = reductionLabel(g.verdict, { reduced: reduction.reduced, handWindow });
  return { gate: g, control, label, controlHolds: control.verdict ? control.verdict === 'NOT_CONFIRMED' : null };
}
