import { createHash } from 'node:crypto'
import { canonicalLocator, locatorContainsQuote } from './sourceLocator.mjs'

const SCHEMA = 'qpo-spine-source-obligations/v1'
const KINDS = new Set(['input_variant', 'operation', 'validation', 'outcome', 'interaction'])
const JOURNEY_STATES = new Set(['required', 'not_applicable', 'unresolved'])

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const canonical = (value) => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))))

export function deterministicObligationId({ source_id, locator, kind, variant_key }) {
  return `obl-${hash(canonical({ source_id, locator: canonicalLocator(locator), kind, variant_key })).slice(0, 24)}`
}

function sourceFailures({ manifest, ledger, manifestBytes, sourceBytesById }) {
  const failures = []
  if (ledger?.schema !== SCHEMA) failures.push(`invalid source obligation schema: ${ledger?.schema ?? 'missing'}`)
  if (ledger?.source_manifest_sha256 !== hash(manifestBytes)) failures.push('source manifest hash mismatch')
  const manifestSources = new Map((manifest?.sources ?? []).map((row) => [row.source_id, row]))
  if (manifestSources.size !== (manifest?.sources ?? []).length) failures.push('duplicate source id in manifest')
  for (const source of ledger?.sources ?? []) {
    const declared = manifestSources.get(source.source_id)
    if (!declared) { failures.push(`undeclared source: ${source.source_id}`); continue }
    const bytes = sourceBytesById?.[source.source_id]
    if (typeof bytes !== 'string' || hash(bytes) !== source.sha256 || source.sha256 !== declared.sha256) {
      failures.push(`source hash mismatch: ${source.source_id}`)
    }
    if (source.path !== declared.path || source.source_family !== declared.source_family) failures.push(`source identity mismatch: ${source.source_id}`)
  }
  for (const sourceId of manifestSources.keys()) {
    if (!(ledger?.sources ?? []).some((row) => row.source_id === sourceId)) failures.push(`unaccounted source: ${sourceId}`)
  }
  return failures
}

function refFailures(ref, obligation, sources, sourceBytesById) {
  const source = sources.get(ref?.source_id)
  if (!source) return [`${obligation.obligation_id}: unknown source ref ${ref?.source_id}`]
  if (ref.sha256 !== source.sha256) return [`${obligation.obligation_id}: source ref hash mismatch`]
  const bytes = sourceBytesById?.[ref.source_id]
  if (!ref.locator || !ref.quote || !locatorContainsQuote(bytes ?? '', ref.locator, ref.quote)) {
    return [`${obligation.obligation_id}: quoted span does not match locator for ${ref.source_id}`]
  }
  return []
}

function obligationFailures(ledger, sourceBytesById, allowPending) {
  const sources = new Map((ledger?.sources ?? []).map((row) => [row.source_id, row]))
  const seen = new Set()
  return (ledger?.obligations ?? []).flatMap((obligation) => {
    const failures = []
    if (seen.has(obligation.obligation_id)) failures.push(`duplicate obligation id: ${obligation.obligation_id}`)
    seen.add(obligation.obligation_id)
    if (!KINDS.has(obligation.kind)) failures.push(`${obligation.obligation_id}: invalid kind`)
    if (typeof obligation.variant_key !== 'string' || !obligation.variant_key.trim()) failures.push(`${obligation.obligation_id}: missing variant_key`)
    const refs = obligation.source_refs ?? []
    if (refs.length === 0) failures.push(`${obligation.obligation_id}: missing source refs`)
    failures.push(...refs.flatMap((ref) => refFailures(ref, obligation, sources, sourceBytesById)))
    const first = refs[0]
    const expectedId = first && deterministicObligationId({ source_id: first.source_id, locator: first.locator, kind: obligation.kind, variant_key: obligation.variant_key })
    if (expectedId !== obligation.obligation_id) failures.push(`${obligation.obligation_id}: non-deterministic obligation id`)
    const journey = obligation.required_client_journey
    if (!JOURNEY_STATES.has(journey?.status)) failures.push(`${obligation.obligation_id}: invalid required_client_journey`)
    failures.push(...(journey?.source_refs ?? []).flatMap((ref) => refFailures(ref, obligation, sources, sourceBytesById)))
    if (journey?.status === 'unresolved' && !allowPending) failures.push(`${obligation.obligation_id}: unresolved client applicability`)
    return failures
  })
}

function reviewFailures({ review, ledgerBytes, ledger }, allowPending) {
  const failures = []
  const terminal = allowPending ? ['accepted', 'needs_clarification'] : ['accepted']
  const hasPending = (ledger?.obligations ?? []).some((row) => row.required_client_journey?.status === 'unresolved')
  if (!terminal.includes(review?.status)) failures.push(`source review is ${review?.status ?? 'missing'}`)
  if (review?.status === 'needs_clarification' && !hasPending) {
    failures.push('source review requested clarification without a typed unresolved applicability obligation')
  }
  if (allowPending && hasPending && review?.status !== 'needs_clarification') failures.push('typed unresolved applicability requires needs_clarification source review')
  if (review?.obligations_sha256 !== hash(ledgerBytes)) failures.push('source review obligation hash mismatch')
  if (review?.source_manifest_sha256 !== ledger?.source_manifest_sha256) failures.push('source review manifest hash mismatch')
  if ((review?.missing_families ?? []).length > 0) failures.push(`source review missing families: ${review.missing_families.join(', ')}`)
  if (review?.status !== 'needs_clarification' && (review?.findings ?? []).length > 0) {
    failures.push(...review.findings.map((row) => `source review finding: ${row.code ?? row.reason ?? 'unresolved'}`))
  }
  const dispositions = new Set((review?.source_dispositions ?? []).filter((row) => row.disposition === 'accepted').map((row) => row.source_id))
  for (const source of ledger?.sources ?? []) if (!dispositions.has(source.source_id)) failures.push(`source lacks accepted review disposition: ${source.source_id}`)
  return failures
}

export function validateSourceObligations(input, { allowPending = false } = {}) {
  const failures = [
    ...sourceFailures(input),
    ...obligationFailures(input.ledger, input.sourceBytesById, allowPending),
    ...reviewFailures(input, allowPending),
  ]
  return { ok: failures.length === 0, failures }
}
