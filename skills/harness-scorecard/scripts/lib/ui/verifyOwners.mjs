// Defect verify → coverage by QA owner (SPEC defect-verify-auto-mode B2, B3). Pure: ledger rows and receipts in.
// coverageByOwner: the verify.coverage population (verify rows that are eligible, inside the page filter), one row per
// QA owner (facts.qaOwner: the defect's own, else its owned feature's), "no QA owner recorded" last (a row stored
// before the owner was kept, or a defect with no owner anywhere). Verified = it carries an AI verify label.
// coverageScope: whose QA ownership the latest Jira read used (its receipt's ownerScope); a receipt with none
// predates the roster read, which read only yours.
import { rowPredicate } from '../metrics/filters.mjs'
import { latestReceipts } from '../metrics/sources.mjs'

export const NO_OWNER = 'no QA owner recorded'
const keyOf = (row) => row.id.slice('verify:'.length)
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })

const ownerOf = (facts) => (facts.qaOwner?.accountId ? facts.qaOwner : null)
const groupKey = (facts) => ownerOf(facts)?.accountId ?? null

const ownerRow = (list) => {
  const owner = ownerOf(list[0].facts)
  const keys = list.map(keyOf).sort(byKey)
  const verifiedKeys = list.filter((r) => r.facts.label).map(keyOf).sort(byKey)
  return {
    owner: owner ? owner.displayName ?? owner.accountId : NO_OWNER, accountId: owner?.accountId ?? null,
    eligible: keys.length, verified: verifiedKeys.length, coverage: verifiedKeys.length / keys.length, keys, verifiedKeys,
  }
}

const ownerOrder = (a, b) => (a.accountId === null) - (b.accountId === null) || b.eligible - a.eligible || a.owner.localeCompare(b.owner)

/** rows: ledger rows; filter: the page filter → [{ owner, accountId, eligible, verified, coverage, keys, verifiedKeys }]. */
export const coverageByOwner = (rows, { filter = {} } = {}) => {
  const keep = rowPredicate(filter)
  const eligible = rows.filter((r) => r.lane === 'verify' && r.facts?.eligible === true && keep(r))
  const groups = Map.groupBy(eligible, (r) => groupKey(r.facts))
  return [...groups.values()].map(ownerRow).sort(ownerOrder)
}

const YOU = Object.freeze({ kind: 'you', label: 'you only' })

/** receipts → { kind: 'team' | 'you', label } of the latest jira read, or null when Jira was never read. */
export const coverageScope = (receipts = []) => {
  const jira = latestReceipts(receipts).find((r) => r.sourceId === 'jira')
  if (!jira) return null
  const scope = jira.ownerScope
  if (scope?.kind !== 'team') return YOU
  return { kind: 'team', label: `${scope.name ?? 'QA team'} (${scope.owners} owners)` }
}
