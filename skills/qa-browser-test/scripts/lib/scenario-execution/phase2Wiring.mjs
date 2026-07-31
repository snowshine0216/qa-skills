// skills/qa-browser-test/scripts/lib/scenario-execution/phase2Wiring.mjs
// Plan-D live-dispatch wiring helpers (pure; no I/O). They compose the Phase-2 signal
// sources (capture capability, invariants.json) into the opts the live runExecution I/O
// layer applies at the scenario dispatch.
//
// Every feature is default-OFF when its producing signal is absent, so a run with no live
// capture/invariants yields opts byte-identical to the pre-Plan-D
// `buildScenarioPrompt(..., { strategyTestRunDir })` call — the additive-safety contract.
//
// `preflight` / `persistenceProbeEnabled` are GONE (eleventh pass). `capture` now HAS a writer
// — `ensureRunCapture` (../defect-detection/captureProbe.mjs) probes the CLI once per run and
// persists `run.capture`, so `c3Enabled` is true wherever playwright-cli offers both DevTools
// capture verbs. `invariants` is read from the run dir's invariants.json by `loadInvariantsDoc`.
//
// C2 IS NOT GATED ON THE CAPTURE CAPABILITY, and that separation is the point. Both probe
// sections used to hang off `c3Enabled`, so feeding the capture channel would have switched on
// browser-driving probes across every scenario as a side effect of a `--version` result. The
// two flags answer different questions: c3Enabled asks what the TOOL can observe (read-only,
// report-only), c2Enabled asks whether the executor should DRIVE adversarial follow-up
// interactions that mutate product state inside the scenario's budget. C2 needs no capture
// capability whatsoever, and on a CLI missing a DevTools verb it would have been suppressed for
// a channel it never uses.

import { bindInvariants } from './invariantOracle.mjs'

// Pure: derive the Phase-2 buildScenarioPrompt opts.
//   - c3Enabled       ← capture.c3Enabled (decideCaptureCapability output, via run.capture)
//   - c2Enabled       ← probes.c2Enabled  (run.probes — an explicit per-run decision)
//   - boundInvariants ← bindInvariants(scenario, invariants.json)
// `invariants` accepts either the raw array or the full invariants.json document.
export function derivePhase2PromptOpts({ scenario, strategyTestRunDir, invariants, capture, probes } = {}) {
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
    c2Enabled: probes?.c2Enabled === true,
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
