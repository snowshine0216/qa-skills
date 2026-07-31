// skills/qa-browser-test/scripts/lib/scenario-execution/phase2Wiring.mjs
// Plan-D live-dispatch wiring helpers (pure; no I/O). They compose the Phase-2 signal
// sources (capture capability, invariants.json) into the opts the live runExecution I/O
// layer applies at the scenario dispatch.
//
// Every feature is default-OFF when its producing signal is absent, so a run with no live
// capture/invariants yields opts byte-identical to the pre-Plan-D
// `buildScenarioPrompt(..., { strategyTestRunDir })` call — the additive-safety contract.
//
// `preflight` / `persistenceProbeEnabled` are GONE (eleventh pass). Only `invariants` is
// actually fed today: it is read from the run dir's invariants.json by `loadInvariantsDoc`.
// `capture` still has NO writer anywhere in this repo, so `c3Enabled` is false in every run
// that has ever executed — see the note on `decideCaptureCapability` (captureAdapter.mjs)
// for why that one is kept rather than retired alongside the preflight channel.

import { bindInvariants } from './invariantOracle.mjs'

// Pure: derive the Phase-2 buildScenarioPrompt opts.
//   - c3Enabled       ← capture.c3Enabled (decideCaptureCapability output)
//   - boundInvariants ← bindInvariants(scenario, invariants.json)
// `invariants` accepts either the raw array or the full invariants.json document.
export function derivePhase2PromptOpts({ scenario, strategyTestRunDir, invariants, capture } = {}) {
  if (!strategyTestRunDir) throw new Error('derivePhase2PromptOpts: strategyTestRunDir is required')
  // Total on every input shape: array → as-is; { invariants: array } → unwrap; anything else
  // (null/undefined/missing key/non-array payload) → []. The I/O caller (runExecution) is
  // responsible for rejecting a present-but-malformed invariants.json loudly, WITH the path.
  const invList = Array.isArray(invariants)
    ? invariants
    : (Array.isArray(invariants?.invariants) ? invariants.invariants : [])
  return {
    strategyTestRunDir,
    c3Enabled: capture?.c3Enabled === true,
    boundInvariants: bindInvariants(scenario ?? {}, invList),
  }
}

// `planEndOfRunScratchGc` is RETIRED with the persistence probe it existed to clean up after
// (eleventh pass). It emitted commands only when `preflight.persistenceProbeEnabled` was true,
// which nothing ever set, so it wrote scratch_gc.json in exactly zero of the runs on this host
// — and with the probe gone nothing creates a scratch object for it to collect.

// Pure: the commitUnit `parallel` flag is true iff more than one lane is active.
export function resolveCommitParallel(lanes) {
  return Number.isFinite(lanes) && lanes > 1
}
