// WS0-4a: shared helper for the CLI compatibility-oracle suites
// (cliMatrix.runPhase/refine/runPhase2_5/runPhase4_5.test.mjs).
//
// Extracts the ORDERED sequence of structured markers a process printed, so a
// test can assert the sequence itself — not just membership — for the four
// phase entrypoints' observable I/O contract (runPhase.mjs, refine.mjs,
// runPhase2_5.mjs via runPhase.mjs, runPhase4_5.mjs via runPhase.mjs).
//
// IMPORTANT caveat (measured, not assumed): `spawnSync` captures stdout and
// stderr as two SEPARATE buffers with no shared timestamps, so there is no way
// to recover the true OS-level interleaving between the two streams from the
// captured output alone. This helper therefore does NOT claim cross-stream
// chronological order — it extracts markers in-order WITHIN each stream, then
// concatenates stdout's sequence followed by stderr's sequence, tagging each
// entry with the stream it came from. That is exactly what "assert the
// stream, not just the text" (the brief's phrasing for refine.mjs's split
// exit-4-vs-3/5 behavior) requires: two markers that must land on different
// streams are distinguishable here even though their relative real-time order
// across streams is not claimed.

// Pure: known structured-marker tokens/prefixes across all four entrypoints.
// Each regex matches ONLY the token itself (never the rest of the line) so
// `markerSequence` below can compare order independent of dynamic suffixes
// (paths, slugs, error text). Order in this list does not imply precedence —
// matching is "does this line start with token X", checked top to bottom, and
// the more specific PHASE_<n>_COMPLETE family is checked before the generic
// REFINE_*/PHASE_2_5_*/PHASE_4_5_* families so e.g. `PHASE_2_5_COMPLETE`
// resolves to the _COMPLETE token rather than the generic PHASE_2_5_ family.
const MARKER_TOKEN_PATTERNS = [
  /^PHASE_ALREADY_COMPLETE\b/,
  /^SPAWN_MANIFEST\b/,
  /^REMEDIATION_REQUIRED\b/,
  /^HALT_REASON\b/,
  /^PHASE:/,
  /^EXPECTED_INPUT\b/,
  /^EXPECTED_OUTPUT\b/,
  /^NEXT_ACTION\b/,
  /^VALIDATOR_FAILURES\b/,
  /^CAPABILITY_DRAFT_PENDING_REVIEW\b/,
  /^COVERAGE_WARNING\b/,
  /^PHASE_[0-9A-Z_]+_COMPLETE\b/,
  /^REFINE_[A-Z_]+\b/,
  /^PHASE_2_5_[A-Z_]+\b/,
  /^PHASE_4_5_[A-Z_]+\b/,
  // Every other HALT_<...> marker (HALT_ROUTING_UNCONFIRMED,
  // HALT_REFINE_PARSE, HALT_UX_PREFLIGHT, HALT_CAPABILITY_DISCOVERY_PROPOSED,
  // HALT_PHASE4A_NO_SHARDS, ...) — checked after HALT_REASON above (that one
  // is its own distinct field name inside the structured-halt block, not this
  // family of standalone halt markers).
  /^HALT_[A-Z0-9_]+\b/,
]

// Pure: the marker TOKEN a line starts with (e.g. "HALT_REASON", "PHASE:",
// "PHASE_2_5_COMPLETE"), or null if the line carries none.
function matchToken(line) {
  for (const pattern of MARKER_TOKEN_PATTERNS) {
    const m = String(line).match(pattern)
    if (m) return m[0]
  }
  return null
}

// Pure: ordered {stream, marker, line}[] for ONE stream's text. `marker` is
// the matched token; `line` is the full raw line (so content assertions on
// the dynamic suffix — e.g. `REMEDIATION_REQUIRED: jira` — stay possible).
function extractStream(text, stream) {
  const lines = String(text || '').split('\n')
  const out = []
  for (const line of lines) {
    const token = matchToken(line)
    if (token !== null) out.push({ stream, marker: token, line })
  }
  return out
}

// The ordered list of structured markers across both streams — stdout's own
// order first, then stderr's own order (see the file-level caveat above for
// why cross-stream chronological order is not claimed). Each entry is
// `{ stream, marker, line }`.
export function markerTrace(stdout, stderr) {
  return [...extractStream(stdout, 'stdout'), ...extractStream(stderr, 'stderr')]
}

// Convenience: just the marker tokens in order (drops stream + full line), for
// tests that only care about which markers fired and in what per-stream
// order, independent of dynamic content.
export function markerSequence(stdout, stderr) {
  return markerTrace(stdout, stderr).map((entry) => entry.marker)
}
