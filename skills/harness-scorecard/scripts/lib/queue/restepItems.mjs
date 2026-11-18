// Re-step cards (SPEC-data-accuracy §4.3). Pure. A run finding linked (by any key source) to a
// defect that is a confirmed escape recorded as missed at plan or run contradicts that step: the
// run did find it. The owner is asked whether to change missed-at to filing; nothing changes until
// a button is pressed. One card per defect, naming every finding that reported it.
// Only a finding that reported the defect first can contradict the step: its run date is on or
// before the defect's created day (facts.created's date part, else the row date), and its own
// verdict (the owner's answer, else the run's) is not not-real / false-alarm.
// "Change" writes facts.missedAt = filing on the defect. "Keep" writes facts.restepKept on the
// defect: the ids of the findings it was asked about. The card stays away until a finding not on
// that list links to the defect (the latest correction per field wins, so Keep records them all).
import { inEscapePopulation, isConfirmed } from '../metrics/escape.mjs'

export const RESTEP_KIND = 'escape-restep'
const CONTRADICTED_STEPS = Object.freeze(['plan', 'run'])

const keyOf = (r) => r.id.slice('defect:'.length)
const isFinding = (r) => r.lane === 'run-finding' && r.facts.kind === 'finding' && Boolean(r.facts.jiraKey)
const DAY = /^\d{4}-\d{2}-\d{2}/
const createdDay = (d) => (DAY.test(d.facts.created ?? '') ? d.facts.created.slice(0, 10) : d.date)
const NOT_REAL = Object.freeze(['not-real', 'false-alarm'])
const ownVerdict = (f) => f.verdictOverride ?? f.facts.verdict
const reportedFirst = (d) => (f) => f.date <= createdDay(d) && !NOT_REAL.includes(ownVerdict(f))
const contradicted = (r) => inEscapePopulation(r) && isConfirmed(r) && CONTRADICTED_STEPS.includes(r.facts.missedAt)

const findingsByKey = (rows) => rows.filter(isFinding)
  .reduce((m, f) => new Map(m).set(f.facts.jiraKey, [...(m.get(f.facts.jiraKey) ?? []), f]), new Map())

const notKept = (defect, findings) => {
  const kept = Array.isArray(defect.facts.restepKept) ? defect.facts.restepKept : []
  return findings.some((f) => !kept.includes(f.id))
}

const reportedAs = (findings) => findings.map((f) => `${f.facts.issueId ?? f.facts.findingId ?? f.id} (${f.facts.run ?? '—'})`).join(', ')

const restepCard = (d, findings) => ({
  kind: RESTEP_KIND, rowId: d.id, title: keyOf(d), findingIds: findings.map((f) => f.id),
  question: `The run reported ${keyOf(d)} as ${reportedAs(findings)}, but your answer says missed at ${d.facts.missedAt}. Change missed-at to filing?`,
  detail: `Feature ${d.facts.escapeFeature ?? '—'} · ${d.facts.summary ?? '—'}`,
  answers: [{ id: 'filing', label: 'Change to filing' }, { id: 'keep', label: `Keep missed at ${d.facts.missedAt}` }],
})

// The findings that can trigger the card for defect d, of those linked to its key.
const triggering = (d, linked) => (linked ?? []).filter(reportedFirst(d))
const isLive = (d, findings) => contradicted(d) && findings.length > 0 && notKept(d, findings)

export const restepItems = (rows) => {
  const byKey = findingsByKey(rows)
  return rows.filter(contradicted)
    .map((d) => ({ d, findings: triggering(d, byKey.get(keyOf(d))) }))
    .filter(({ d, findings }) => isLive(d, findings))
    .map(({ d, findings }) => restepCard(d, findings))
}

// Whether defectRow has a live re-step card now, and the issues that reported it first (listed
// even when the card is not live, e.g. after Keep). For the evidence bundle.
export const restepLive = (defectRow, rows) => {
  const findings = triggering(defectRow, rows.filter((r) => isFinding(r) && r.facts.jiraKey === keyOf(defectRow)))
  return {
    live: isLive(defectRow, findings),
    issues: findings.map((f) => ({ issueId: f.facts.issueId ?? f.facts.findingId ?? f.id, run: f.facts.run ?? null })),
  }
}

export const RESTEP_ANSWERS = Object.freeze({
  [RESTEP_KIND]: {
    filing: () => [{ field: 'facts.missedAt', to: 'filing' }],
    keep: (item) => [{ field: 'facts.restepKept', to: [...item.findingIds] }],
  },
})
