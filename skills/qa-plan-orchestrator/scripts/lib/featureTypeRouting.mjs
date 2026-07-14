// Pure: feature-type routing by evidence reliability, not rule-fired (ADR 0014,
// CONTEXT.md "Feature-type routing"). The agent never decides; the operator does,
// directly (T0) or by prior record (T1). Only axes/grammar live here — the parity
// labels themselves accrete in references/parity-map.json.
const PARITY_OF_RE = /parity of\s+(.+)/i
const ENHANCEMENT_RE = /enhancement/i
const NEW_FEATURE_RE = /new feature/i

export function parseInvocationDeclaration(text) {
  const s = String(text || '')
  const m = s.match(PARITY_OF_RE)
  if (m) return { feature_type: 'parity-port', legacy_reference: m[1].trim() }
  if (ENHANCEMENT_RE.test(s)) return { feature_type: 'enhancement', legacy_reference: null }
  if (NEW_FEATURE_RE.test(s)) return { feature_type: 'net-new', legacy_reference: null }
  return null
}

// The verbatim substring of the invocation text that drove the T0 match —
// quoted into evidence (ADR 0014) so the persisted record shows what matched.
function matchedInvocationText(text) {
  const s = String(text || '')
  const parityMatch = s.match(PARITY_OF_RE)
  if (parityMatch) return parityMatch[0].trim()
  const enhancementMatch = s.match(ENHANCEMENT_RE)
  if (enhancementMatch) return enhancementMatch[0]
  const newFeatureMatch = s.match(NEW_FEATURE_RE)
  if (newFeatureMatch) return newFeatureMatch[0]
  return s.trim()
}

const parityMapEvidence = ({ feature_key, feature_type }) =>
  feature_key
    ? `parity-map["${feature_key}"] -> feature_type: "${feature_type}"`
    : `parity-map entry -> feature_type: "${feature_type}"`

const jiraLinkEvidence = (link) => `jira-link type="${link.type}" key="${link.key || ''}"`

const keywordEvidence = (signal) => {
  if (!signal) return 'no signal'
  const tokens = Array.isArray(signal.tokens) && signal.tokens.length ? signal.tokens.join(', ') : signal.feature_type
  return `keyword signal: "${tokens}"`
}

const decided = (feature_type, legacy_reference, source, tier, evidence) => ({
  feature_type, legacy_reference, source, tier,
  decided: true, needs_prompt: false, type_unconfirmed: false, evidence,
})

export function classifyFeatureType({ invocationDeclaration, parityMapEntry, typedJiraLinks, keywordSignal, interactive = true } = {}) {
  const t0 = parseInvocationDeclaration(invocationDeclaration)
  if (t0) {
    return decided(t0.feature_type, t0.legacy_reference, 'operator-invocation', 'T0', matchedInvocationText(invocationDeclaration))
  }

  if (parityMapEntry && parityMapEntry.feature_type) {
    return decided(parityMapEntry.feature_type, parityMapEntry.legacy_reference || null, 'parity-map', 'T1', parityMapEvidence(parityMapEntry))
  }

  const parityLink = (typedJiraLinks || []).find((l) => /^(replaces|clones)$/i.test(l.type) || /parity/i.test(l.type))
  if (parityLink) {
    return decided('parity-port', parityLink.key || null, `jira-link:${parityLink.type}`, 'T2', jiraLinkEvidence(parityLink))
  }

  // T3 — keyword: NEVER auto-decides. Seeds the pre-filled default only.
  const defaultType = (keywordSignal && keywordSignal.feature_type) || null
  return {
    feature_type: defaultType, legacy_reference: null,
    source: 'keyword-heuristic', tier: 'T3', decided: false,
    needs_prompt: Boolean(interactive), type_unconfirmed: !interactive,
    evidence: keywordEvidence(keywordSignal),
  }
}

// Pure: accrete one feature's resolution into the parity-map document
// (immutable — never mutates `map`). Merges the incoming entry OVER the existing
// one (ADR 0019), so a finalize re-persist of just {feature_type, legacy_reference}
// never drops hand-authored additive fields (capability_matrix, sources). T0 still
// overrides feature_type/legacy_reference because they are always present in the
// incoming entry. Other features' entries are always preserved via the spread.
export function upsertParityMap(map, featureKey, entry) {
  const features = { ...((map && map.features) || {}) }
  const existing = features[featureKey] || {}
  return { ...(map || {}), features: { ...features, [featureKey]: { ...existing, ...entry } } }
}
