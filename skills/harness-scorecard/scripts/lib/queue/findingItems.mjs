// Run-finding cards for "Needs your input" (SPEC-nft-authentic §4.4, §7 default 1). Pure.
// A finding of a finished run with no verdict of its own is asked about 7 days after the run
// (real / not real) when nothing else can decide it. Since SPEC-data-accuracy §4.3 a finding with
// no key, or only the run's own key with no defect row, gets a "Which Jira defect is this?" card
// instead (matchItems.mjs); this card is left for a key the owner gave there that has no row in
// the defect lane. A key with a defect row is decided (or asked) through that defect.
// The answer is a `verdict` correction on the finding (applied on read as its verdictOverride),
// which metrics/runDetection.mjs takes as the finding's verdict, so the card drops out at once.
import { daysAfter } from '../metrics/joins.mjs'
import { defectIndex, findingVerdict } from '../metrics/runDetection.mjs'

export const FINDING_KIND = 'finding-verdict'
export const FINDING_AFTER_DAYS = 7

// A finding is askable once its run is done. A paused run counts as done too (owner default
// 2026-11-18): every caller also waits FINDING_AFTER_DAYS, so a run paused that long is not coming
// back, and its issues would otherwise stay pending forever (BCIN-9416, paused 2026-10-23).
export const isAskableFinding = (r) => r.lane === 'run-finding' && r.facts.kind === 'finding'
  && (r.facts.inProgress === false || r.facts.runState === 'paused')
const ownerKeyNoDefectRow = (r, defects) => r.facts.jiraKeySource === 'owner' && Boolean(r.facts.jiraKey) && !defects.has(r.facts.jiraKey)

const needsAnswer = (asOf, defects) => (r) =>
  isAskableFinding(r) && ownerKeyNoDefectRow(r, defects)
  && findingVerdict(r, defects).verdict === null && daysAfter(r.date, asOf) >= FINDING_AFTER_DAYS

// needsAnswer only passes a finding with an owner key, so there is always a key to name.
const keyNote = (r) => `${r.facts.jiraKey} not in the defect lane`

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
