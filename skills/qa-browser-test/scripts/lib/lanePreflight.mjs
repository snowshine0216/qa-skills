// skills/qa-browser-test/scripts/lib/lanePreflight.mjs
// Pure Stage-5.5 lane-preflight command builders + fallback decision. The orchestrator
// (live-golden run) executes the commands; this module only builds them and decides the
// outcome from observed confirmations. No I/O. (§6.1 / §8.)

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
