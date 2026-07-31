// Pure identity and rendering helpers for persisted collapse decisions.
// Resolver-owned dimension/class labels remain display keys; the semantic id
// is the sorted equivalence set, so renaming a class or changing which value
// is displayed as representative does not ask the operator again.
import { createHash } from 'node:crypto'

const normalizeValue = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

const proposalValues = (proposal) => [
  proposal?.representative,
  ...(proposal?.members ?? []).map((member) => member?.value),
].map(normalizeValue).filter(Boolean)

/** Stable fingerprint of the values participating in an equivalence claim. */
export function collapseSemanticId(proposal) {
  const values = [...new Set(proposalValues(proposal))].sort()
  const digest = createHash('sha256').update(JSON.stringify(values)).digest('hex')
  return `collapse:v1:${digest}`
}

// Existing v1 shards only retain resolver-authored keys. These proposal
// signatures bridge known legacy spellings without modifying those shards.
export const LEGACY_COLLAPSE_ALIASES = Object.freeze({
  'subscription-type-selector-options:delivery-type-privilege-gated-item': Object.freeze({
    representative: 'FTP', members: Object.freeze([{ value: 'File' }]),
  }),
  'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option': Object.freeze({
    representative: 'FTP', members: Object.freeze([{ value: 'File' }]),
  }),
})

const aliasSemanticId = (alias) => typeof alias === 'string' ? alias : collapseSemanticId(alias)

const newestDecision = (entries) => entries
  .sort((a, b) => String(b[1]?.decided_at ?? '').localeCompare(String(a[1]?.decided_at ?? '')))[0]?.[1] ?? null

function exactDecisionForSemanticSet({ key, decision, aliases, semanticId }) {
  if (decision?.semantic_id) return decision.semantic_id === semanticId ? decision : null
  if (decision?.verdict === 'reject') return decision
  const knownProposal = aliases?.[key]
  return knownProposal && aliasSemanticId(knownProposal) === semanticId ? decision : null
}

/** Resolve exact, semantic-id-bearing, then legacy-aliased decisions. */
export function resolveCollapseDecision({ proposal, decisions = {}, aliases = LEGACY_COLLAPSE_ALIASES }) {
  const semanticId = collapseSemanticId(proposal)
  if (Object.hasOwn(decisions ?? {}, proposal?.key)) {
    const exact = decisions[proposal.key]
    const compatible = exactDecisionForSemanticSet({ key: proposal.key, decision: exact, aliases, semanticId })
    if (compatible) return compatible
  }
  const matches = Object.entries(decisions ?? {}).filter(([key, decision]) =>
    decision?.semantic_id
      ? decision.semantic_id === semanticId
      : Object.hasOwn(aliases ?? {}, key) && aliasSemanticId(aliases[key]) === semanticId)
  return newestDecision(matches)
}

const rationaleFor = (decision) => String(decision?.rationale ?? '').trim() || 'no rationale supplied'

/** Prompt-safe, deterministic rendering of the exact decisions on file. */
export function renderRecordedCollapseDecisions(decisions = {}) {
  return Object.entries(decisions)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, decision]) => `- ${key} = ${decision.verdict}; rationale: ${rationaleFor(decision)}`)
    .join('\n')
}
