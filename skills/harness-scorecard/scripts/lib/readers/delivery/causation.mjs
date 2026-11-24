// delivery-causation rows (SPEC-feature-delivery §5.3 method 1, §11). Pure. A customer-defect-analysis
// `analysis/causation.json` (schema 1 or 2) names a validated introducing PR only when its changeStatus is
// `proven-regression` and exactly one candidate change has role `introducing` (with withinFirstBadWindow
// true when the field is present) and a GitHub pull URL. Anything else never attributes: the reader
// counts it in notes by reason. S1: an introducing PR whose owner is not in githubOwners is 'foreign-repo',
// decided here so no gh call is ever made for it. The row carries the PR's title (one `gh pr view`) and
// the Jira keys in it.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { isIsoDate } from '../../ledger/schema.mjs'
import { storedHash } from '../jira/rows.mjs'
import { extractJiraKeys } from '../shared/jiraKeys.mjs'

export const DELIVERY_CAUSATION_LANE = 'delivery-causation'
export const CAUSATION_KIND = 'delivery-causation'
export const CAUSATION_RECEIPT = 'delivery-causation'

const SCHEMAS = new Set([1, 2])
const PROVEN = 'proven-regression'
const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/(\d+)(?:[/?#].*)?$/

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const invalid = (reason) => ({ ok: false, reason })

// → { repo, number } | null
export const parsePrUrl = (url) => {
  const match = typeof url === 'string' ? PR_URL.exec(url) : null
  return match ? { repo: match[1], number: Number(match[2]) } : null
}

const introducingOf = (candidates) => (Array.isArray(candidates) ? candidates : []).filter((c) => isObject(c) && c.role === 'introducing')

const statusReason = (json) => {
  if (!isObject(json)) return 'not-an-object'
  if (!SCHEMAS.has(json.schemaVersion)) return 'unsupported-schema'
  return json.changeStatus === PROVEN ? null : String(json.changeStatus ?? 'no-change-status')
}

const ownedBy = (owners, pr) => Array.isArray(owners) && owners.includes(pr.repo.split('/')[0])

const introducingReason = (introducing, owners) => {
  if (introducing.length === 0) return 'no-introducing-change'
  if (introducing.length > 1) return 'several-introducing-changes'
  if (introducing[0].withinFirstBadWindow === false) return 'outside-first-bad-window'
  const pr = parsePrUrl(introducing[0].url)
  if (!pr) return 'bad-pr-url'
  return ownedBy(owners, pr) ? null : 'foreign-repo'
}

// A parsed causation.json and the configured githubOwners →
// { ok: true, schemaVersion, changeStatus, causalStatus, introducing } | { ok: false, reason }.
export const validateCausation = (json, owners) => {
  const status = statusReason(json)
  if (status) return invalid(status)
  const introducing = introducingOf(json.candidateChanges)
  const reason = introducingReason(introducing, owners)
  if (reason) return invalid(reason)
  const [change] = introducing
  return {
    ok: true, schemaVersion: json.schemaVersion, changeStatus: json.changeStatus, causalStatus: json.causalStatus ?? null,
    introducing: { ...parsePrUrl(change.url), url: change.url, mergeDate: isIsoDate(change.mergeDate) ? change.mergeDate : null },
  }
}

// causation: a valid validateCausation result; title: the PR title or null (not read); fileDay: the
// row date when the introducing change has no merge date (the file's own day, so it stays stable).
export const causationRow = ({ defectKey, causation, title, readAt, fileDay = null }) => {
  const { repo, number, url, mergeDate } = causation.introducing
  const facts = {
    defectKey, changeStatus: causation.changeStatus, causalStatus: causation.causalStatus, schemaVersion: causation.schemaVersion,
    introducingPr: { repo, number, url, title: typeof title === 'string' ? title : null, keys: typeof title === 'string' ? extractJiraKeys(title) : [] },
  }
  return {
    id: rowId(DELIVERY_CAUSATION_LANE, defectKey), lane: DELIVERY_CAUSATION_LANE, date: mergeDate ?? fileDay ?? readAt.slice(0, 10),
    project: defectKey.split('-')[0], view: null, job: null, model: null, facts,
    source: { kind: CAUSATION_KIND, ref: `customer-defect-analysis:${defectKey}`, hash: storedHash(facts), readAt },
  }
}
