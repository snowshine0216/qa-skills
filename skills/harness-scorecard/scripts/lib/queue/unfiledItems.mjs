// "The run did not file this issue. Is it real?" (SPEC-no-silent-pending §4.3). Pure.
// For an issue nobody filed (metrics/findingRoutes.mjs isUnfiled): asked as soon as the run is
// finished or paused, whether the run wrote "- Filing: owner decides (…)" or left a suspected or
// intermittent issue with no key (owner 2026-11-20).
// The answer is a verdict correction on the finding, so the card drops out at once.
import { daysAfter } from '../metrics/joins.mjs'
import { defectIndex, findingVerdict } from '../metrics/runDetection.mjs'
import { askDue, isAskableFinding, isUnfiled, ownerDecides } from '../metrics/findingRoutes.mjs'

export const UNFILED_KIND = 'finding-unfiled'

const needsAnswer = (asOf, defects) => (r) =>
  isAskableFinding(r) && isUnfiled(r) && findingVerdict(r, defects).verdict === null && daysAfter(askDue(r), asOf) >= 0

const runSays = (r) => (ownerDecides(r) ? `the run says: ${r.facts.filing.text || 'owner decides'}` : 'no filing decision recorded')
const detail = (r) => [
  `"${r.facts.title ?? '—'}"`, `Run ${r.facts.run ?? '—'} on ${r.date}`, `${r.facts.issueKind ?? 'reported'} issue`,
  `severity ${r.facts.severity ?? '—'}`, runSays(r),
].join(' · ')

const card = (r) => ({
  kind: UNFILED_KIND, rowId: r.id, title: `${r.facts.feature ?? '—'} · ${r.facts.issueId ?? r.facts.findingId ?? r.id}`,
  question: 'The run did not file this issue. Is it real?', detail: detail(r),
  answers: [{ id: 'real', label: 'Real' }, { id: 'not-real', label: 'Not real' }],
})

export const unfiledItems = (rows, asOf) => (asOf ? rows.filter(needsAnswer(asOf, defectIndex(rows))).map(card) : [])

export const UNFILED_ANSWERS = Object.freeze({
  [UNFILED_KIND]: { real: () => [{ field: 'verdict', to: 'real' }], 'not-real': () => [{ field: 'verdict', to: 'not-real' }] },
})
