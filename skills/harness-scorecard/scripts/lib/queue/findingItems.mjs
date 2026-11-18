// Run-finding cards for "Needs your input" (SPEC-nft-authentic §4.4, §7 default 1). Pure.
// A finding of a finished run with no verdict of its own is asked about 7 days after the run
// (real / not real) when nothing else can decide it: it names no Jira key, or it names a key with
// no row in the defect lane. A key with a defect row is decided (or asked) through that defect.
// The answer is a `verdict` correction on the finding (applied on read as its verdictOverride),
// which metrics/runDetection.mjs takes as the finding's verdict, so the card drops out at once.
import { daysAfter } from '../metrics/joins.mjs'
import { defectIndex, findingVerdict } from '../metrics/runDetection.mjs'

export const FINDING_KIND = 'finding-verdict'
export const FINDING_AFTER_DAYS = 7

const isFinishedFinding = (r) => r.lane === 'run-finding' && r.facts.kind === 'finding' && r.facts.inProgress === false
const noDefectRow = (r, defects) => !r.facts.jiraKey || !defects.has(r.facts.jiraKey)

const needsAnswer = (asOf, defects) => (r) =>
  isFinishedFinding(r) && noDefectRow(r, defects)
  && findingVerdict(r, defects).verdict === null && daysAfter(r.date, asOf) >= FINDING_AFTER_DAYS

const keyNote = (r) => (r.facts.jiraKey ? `${r.facts.jiraKey} not in the defect lane` : 'no Jira key')

const findingCard = (r) => ({
  kind: FINDING_KIND, rowId: r.id, title: `${r.facts.feature ?? '—'} · ${r.facts.findingId ?? r.id}`,
  question: 'Is this run finding a real defect?',
  detail: `Run ${r.facts.run ?? '—'} on ${r.date} · severity ${r.facts.severity ?? '—'} · ${keyNote(r)}`,
  answers: [{ id: 'real', label: 'Real' }, { id: 'not-real', label: 'Not real' }],
})

export const findingItems = (rows, asOf) => (asOf ? rows.filter(needsAnswer(asOf, defectIndex(rows))).map(findingCard) : [])

export const FINDING_ANSWERS = Object.freeze({
  [FINDING_KIND]: { real: () => [{ field: 'verdict', to: 'real' }], 'not-real': () => [{ field: 'verdict', to: 'not-real' }] },
})
