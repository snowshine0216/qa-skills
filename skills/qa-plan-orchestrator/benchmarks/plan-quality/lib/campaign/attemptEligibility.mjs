import { deriveReconciliationProjection, matchesReconciliationProjection, receiptFromSnapshot } from './reconciliationProjection.mjs'

const SHA = /^[0-9a-f]{64}$/
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const semanticRows = attempt => (attempt?.exact?.rows ?? []).filter(row => ['golden', 'defect'].includes(row?.kind))
const semanticPairs = attempt => [...new Set(semanticRows(attempt).flatMap(row => row.judges ?? []).map(judge => `${judge}/1`).concat(semanticRows(attempt).flatMap(row => row.judges ?? []).map(judge => `${judge}/2`)))].toSorted()
const expectedIds = (attempt, judge) => semanticRows(attempt).filter(row => row.judges?.includes(judge)).map(row => row.id).toSorted()
const sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const roles = Object.freeze({ 'generated-vs-golden': 'qa-plan-comparator', 'generated-vs-defects': 'qa-gap-analyzer' })
const expectedJudge = row => row?.kind === 'golden' ? 'generated-vs-golden' : row?.kind === 'defect' ? 'generated-vs-defects' : null
const rowKey = row => typeof row?.kind === 'string' && typeof row?.id === 'string' ? `${row.kind}\0${row.id}` : null
const uniqueRowMap = rows => {
  if (!Array.isArray(rows)) return null
  const entries = rows.map(row => [rowKey(row), row])
  if (entries.some(([key]) => key === null) || new Set(entries.map(([key]) => key)).size !== entries.length) return null
  return new Map(entries)
}
const sameIdentity = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const receiptsFor = (attempt, exact) => exact?.kind === 'generated' ? [] : (attempt?.semantic_snapshots ?? [])
  .filter(snapshot => snapshot?.receipt?.judge === expectedJudge(exact))
  .toSorted((left, right) => left.receipt.run - right.receipt.run)
  .map(snapshot => receiptFromSnapshot({ snapshot, id: exact.id }))
const exactReconciliationContract = attempt => {
  const exact = uniqueRowMap(attempt?.exact?.rows)
  const reconciliation = uniqueRowMap(attempt?.reconciliation?.rows)
  if (!exact || !reconciliation || exact.size === 0 || exact.size !== reconciliation.size) return false
  return [...reconciliation].every(([key, row]) => {
    const source = exact.get(key)
    const expected = deriveReconciliationProjection({ identity: attempt.identity, exact: source, semantic_receipts: receiptsFor(attempt, source) })
    return source && sameIdentity(row?.identity, attempt?.identity) && matchesReconciliationProjection({ actual: row, expected })
  })
}
const exactSemanticContract = attempt => {
  const rows = attempt?.exact?.rows
  return Array.isArray(rows) && rows.length > 0 && rows.every(row => ['golden', 'defect', 'generated'].includes(row?.kind) && Array.isArray(row.judges) && sameJson(row.judges, expectedJudge(row) ? [expectedJudge(row)] : []))
}
const validSnapshot = (snapshot, identity) => snapshot?.validation?.schema_version === 1 && snapshot.validation?.reader === 'semantic-archive-reader' && snapshot.validation?.current_bytes === true && snapshot?.receipt?.schema_version === 1 && snapshot.receipt?.issuer === 'plan-quality-semantic-archive' && snapshot.receipt?.status === 'issued' && snapshot.receipt?.created === true && snapshot.receipt?.no_replace === true && same(snapshot.receipt.identity, identity) && roles[snapshot.receipt?.judge] === snapshot.receipt?.role && typeof snapshot.receipt?.destination === 'string' && typeof snapshot.receipt?.source === 'string' && SHA.test(snapshot.receipt?.source_digest ?? '') && snapshot.receipt.source_digest === snapshot.receipt.destination_digest && snapshot.directoryDigest === snapshot.receipt.source_digest && typeof snapshot.receipt?.artifact?.path === 'string' && SHA.test(snapshot.receipt?.artifact?.digest ?? '') && Number.isInteger(snapshot.receipt.run) && [1, 2].includes(snapshot.receipt.run) && SHA.test(snapshot.directoryDigest ?? '') && snapshot.results?.role === snapshot.receipt.role && snapshot.results?.verdicts && Object.values(snapshot.results.verdicts).every(verdict => ['covered', 'missing'].includes(verdict))
const completeSemantic = attempt => {
  const snapshots = attempt?.semantic_snapshots
  const pairs = semanticPairs(attempt)
  if (!exactSemanticContract(attempt) || !Array.isArray(snapshots) || !snapshots.every(snapshot => validSnapshot(snapshot, attempt.identity))) return false
  return sameJson(snapshots.map(snapshot => `${snapshot.receipt.judge}/${snapshot.receipt.run}`).toSorted(), pairs) && snapshots.every(snapshot => sameJson(Object.keys(snapshot.results.verdicts).toSorted(), expectedIds(attempt, snapshot.receipt.judge)))
}
const eligible = attempt => attempt?.exact?.status === 'valid' && attempt?.reconciliation?.status === 'valid' && exactReconciliationContract(attempt) && completeSemantic(attempt)
const key = attempt => [attempt?.identity?.case_id, attempt?.identity?.lane, attempt?.identity?.trial].join('\0')
const byAttempt = (left, right) => left.identity.attempt - right.identity.attempt
const canonicalAttempts = attempts => new Set(Object.values(Object.groupBy(attempts.filter(item => item.score_eligible), key)).map(group => group.toSorted(byAttempt)[0]))

export const classifyAttempts = attempts => {
  const copied = immutable(Array.isArray(attempts) ? attempts : [])
  const scored = copied.map(attempt => ({ ...attempt, score_eligible: attempt.reporting_role !== 'canary' && eligible(attempt) }))
  const canonical = canonicalAttempts(scored)
  return immutable(scored.map(attempt => ({ ...attempt, canonical_status: attempt.reporting_role === 'canary' ? 'unscored_canary' : !attempt.score_eligible ? 'ineligible' : canonical.has(attempt) ? 'canonical' : 'noncanonical_duplicate' })))
}

const rows = attempt => attempt?.score_eligible && attempt?.canonical_status === 'canonical' ? attempt.reconciliation?.rows ?? [] : []
const answer = row => ['golden', 'defect'].includes(row?.kind)
const recalled = row => answer(row) && ['covered_exact', 'covered_semantic', 'missing'].includes(row?.disposition)

export const eligibleRows = (attempt, metric) => {
  const selected = rows(attempt)
  const filtered = metric === 'unsupported_rate' ? selected.filter(row => row?.kind === 'generated')
    : metric === 'judge_disagreement' ? selected.filter(row => answer(row) && row?.disposition === 'needs_human_review')
      : metric === 'exact_credit' ? selected.filter(row => answer(row) && row?.disposition === 'covered_exact')
        : metric === 'semantic_credit' ? selected.filter(row => answer(row) && row?.disposition === 'covered_semantic')
          : selected.filter(recalled)
  return immutable(filtered)
}

export const scoreEligibleAttempts = attempts => classifyAttempts(attempts).filter(attempt => attempt.score_eligible && attempt.canonical_status === 'canonical')
