// R-KNOWN (SPEC-rule-engine family 2), pure: match a Case against the known-issue
// registry. A match needs the TC (caseKeys, or job + tcIds) AND the failure (signature,
// or messageMatches on the bounded excerpt), unless the entry says anyFailure. Only
// `active` entries match, and an entry past its reviewBy (vs the review date) stops
// matching and is reported as expired. The lowest matching id wins.
import { EXCERPT_MAX } from './caseFacts.mjs'

export const RULE_ID = 'R-KNOWN'
const DECIDED_BY = `rule:${RULE_ID}`

/** Past its reviewBy date: reviewBy is before the review date (YYYY-MM-DD compares as text). */
export const isExpired = (entry, asOf) => entry.reviewBy < asOf

const tcMatches = (match, kase) =>
  Array.isArray(match.caseKeys)
    ? match.caseKeys.includes(kase.caseKey)
    : match.job === kase.job && match.tcIds.includes(kase.tcId)

const boundedExcerpt = (kase) => String(kase.excerpt ?? '').slice(0, EXCERPT_MAX)

const failureMatches = (match, kase, regex) => {
  if (match.anyFailure === true) return true
  if (match.signature) return match.signature === kase.signature
  return regex ? regex.test(boundedExcerpt(kase)) : false
}

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

const entriesOf = (loaded) => loaded?.registry?.entries ?? []

/** The active, unexpired entry that matches `kase` (lowest id), or null. */
export const matchKnown = (loaded, kase, asOf) =>
  entriesOf(loaded)
    .filter((e) => e.status === 'active' && !isExpired(e, asOf))
    .toSorted(byId)
    .find((e) => tcMatches(e.match, kase) && failureMatches(e.match, kase, loaded.compiled?.[e.id])) ?? null

const refOf = (entry) => (entry.reason === 'jira' ? entry.jira : entry.id)

/** The R-KNOWN decision for a matched entry; the note is the entry's text, verbatim. */
export const knownDecision = (entry) => {
  const any = entry.match.anyFailure === true ? '; matches any failure of this TC' : ''
  const text = entry.note.replace(/\.$/, '')
  return { class: 'KNOWN', knownRef: refOf(entry), ruleId: RULE_ID, note: `${text} (registry ${entry.id}, ${entry.reason}${any}).` }
}

/** The decide built-in: (kase) → decision | null. */
export const knownRule = ({ loaded, asOf }) => (kase) => {
  const entry = matchKnown(loaded, kase, asOf)
  return entry ? knownDecision(entry) : null
}

/** Active entries past their reviewBy: listed under "Expired known issues" in the report. */
export const expiredEntries = (registry, asOf) =>
  (registry?.entries ?? [])
    .filter((e) => e.status === 'active' && isExpired(e, asOf))
    .toSorted(byId)
    .map((e) => ({ id: e.id, note: e.note, reviewBy: e.reviewBy }))

const statusCount = (entries, status) => entries.filter((e) => e.status === status).length

const matchedOf = (loaded, cases, asOf) => {
  const pairs = cases
    .filter((c) => c.decision?.decidedBy === DECIDED_BY)
    .map((c) => [matchKnown(loaded, c, asOf)?.id, c.caseId])
    .filter(([id]) => id)
  const ids = [...new Set(pairs.map(([id]) => id))].toSorted()
  return ids.map((id) => ({ id, caseIds: pairs.filter(([e]) => e === id).map(([, caseId]) => caseId).toSorted() }))
}

/** rules.json `known`: registry totals, matched entries with their cases, expired entries. */
export const knownRecord = (loaded, cases, asOf) => {
  const entries = entriesOf(loaded)
  return {
    entries: entries.length,
    active: statusCount(entries, 'active'),
    proposed: statusCount(entries, 'proposed'),
    retired: statusCount(entries, 'retired'),
    matched: matchedOf(loaded, cases, asOf),
    expired: expiredEntries(loaded?.registry, asOf),
  }
}
