// Task 5 (plan-constraints "Fixture observability and knowledge provenance"),
// extracted verbatim from fixtureFeasibilityContract.mjs (module size ratchet):
// the knowledge-fact freshness/scope rules and the attempts-derived
// feasibility ladder. Evidence stays FIELD-SPECIFIC: a capability-bearing
// inventory match verifies reuse + observed capabilities only; a reviewed
// knowledge fact (fresh, in release train, exact scope) verifies authorability;
// `unsupported` needs authoritative evidence or two reproducible clean-session
// failures with the same diagnosed limitation. Pure — no I/O.

// Field-specific: a capability-bearing inventory match verifies reuse and the
// observed capabilities ONLY. Authorability is untouched; a name-only match
// upgrades nothing (existence of the same object name proves neither).
export function applyInventoryEvidence(fixture, match) {
  if (!match || !Array.isArray(match.capabilities) || match.capabilities.length === 0) return { ...fixture }
  return {
    ...fixture,
    reuse: { status: 'verified', evidence_refs: [`inventory/${match.object_id ?? match.name}`] },
    observed_capabilities: [...match.capabilities],
  }
}

const releaseTrainOf = (value) => {
  const explicit = String(value ?? '').trim()
  const parts = explicit.split('.')
  return parts.length >= 3 ? parts.slice(0, 3).join('.') : explicit
}

// Pure: knowledge-fact freshness. Facts downgrade to unverified outside their
// release train or after 90 days — pending confirmation, never silently trusted.
export function evaluateKnowledgeFact(fact, context = {}) {
  if (fact?.status !== 'verified') return { status: 'unverified', reason: `fact status is "${fact?.status ?? 'missing'}"` }
  const observedAt = Date.parse(fact.observed_at ?? '')
  if (Number.isNaN(observedAt)) return { status: 'unverified', reason: 'fact has no parseable observed_at' }
  const now = context.now ? Date.parse(context.now) : Date.now()
  const ageDays = (now - observedAt) / 86_400_000
  if (ageDays > 90) return { status: 'unverified', reason: `fact is ${Math.floor(ageDays)} days old (> 90) — downgraded pending confirmation` }
  const factTrain = fact.release_train ?? releaseTrainOf(fact.build)
  const currentTrain = context.release_train ?? releaseTrainOf(context.build)
  if (factTrain && currentTrain && factTrain !== currentTrain) {
    return { status: 'unverified', reason: `fact was observed on release train ${factTrain}, current is ${currentTrain} — downgraded pending confirmation` }
  }
  return { status: 'verified', reason: 'reviewed fact within its release train and 90-day window' }
}

// A successful run verifies ONLY its exact surface/route/environment alias/build.
export function factAppliesTo(fact, scope = {}) {
  return ['surface', 'route', 'environment_alias', 'build']
    .every((key) => String(fact?.[key] ?? '') === String(scope?.[key] ?? ''))
}

export function applyKnowledgeFact(fixture, fact, context = {}) {
  if (evaluateKnowledgeFact(fact, context).status !== 'verified' || !factAppliesTo(fact, fixture?.scope ?? {})) return { ...fixture }
  return { ...fixture, authorability: { status: 'verified', evidence_refs: [...(fact.evidence_refs ?? [])], source_run: fact.source_run ?? null } }
}

// Pure ladder: success -> verified (exact scope); authoritative evidence -> unsupported;
// two reproducible clean-session failures w/ one diagnosis -> unsupported; else unverified.
export function deriveFeasibilityFromAttempts(attempts = [], { authoritativeEvidence = [] } = {}) {
  if (attempts.some((a) => a?.outcome === 'success')) {
    return { status: 'verified', reason: 'successful run — verifies only its exact surface/route/environment alias/build' }
  }
  if (authoritativeEvidence.length > 0) return { status: 'unsupported', reason: 'authoritative evidence confirms the product limitation' }
  const clean = attempts.filter((a) => a?.outcome === 'failure' && a.clean_session === true && a.reproducible === true)
  const diagnoses = new Set(clean.map((a) => String(a.diagnosis ?? '').trim().toLowerCase()).filter((d) => d.length > 0))
  if (clean.length >= 2 && diagnoses.size === 1) {
    return { status: 'unsupported', reason: 'two reproducible clean-session failures with the same diagnosed limitation' }
  }
  return { status: 'unverified', reason: 'one failure remains unverified — unsupported requires authoritative evidence or two reproducible clean-session failures with the same diagnosis' }
}
