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
// two decisions answer different questions: c3Enabled asks what the TOOL can observe
// (read-only, report-only), while the three C2 predicates ask whether each browser-driving
// follow-up applies to this scenario. The recorded run.probes.c2Enabled decision remains the
// default-off master switch until the mutating probes clear their authenticated live bar.

import { bindInvariants } from './invariantOracle.mjs'
import { hydrateC2CheckSemantics, selectC2Probes } from './c2ProbeSelection.mjs'

// Pure: derive the Phase-2 buildScenarioPrompt opts.
//   - c3Enabled       ← capture.c3Enabled (decideCaptureCapability output, via run.capture)
//   - c2Probes        ← independent scenario predicates, behind run.probes.c2Enabled
//   - boundInvariants ← bindInvariants(scenario, invariants.json)
// `invariants` accepts either the raw array or the full invariants.json document.
export function derivePhase2PromptOpts({
  scenario, strategyTestRunDir, invariants, capture, probes, coverageManifest,
} = {}) {
  if (!strategyTestRunDir) throw new Error('derivePhase2PromptOpts: strategyTestRunDir is required')
  // Total on every input shape: array → as-is; { invariants: array } → unwrap; anything else
  // (null/undefined/missing key/non-array payload) → []. The I/O caller (runExecution) is
  // responsible for rejecting a present-but-malformed invariants.json loudly, WITH the path.
  const invList = Array.isArray(invariants)
    ? invariants
    : (Array.isArray(invariants?.invariants) ? invariants.invariants : [])
  const c2Scenario = hydrateC2CheckSemantics(scenario ?? {}, coverageManifest)
  return {
    strategyTestRunDir,
    c3Enabled: capture?.c3Enabled === true,
    c2Probes: selectC2Probes(c2Scenario, probes?.c2Enabled === true),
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
