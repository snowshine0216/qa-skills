import { createHash } from 'node:crypto'
import {
  CLOSING_SOURCE_KINDS,
  NON_CLOSING_SOURCE_KINDS,
} from './schema.mjs'
import { canonicalJson, evidenceBindingKey } from './identity.mjs'
import { validateClosingValue } from './grammars.mjs'
import { impactFor } from './choices.mjs'

function defaultRole(sourceKind) {
  return NON_CLOSING_SOURCE_KINDS.includes(sourceKind) ? 'contradiction_context' : 'closing_candidate'
}

function roleFor(sourceKind, role) {
  const resolved = role || defaultRole(sourceKind)
  if (NON_CLOSING_SOURCE_KINDS.includes(sourceKind) && resolved === 'closing_candidate') {
    return 'contradiction_context'
  }
  return resolved
}

function hashLocatorQuote(locator, quote) {
  return createHash('sha256').update(`${locator ?? ''}${quote ?? ''}`, 'utf8').digest('hex')
}

export function normalizeEvidenceRef(ref = {}) {
  return {
    source_kind: ref.source_kind,
    locator: ref.locator,
    quote: ref.quote,
    sha256: ref.sha256 || hashLocatorQuote(ref.locator, ref.quote),
    role: roleFor(ref.source_kind, ref.role),
  }
}

function inferRef(refs) {
  const intended = refs.filter((ref) => CLOSING_SOURCE_KINDS.includes(ref.source_kind))
  return (intended[0] ?? refs[0] ?? null)
}

function uniqueCandidates(candidates) {
  const seen = new Set()
  const out = []
  for (const candidate of candidates) {
    const key = canonicalJson(candidate.closing_value)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(candidate)
  }
  return out
}

function collectCandidates(group, refs) {
  return (group.proposed_closing_values || []).map((entry) => {
    const ref = Number.isInteger(entry.evidence_index) ? refs[entry.evidence_index] : inferRef(refs)
    const grammar = validateClosingValue(group.implicated_property, entry.closing_value)
    return {
      closing_value: grammar.ok ? grammar.closing_value : entry.closing_value,
      valid: grammar.ok,
      source_kind: ref?.source_kind ?? null,
      role: ref?.role ?? null,
      evidence_key: ref ? evidenceBindingKey(ref) : null,
    }
  })
}

function indexesFor(candidate, refs) {
  if (!candidate?.evidence_key) return []
  const index = refs.findIndex((ref) => evidenceBindingKey(ref) === candidate.evidence_key)
  return index >= 0 ? [index] : []
}

function pairOf(left, right, refs) {
  return {
    left: { closing_value: left.closing_value, evidence_indexes: indexesFor(left, refs) },
    right: { closing_value: right.closing_value, evidence_indexes: indexesFor(right, refs) },
  }
}

function deriveKind(closing, observed) {
  if (closing.length >= 2) return 'contradictory_evidence'
  if (closing.length === 1) {
    const key = canonicalJson(closing[0].closing_value)
    const clash = observed.filter((row) => canonicalJson(row.closing_value) !== key)
    return clash.length > 0 ? 'contradictory_evidence' : 'closed'
  }
  return 'requirement_gap'
}

function contradictionPairs(kind, closing, observed, refs) {
  if (kind !== 'contradictory_evidence') return []
  if (closing.length >= 2) {
    const pairs = []
    for (let i = 0; i < closing.length; i += 1) {
      for (let j = i + 1; j < closing.length; j += 1) {
        pairs.push(pairOf(closing[i], closing[j], refs))
      }
    }
    return pairs
  }
  const key = canonicalJson(closing[0].closing_value)
  return observed
    .filter((row) => canonicalJson(row.closing_value) !== key)
    .map((row) => pairOf(closing[0], row, refs))
}

function countsAsClosing(candidate, { implicatedProperty, blocked }) {
  if (!candidate.valid) return false
  if (!CLOSING_SOURCE_KINDS.includes(candidate.source_kind)) return false
  if (candidate.role && candidate.role !== 'closing_candidate') return false
  if (blocked && impactFor(implicatedProperty, candidate.closing_value) === 'executable') return false
  return true
}

export function whyBlockingFor(kind, closingCount, pairCount) {
  if (kind === 'contradictory_evidence') {
    return `Incompatible values for the implicated property (${pairCount} contradiction pair(s)).`
  }
  return `No unique closing value for the implicated property (count: ${closingCount}).`
}

export function classifyGroup(group = {}) {
  const refs = (group.evidence_refs || []).map(normalizeEvidenceRef)
  const candidates = collectCandidates(group, refs)
  const blocked = group.spine_row_status === 'unconfirmed' || group.provisional_executable === true
  const closing = uniqueCandidates(candidates.filter((row) => (
    countsAsClosing(row, { implicatedProperty: group.implicated_property, blocked })
  )))
  const observed = uniqueCandidates(candidates.filter((row) => (
    row.valid && NON_CLOSING_SOURCE_KINDS.includes(row.source_kind)
  )))
  const kind = deriveKind(closing, observed)
  return {
    kind,
    closingValues: closing,
    observationValues: observed,
    contradictionPairs: contradictionPairs(kind, closing, observed, refs),
    evidenceRefs: refs,
    candidates,
  }
}
