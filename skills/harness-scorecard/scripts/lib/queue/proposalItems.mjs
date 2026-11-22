// "Why was this fix only a proposal?" cards (SPEC-verify-areview-cost §4.3, D7). Pure. Every
// automation-review fix that ended proposal-only (left out of fix.success) asks the owner for the
// reason. The free text is the reason of one correction (field facts.proposalReasonGiven, to true) in
// corrections.jsonl, like an escape answer's reason: the card drops out once the field is set, and
// metrics/fix.mjs proposalReason reads the text back for the episode and the "proposal only" count.
import { PROPOSAL_REASON_FIELD, fixRows, isProposalOnly } from '../metrics/fix.mjs'

export const PROPOSAL_KIND = 'fix-proposal'
const SAVE = 'save-reason'

const proposalsText = (row) => {
  const list = Array.isArray(row.facts.proposals) ? row.facts.proposals : []
  return list.length ? `proposals: ${list.map((p) => p.summary).join('; ')}` : 'no proposal recorded'
}

const card = (row) => ({
  kind: PROPOSAL_KIND, rowId: row.id, title: `${row.facts.tc} · proposal only`,
  question: 'Why was this fix only a proposal?',
  detail: [`automation-review fix started ${row.date}`, row.job ?? 'no job', proposalsText(row)].join(' · '),
  answers: [{ id: SAVE, label: 'Save reason' }],
})

const unanswered = (row) => row.facts.proposalReasonGiven !== true

export const proposalItems = (rows) => fixRows(rows).filter(isProposalOnly).filter(unanswered).map(card)

export const PROPOSAL_ANSWERS = Object.freeze({
  [PROPOSAL_KIND]: { [SAVE]: () => [{ field: PROPOSAL_REASON_FIELD, to: true }] },
})
