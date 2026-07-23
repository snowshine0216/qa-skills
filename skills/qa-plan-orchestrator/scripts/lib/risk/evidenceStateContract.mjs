// Evidence-state contract (Task 2 — plan-constraints.md "Evidence states, precedence,
// and surface scope"): a source family's change-impact evidence is exactly one of
// available | legitimately_empty | pre_implementation | unavailable. Auth/network/tool
// failure is ALWAYS unavailable — it must never collapse into an empty result, because
// "we found nothing" and "we could not look" carry opposite planning consequences.
//
// Pure classification only. I/O (fetching PRs/commits, writing evidence_state_<KEY>.json)
// lives at the callers — phase0/runPhase0.mjs for the Phase 0 tool/auth slice, and the
// GitHub evidence subagent (driven by promptDrafting/phase1ArtifactRequirements.mjs) for
// the real exact-key search classification.
export const EVIDENCE_STATES = Object.freeze({
  AVAILABLE: 'available',
  LEGITIMATELY_EMPTY: 'legitimately_empty',
  PRE_IMPLEMENTATION: 'pre_implementation',
  UNAVAILABLE: 'unavailable',
})

const NONTERMINAL_STATES = new Set([EVIDENCE_STATES.UNAVAILABLE, EVIDENCE_STATES.PRE_IMPLEMENTATION])

// classifyEvidenceState: given what an exact-key search actually found (or why it could
// not run), returns the one evidence state plus a human-readable failure reason.
// Precedence (checked in order): fetch/tool failure > search never executed >
// changes found > authored-before-implementation > successful empty search.
export function classifyEvidenceState({
  linkedChanges = [],
  fetchError = null,
  searchExecuted = true,
  preImplementation = false,
} = {}) {
  const changes = Array.isArray(linkedChanges) ? linkedChanges : []

  if (fetchError) {
    return { status: EVIDENCE_STATES.UNAVAILABLE, reason: `fetch_error: ${fetchError}` }
  }
  if (!searchExecuted) {
    return { status: EVIDENCE_STATES.UNAVAILABLE, reason: 'search_not_executed' }
  }
  if (changes.length > 0) {
    return { status: EVIDENCE_STATES.AVAILABLE, reason: null }
  }
  if (preImplementation) {
    return { status: EVIDENCE_STATES.PRE_IMPLEMENTATION, reason: 'issue_not_yet_implemented' }
  }
  return { status: EVIDENCE_STATES.LEGITIMATELY_EMPTY, reason: null }
}

// A --refine round always retries these two — neither one is a trustworthy answer yet.
export function isNonterminalEvidenceStatus(status) {
  return NONTERMINAL_STATES.has(status)
}

// isEvidenceArtifactStale: compares the artifact's own generation marker against the
// source's most recent update marker (Jira issue updated_at / GitHub PR-or-commit
// updated_at). No update marker means nothing to compare against, so nothing is stale.
// An update marker with no artifact marker at all is treated as stale (never generated).
export function isEvidenceArtifactStale({ artifactGeneratedAt = null, updateMarker = null } = {}) {
  if (!updateMarker) return false
  if (!artifactGeneratedAt) return true
  const artifactTime = Date.parse(artifactGeneratedAt)
  const markerTime = Date.parse(updateMarker)
  if (Number.isNaN(artifactTime) || Number.isNaN(markerTime)) return false
  return artifactTime < markerTime
}

// shouldRetryEvidenceOnRefine: the --refine retry policy — always retry the two
// nonterminal states; otherwise retry only when the artifact fingerprint predates the
// Jira/GitHub update marker. A terminal, fresh artifact is left alone (preserves the
// existing evidence-hash no-op behavior downstream).
export function shouldRetryEvidenceOnRefine({ status, artifactGeneratedAt = null, updateMarker = null } = {}) {
  if (isNonterminalEvidenceStatus(status)) return true
  return isEvidenceArtifactStale({ artifactGeneratedAt, updateMarker })
}

// isFinalizationBlockedByGithubEvidence: P0/P1 finalization blocks when Jira names
// implementation changes (PRs/commits it expects GitHub evidence to corroborate) and
// GitHub evidence collection failed outright — never when it legitimately found nothing.
export function isFinalizationBlockedByGithubEvidence({ jiraNamesImplementationChanges = false, githubStatus = null } = {}) {
  return Boolean(jiraNamesImplementationChanges) && githubStatus === EVIDENCE_STATES.UNAVAILABLE
}

// --- Phase 0 evidence_state_<KEY>.json builder ------------------------------------
// Phase 0 runs before any source-family subagent has searched anything, so the only
// signal available is runtime-setup tool/auth reachability (buildRuntimeSetup's
// setup_entries). That is a conservative two-state slice of the full contract: a
// blocked tool/auth check is 'unavailable' (never silently 'legitimately_empty'); a
// passing tool/auth check is optimistically 'available', pending the source-family
// subagent's real search in Phase 1 (and re-classification via classifyEvidenceState
// on --refine).
export function classifySetupEntryEvidenceState(setupEntry) {
  const status = String(setupEntry?.status || '').toLowerCase()
  if (status === 'blocked') {
    return { status: EVIDENCE_STATES.UNAVAILABLE, reason: setupEntry.blockers || 'blocked' }
  }
  return { status: EVIDENCE_STATES.AVAILABLE, reason: null }
}

export function buildEvidenceStateDocument({ featureId, generatedAt = null, setupEntries = [] } = {}) {
  const sources = {}
  for (const entry of setupEntries) {
    const sourceFamily = String(entry?.source_family || '').trim().toLowerCase()
    if (!sourceFamily) continue
    const classified = classifySetupEntryEvidenceState(entry)
    sources[sourceFamily] = {
      status: classified.status,
      cutoff: generatedAt,
      update_marker: null,
      artifact_digest: null,
      failure_reason: classified.reason,
    }
  }
  return { feature_id: featureId, generated_at: generatedAt, sources }
}
