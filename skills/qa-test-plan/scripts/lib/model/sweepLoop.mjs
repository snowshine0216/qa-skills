// One combination of an assumption sweep, as a fold over TLC runs. Pure.
// TLC (no -continue) stops at the first broken invariant or deadlock. Each break is recorded with its path length,
// that invariant leaves the cfg (or the deadlock check is turned off), and TLC runs again, until a run finishes
// with no error: then every invariant has been checked over the whole state space, and each broken one has its
// shortest path. A run never breaks more than one rule, so a combination takes (rules broken + 1) runs.
import { invariantsOf, withConstants, withDeadlockOff, withInvariants } from './sweepCfg.mjs';

export function startCombination(cfg, assignment) {
  return {
    assignment, cfg: withConstants(cfg, assignment), invariants: invariantsOf(cfg),
    breaks: [], deadlock: null, tlcRuns: 0, distinctStates: null, done: false, error: null,
  };
}

const fail = (state, error) => ({ ...state, done: true, error });

function onBroken(state, { name, steps }) {
  if (!state.invariants.includes(name)) return fail(state, `TLC broke ${name}, which this run does not check`);
  const invariants = state.invariants.filter(rule => rule !== name);
  return { ...state, invariants, cfg: withInvariants(state.cfg, invariants), breaks: [...state.breaks, { name, steps }] };
}

function onDeadlock(state, { steps }) {
  if (state.deadlock !== null) return fail(state, 'TLC found a deadlock with the deadlock check off');
  return { ...state, deadlock: steps, cfg: withDeadlockOff(state.cfg) };
}

// verdict: tlcBreak.mjs's reading of the run's tlc.out.
export function advance(state, verdict) {
  const counted = { ...state, tlcRuns: state.tlcRuns + 1 };
  if (verdict.kind === 'broken') return onBroken(counted, verdict);
  if (verdict.kind === 'deadlock') return onDeadlock(counted, verdict);
  if (verdict.kind === 'holds') return { ...counted, done: true, distinctStates: verdict.distinctStates };
  return fail(counted, verdict.reason ?? 'TLC gave no verdict');
}
