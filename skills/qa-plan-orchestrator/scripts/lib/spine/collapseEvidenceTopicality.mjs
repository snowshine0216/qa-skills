import { splitArtifactReference } from '../postValidate/fixtureFeasibilityGate.mjs'

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'same', 'this', 'that', 'from', 'into', 'does', 'not', 'are', 'is'])

const terms = (value) => new Set(String(value ?? '').toLowerCase().match(/[a-z0-9]+/g)?.filter((word) => word.length > 2 && !STOP_WORDS.has(word)) ?? [])

function citedSpan(artifacts, citation) {
  const { base, fragment } = splitArtifactReference(citation)
  const text = artifacts?.get(base) ?? artifacts?.[base] ?? ''
  if (!fragment || !text) return text
  const index = text.toLowerCase().indexOf(fragment.toLowerCase())
  return index < 0 ? text : text.slice(Math.max(0, index - 240), index + fragment.length + 240)
}

function isOffTopic({ dimension, value, reason, span }) {
  const claimTerms = terms(`${dimension} ${value} ${reason}`)
  if (claimTerms.size === 0) return false
  const citedTerms = terms(span)
  const overlap = [...claimTerms].filter((term) => citedTerms.has(term)).length / claimTerms.size
  return overlap < 0.5
}

export function collectCollapseEvidenceTopicalityAdvisories({ spine, artifacts }) {
  return (spine?.dimensions || []).flatMap((dimension) =>
    (dimension?.values || []).flatMap((entry) => entry?.role === 'collapsed'
      ? (entry.evidence_ids || []).flatMap((citation) => isOffTopic({
        dimension: dimension.id, value: entry.value, reason: entry.reason, span: citedSpan(artifacts, citation),
      }) ? [{
        code: 'COLLAPSE_EVIDENCE_OFF_TOPIC',
        dimension: dimension.id,
        value: entry.value,
        citation,
        message: `Collapsed value "${entry.value}" in dimension "${dimension.id}" cites "${citation}", whose evidence is off-topic for the collapse claim.`,
      }] : [])
      : []),
  )
}
