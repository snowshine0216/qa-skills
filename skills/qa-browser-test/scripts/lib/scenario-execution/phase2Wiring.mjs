// skills/qa-browser-test/scripts/lib/scenario-execution/phase2Wiring.mjs
// Plan-D live-dispatch wiring helpers (pure; no I/O). They compose the Phase-2 signal
// sources (lane preflight, capture capability, invariants.json) into the opts/commands
// the live runExecution I/O layer applies at the scenario dispatch + end-of-run.
//
// Every feature is default-OFF when its producing signal is absent, so a run with no live
// preflight/capture/invariants yields opts byte-identical to the pre-Plan-D
// `buildScenarioPrompt(..., { strategyTestRunDir })` call — the additive-safety contract.

import { bindInvariants } from './invariantOracle.mjs'
import { buildScratchGcCommands } from '../browser-session/lanePreflight.mjs'

// Pure: derive the Phase-2 buildScenarioPrompt opts.
//   - c3Enabled               ← capture.c3Enabled (decideCaptureCapability output)
//   - persistenceProbeEnabled ← preflight.persistenceProbeEnabled (decidePreflightOutcome output)
//   - boundInvariants         ← bindInvariants(scenario, invariants.json)
// `invariants` accepts either the raw array or the full invariants.json document.
export function derivePhase2PromptOpts({ scenario, strategyTestRunDir, invariants, preflight, capture } = {}) {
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
    persistenceProbeEnabled: preflight?.persistenceProbeEnabled === true,
    boundInvariants: bindInvariants(scenario ?? {}, invList),
  }
}

// Pure: decide the end-of-run scratch GC. Scratch objects only exist if the persistence
// probe ran, so GC is emitted only then. Returns { emit, commands } — the commands are the
// idempotent, prefix-scoped GC the live orchestrator executes (no-op if no scratch survives).
export function planEndOfRunScratchGc({ runDir, preflight } = {}) {
  if (!runDir) throw new Error('planEndOfRunScratchGc: runDir is required')
  if (preflight?.persistenceProbeEnabled !== true) return { emit: false, commands: [] }
  return { emit: true, commands: buildScratchGcCommands(runDir) }
}

// Pure: the commitUnit `parallel` flag is true iff more than one lane is active.
export function resolveCommitParallel(lanes) {
  return Number.isFinite(lanes) && lanes > 1
}
