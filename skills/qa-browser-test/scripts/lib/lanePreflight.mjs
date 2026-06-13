// skills/qa-browser-test/scripts/lib/lanePreflight.mjs
// Pure Stage-5.5 lane-preflight command builders + fallback decision. The orchestrator
// (live-golden run) executes the commands; this module only builds them and decides the
// outcome from observed confirmations. No I/O. (§6.1 / §8.)

import { scratchPrefix } from './sessionName.mjs'

// Pure: open each lane session on the one canonical /edit url.
export function buildEditorOpenCommands(laneSessions, editUrl) {
  return laneSessions.map((s) => ['playwright-cli', `-s=${s}`, 'open', editUrl])
}

// Pure: 2 concurrent scratch Save-As probes on the first two lanes (the §6.1 (b) check).
// The actual Save-As keystrokes are driven by the executor; here we only target the first
// two lane sessions for the orchestrator to run concurrently.
export function buildSaveAsProbeCommands(laneSessions) {
  return laneSessions.slice(0, 2).map((s) => ['playwright-cli', `-s=${s}`, 'eval', '/* scratch Save-As probe */'])
}

// Pure: end-of-run GC command-builder for scratch objects (Phase-2 §8).
// Returns the playwright-cli call(s) a live orchestrator runs at end-of-run to list
// dashboards and delete any matching the qa-<run>-scratch- prefix (orphans from
// delete-failed / zombie mid-Save-As). Prefix-scoped so it can NEVER touch lane
// sessions or the canonical object.
//
// Plan-D wiring (now landed): runExecution's end-of-run branch calls this builder via
// phase2Wiring.planEndOfRunScratchGc and persists the commands to scratch_gc.json for the
// live orchestrator to execute (only when the persistence probe ran). EXECUTING the commands
// still needs a live browser, so it stays a hand-off artifact, not an inline call. The GC is
// idempotent + prefix-scoped: no-op when no scratch objects matching the prefix exist.
export function buildScratchGcCommands(runDir) {
  const prefix = scratchPrefix(runDir)
  return [
    ['playwright-cli', 'eval', `/* GC: list dashboards; delete all whose name starts with "${prefix}" */`],
  ]
}

// Pure: decide the lane count + persistence-probe flag from observed confirmations.
//   - editorsConfirmed < requestedLanes -> fall back to max(1, editorsConfirmed), reported
//   - saveAsConfirmed < 2               -> persistence probe disabled, reported
// Never silent: a degraded outcome always carries a reason.
export function decidePreflightOutcome({ requestedLanes, editorsConfirmed, saveAsConfirmed }) {
  const lanes = Math.max(1, Math.min(requestedLanes, editorsConfirmed))
  const editorDegraded = editorsConfirmed < requestedLanes
  const persistenceProbeEnabled = saveAsConfirmed >= 2
  const reasons = [
    editorDegraded ? `only ${editorsConfirmed}/${requestedLanes} concurrent editors confirmed — falling back to ${lanes} lane(s)` : null,
    !persistenceProbeEnabled ? `only ${saveAsConfirmed}/2 concurrent Save-As confirmed — Phase-2 persistence probe disabled` : null,
  ].filter(Boolean)
  return {
    lanes,
    persistenceProbeEnabled,
    degraded: reasons.length > 0,
    reason: reasons.length > 0 ? reasons.join('; ') : null,
  }
}
