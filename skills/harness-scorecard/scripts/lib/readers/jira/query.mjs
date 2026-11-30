// JQL builders and token-paging outcomes for /rest/api/3/search/jql. Pure.
import { jqlAccountList } from '../../../../../../lib/qa-owners/consumption.mjs'
import { cfNumber } from './fields.mjs'

// Claim labels, every verify label (SPEC-verify-labels) and ai-missed (SPEC-stage-3 §1): a
// verify-only ticket and a self-labelled escape must be fetched too.
export const AI_LABELS = Object.freeze(['ai-discovered', 'ai-filed', 'ai-verify-pass', 'ai-verify-blocked', 'ai-verify-failed', 'ai-verify-block', 'ai-fix-confirmation', 'ai-missed', 'ai-verify-not-testable'])
export const PAGE_SIZE = 100
export const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/
const PROJECT_RE = /^[A-Z][A-Z0-9_]+$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// summary and assignee are display fields (spec §4.8); updated orders the defect tables
// (SPEC-data-accuracy §4.6). The description is never asked for here.
const BASE_FIELDS = ['status', 'resolution', 'resolutiondate', 'created', 'updated', 'labels', 'fixVersions', 'issuelinks', 'project', 'issuetype', 'parent', 'summary', 'assignee']
export const OWNED_FIELDS = Object.freeze(['issuetype', 'issuelinks', 'project', 'status'])

const assertDate = (cutoff) => {
  if (!DATE_RE.test(cutoff)) throw new Error('BAD_CUTOFF')
  return cutoff
}

export const aiLabelJql = (cutoff) => `labels in (${AI_LABELS.join(', ')}) AND created >= "${assertDate(cutoff)}" ORDER BY key ASC`

// accounts: the QA owner roster (lib/qa-owners); empty = only you (currentUser()). A bad account id throws.
export const ownedJql = (qaOwnerId, accounts = []) => {
  const number = cfNumber(qaOwnerId)
  if (!number) return null
  return accounts.length ? `cf[${number}] in (${jqlAccountList(accounts)}) ORDER BY key ASC` : `cf[${number}] = currentUser() ORDER BY key ASC`
}

// The owned search also reads the QA Owner field, so each owned issue keeps its owner (account id + name only).
export const ownedFields = (qaOwnerId) => [...OWNED_FIELDS, qaOwnerId].filter(Boolean)

const validKeys = (keys) => keys.filter((key) => KEY_RE.test(key))

export const linkedJql = ({ parents, keys, cutoff }) => {
  const clauses = [
    validKeys(parents).length ? `parent in (${validKeys(parents).join(', ')})` : null,
    validKeys(keys).length ? `key in (${validKeys(keys).join(', ')})` : null,
  ].filter(Boolean)
  return clauses.length ? `(${clauses.join(' OR ')}) AND created >= "${assertDate(cutoff)}" ORDER BY key ASC` : null
}

export const projectJql = (project) => (PROJECT_RE.test(project ?? '') ? `project = "${project}"` : null)

export const searchFields = (ids) => [...BASE_FIELDS, ids.qaOwner, ids.affectedCustomers, ids.regression].filter(Boolean)

// TC ids named in AI-claimed defects (SPEC-by-function §2): a separate search over the claim
// labels only, asking for summary and description and nothing else, in small pages (descriptions
// are large). Only the matched ids are kept (tcIds.mjs); the text is never stored.
export const CLAIM_LABELS = Object.freeze(['ai-discovered', 'ai-filed'])
export const TEXT_FIELDS = Object.freeze(['summary', 'description'])
export const TEXT_PAGE_SIZE = 25
export const claimTextJql = (cutoff) => `labels in (${CLAIM_LABELS.join(', ')}) AND created >= "${assertDate(cutoff)}" ORDER BY key ASC`

export const chunk = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, index * size + size))

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// 'last' | 'more' (token) | 'incomplete' (non-final page with no way on → partial) | 'malformed'.
export const pageOutcome = (body) => {
  if (!isObject(body) || !Array.isArray(body.issues)) return { kind: 'malformed' }
  const { issues } = body
  if (body.isLast === true) return { kind: 'last', issues }
  if (typeof body.nextPageToken === 'string' && body.nextPageToken !== '') return { kind: 'more', issues, token: body.nextPageToken }
  return { kind: 'incomplete', issues }
}
