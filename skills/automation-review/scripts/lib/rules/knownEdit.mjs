// Pure edits of a known-issue registry for the `known` CLI: sequential ids, add,
// activate (refused without a failure matcher; or bound to a Case's signature; or
// anyFailure), retire, and an entry drafted from a Case. Every function returns a new
// registry; the input is never changed.
import { isJobLevelTcId } from '../../../../../lib/qa-review/index.mjs'
import { isCalendarDate } from '../../../../../lib/qa-review/ids.mjs'
import { JIRA_KEY, REASONS, SIGNATURE, hasFailureMatcher, noteErrors } from './knownRegistry.mjs'

export const DEFAULT_REVIEW_DAYS = 90

const REASON_TEXT = Object.freeze({
  jira: 'Known product issue',
  'wont-fix': 'Confirmed issue, won\'t fix',
  acceptable: 'Accepted difference, not a defect',
  'baseline-refresh-suite': 'Baseline refresh pending for the suite',
})

/** `date` (YYYY-MM-DD) plus `days` calendar days. */
export const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

const idNumber = (id) => Number(String(id).slice(2))
const formatId = (n) => `K-${String(n).padStart(4, '0')}`

/** The id after the highest one in the registry. */
export const nextId = (registry) => formatId(registry.entries.reduce((max, e) => Math.max(max, idNumber(e.id)), 0) + 1)

/** Drafts (no id) appended with sequential ids. */
export const addEntries = (registry, drafts) => {
  const first = idNumber(nextId(registry))
  const added = drafts.map((d, i) => ({ ...d, id: formatId(first + i) }))
  return { registry: { ...registry, entries: [...registry.entries, ...added] }, added }
}

const unknownId = (id) => ({ ok: false, error: 'UNKNOWN_ID', message: `no registry entry ${id}` })

const replaced = (registry, entry) => ({ ...registry, entries: registry.entries.map((e) => (e.id === entry.id ? entry : e)) })

/** proposed / retired → active, only with a failure matcher (signature, messageMatches or anyFailure). */
export const activateEntry = (registry, id, today) => {
  const current = registry.entries.find((e) => e.id === id)
  if (!current) return unknownId(id)
  if (current.status === 'active') return { ok: true, unchanged: true, registry, entry: current }
  if (!hasFailureMatcher(current.match)) {
    return { ok: false, error: 'NO_FAILURE_MATCHER', message: `${id} has no failure matcher: run known activate ${id} --from-case <caseId> (binds that case's signature) ` +
      `or known activate ${id} --any-failure, or set match.signature / match.messageMatches in the registry, then activate again.` }
  }
  const entry = { ...current, status: 'active', activatedAt: today }
  return { ok: true, registry: replaced(registry, entry), entry }
}

const proposedEntry = (registry, id, option) => {
  const current = registry.entries.find((e) => e.id === id)
  if (!current) return { error: unknownId(id) }
  if (current.status !== 'proposed') {
    return { error: { ok: false, error: 'NOT_PROPOSED', message: `${id} is ${current.status}; ${option} binds a proposed entry only` } }
  }
  return { current }
}

const namesTc = (match, kase) =>
  Array.isArray(match.caseKeys) ? match.caseKeys.includes(kase.caseKey) : match.job === kase.job && (match.tcIds ?? []).includes(kase.tcId)

// The TC part of a match with one failure matcher replacing any other.
const withFailure = (match, failure) => {
  const { signature: _s, messageMatches: _m, anyFailure: _a, ...tc } = match
  return { ...tc, ...failure }
}

const activated = (registry, current, match, today, extra = {}) => {
  const entry = { ...current, match, status: 'active', activatedAt: today, ...extra }
  return { ok: true, registry: replaced(registry, entry), entry }
}

/** proposed → active with the Case's signature as the failure matcher; records activatedFrom. */
export const activateFromCase = (registry, id, kase, today) => {
  const found = proposedEntry(registry, id, '--from-case')
  if (found.error) return found.error
  if (!namesTc(found.current.match, kase)) {
    return { ok: false, error: 'CASE_NOT_IN_ENTRY', message: `${kase.caseKey} is not one of ${id}'s TCs` }
  }
  if (!(typeof kase.signature === 'string' && SIGNATURE.test(kase.signature))) {
    return { ok: false, error: 'NO_SIGNATURE', message: `${kase.caseId} has no signature` }
  }
  const match = withFailure(found.current.match, { signature: kase.signature, anyFailure: false })
  return activated(registry, found.current, match, today, { activatedFrom: kase.caseId })
}

/** proposed → active matching any failure of its TCs (match.anyFailure: true, shown on the card). */
export const activateAnyFailure = (registry, id, today) => {
  const found = proposedEntry(registry, id, '--any-failure')
  if (found.error) return found.error
  return activated(registry, found.current, withFailure(found.current.match, { signature: null, anyFailure: true }), today)
}

export const retireEntry = (registry, id, today) => {
  const current = registry.entries.find((e) => e.id === id)
  if (!current) return unknownId(id)
  if (current.status === 'retired') return { ok: true, unchanged: true, registry, entry: current }
  const entry = { ...current, status: 'retired', retiredAt: today }
  return { ok: true, registry: replaced(registry, entry), entry }
}

/** An active entry already matching this caseKey and signature, or null. */
export const findDuplicate = (registry, caseKey, signature) =>
  registry.entries.find((e) => e.status === 'active' && e.match.caseKeys?.includes(caseKey) && e.match.signature === signature) ?? null

const caseErrors = (kase) => [
  ...(isJobLevelTcId(kase.tcId, kase.job) ? [`${kase.caseId} is a job-level case; KNOWN needs a TC`] : []),
  ...(typeof kase.signature === 'string' && SIGNATURE.test(kase.signature) ? [] : [`${kase.caseId} has no signature`]),
]

const optionErrors = ({ reason, jira, reviewBy, note }, today) => [
  ...(REASONS.includes(reason) ? [] : [`reason: must be one of ${REASONS.join(', ')}`]),
  ...(reason === 'jira' && !(typeof jira === 'string' && JIRA_KEY.test(jira)) ? ['--jira <KEY> is required with --reason jira'] : []),
  ...(reason !== 'jira' && jira ? ['--jira is only for --reason jira'] : []),
  ...(reviewBy != null && !(isCalendarDate(reviewBy) && reviewBy > today) ? [`--review-by must be a date after ${today}`] : []),
  ...(note != null ? noteErrors(note).map(([path, message]) => `${path}: ${message}`) : []),
]

const defaultNote = (kase, reason, jira) =>
  `${REASON_TEXT[reason]}${jira ? ` ${jira}` : ''}: ${kase.tcId} on ${kase.job} #${kase.build?.number ?? '?'}, signature ${kase.signature}.`

/**
 * An active entry drafted from a Case (caseKey + signature), no id yet.
 * @param opts { reason, jira?, reviewBy?, note?, today, addedBy }
 */
export const entryFromCase = (kase, opts) => {
  const errors = [...caseErrors(kase), ...optionErrors(opts, opts.today)]
  if (errors.length > 0) return { ok: false, errors }
  const jira = opts.reason === 'jira' ? opts.jira : null
  return {
    ok: true,
    draft: {
      status: 'active', match: { caseKeys: [kase.caseKey], signature: kase.signature }, reason: opts.reason, jira,
      note: opts.note ?? defaultNote(kase, opts.reason, jira), addedBy: opts.addedBy, addedAt: opts.today,
      reviewBy: opts.reviewBy ?? addDays(opts.today, DEFAULT_REVIEW_DAYS), activatedAt: opts.today, source: { caseId: kase.caseId },
    },
  }
}
