// "Which Jira defect is this?" cards (SPEC-data-accuracy §4.3). Pure. An issue nobody filed
// (suspected, intermittent, or left to the owner) gets the unfiled card instead (unfiledItems.mjs). A finished run's issue with
// no verdict, 7 days after the run, that names no Jira key, or only the run's own key with no
// defect row, is asked which defect it is. Candidates: up to 3 defects on the same feature,
// ranked by title overlap (ui/titleOverlap.mjs, `[Area]` tags ignored, 0.3 or more only), tied
// scores by key. A typed key is trimmed, then must be a Jira key (jiraKey.mjs).
// A linked answer writes facts.jiraKey with facts.jiraKeySource 'owner'; "Not filed, but real" and
// "Not real" write a verdict. Either applies on read, so the card drops out at once. An owner key
// with no defect row is no longer a match question: findingItems asks real / not real for it.
import { daysAfter } from '../metrics/joins.mjs'
import { effectiveEscapeState } from '../metrics/escape.mjs'
import { defectIndex, findingVerdict } from '../metrics/runDetection.mjs'
import { isJiraKey } from '../jiraKey.mjs'
import { closestByTitle } from '../ui/titleOverlap.mjs'
import { FINDING_AFTER_DAYS, isAskableFinding, isUnfiled } from '../metrics/findingRoutes.mjs'

export const MATCH_KIND = 'finding-match'
const MAX_CANDIDATES = 3
const SAME = 'same:'
const OTHER = 'other:'

const ownerKey = (r) => r.facts.jiraKeySource === 'owner'
const unlinked = (r, defects) => !r.facts.jiraKey || (!defects.has(r.facts.jiraKey) && !ownerKey(r))

const needsMatch = (asOf, defects) => (r) =>
  isAskableFinding(r) && unlinked(r, defects) && !isUnfiled(r)
  && findingVerdict(r, defects).verdict === null && daysAfter(r.date, asOf) >= FINDING_AFTER_DAYS

const onFeature = (planKey) => (d) =>
  Boolean(planKey) && (d.facts.escapeFeature === planKey || (d.facts.featureKeys ?? []).includes(planKey))

const candidate = (d, score) => ({
  key: d.id.slice('defect:'.length), summary: d.facts.summary ?? '', score,
  escapeState: effectiveEscapeState(d) ?? null, missedAt: d.facts.missedAt ?? null,
})

const byKey = (a, b) => a.id.localeCompare(b.id)

// The pool is in key order and the score sort is stable, so tied scores stay in key order.
const candidatesFor = (r, defects) => {
  const pool = [...defects.values()].filter(onFeature(r.facts.planKey)).sort(byKey).map((d) => ({ title: d.facts.summary, row: d }))
  return closestByTitle(r.facts.title, pool, { limit: MAX_CANDIDATES }).map(({ row, score }) => candidate(row, score))
}

const VERDICT_ANSWERS = Object.freeze([{ id: 'not-filed-real', label: 'Not filed, but real' }, { id: 'not-real', label: 'Not real' }])

const keySource = (r) => (r.facts.jiraKeySource === 'earlier-run' && r.facts.recurrenceOf
  ? `from the same issue in run ${r.facts.recurrenceOf.run} ${r.facts.recurrenceOf.issueId ?? ''}`.trimEnd()
  : null)
const keyNote = (r) => {
  if (!r.facts.jiraKey) return 'no Jira key'
  const from = keySource(r)
  return from ? `${r.facts.jiraKey} ${from}, not in the defect lane` : `the run named ${r.facts.jiraKey}, not in the defect lane`
}
const matchDetail = (r) => [
  `"${r.facts.title ?? '—'}"`, `Run ${r.facts.run ?? '—'} on ${r.date}`, `${r.facts.issueKind ?? 'reported'} issue`,
  `severity ${r.facts.severity ?? '—'}`, keyNote(r),
].join(' · ')

const matchCard = (r, defects) => {
  const candidates = candidatesFor(r, defects)
  return {
    kind: MATCH_KIND, rowId: r.id, title: `${r.facts.feature ?? '—'} · ${r.facts.issueId ?? r.facts.findingId ?? r.id}`,
    question: 'Which Jira defect is this?', detail: matchDetail(r), candidates,
    answers: [...candidates.map((c) => ({ id: `${SAME}${c.key}`, label: `Same as ${c.key}` })), ...VERDICT_ANSWERS.map((a) => ({ ...a }))],
  }
}

export const matchItems = (rows, asOf) => {
  if (!asOf) return []
  const defects = defectIndex(rows)
  return rows.filter(needsMatch(asOf, defects)).map((r) => matchCard(r, defects))
}

// A typed "Another key" arrives as the answer id `other:<KEY>`; anything else after the prefix is
// refused with its own error code (answer.mjs) so the page can say why.
const typedKey = (answerId) => answerId.slice(OTHER.length).trim()
export const isBadTypedKey = (answerId) =>
  typeof answerId === 'string' && answerId.startsWith(OTHER) && !isJiraKey(typedKey(answerId))

const link = (key) => [{ field: 'facts.jiraKey', to: key }, { field: 'facts.jiraKeySource', to: 'owner' }]
const VERDICT_CORRECTIONS = Object.freeze({ 'not-filed-real': 'real', 'not-real': 'not-real' })

// The candidate answers come from the live item, so they are checked there. → corrections | null.
export const matchCorrections = (item, answerId) => {
  if (typeof answerId !== 'string') return null
  if (Object.hasOwn(VERDICT_CORRECTIONS, answerId)) return [{ field: 'verdict', to: VERDICT_CORRECTIONS[answerId] }]
  if (answerId.startsWith(OTHER)) return isBadTypedKey(answerId) ? null : link(typedKey(answerId))
  return item.answers.some((a) => a.id === answerId) && answerId.startsWith(SAME) ? link(answerId.slice(SAME.length)) : null
}
