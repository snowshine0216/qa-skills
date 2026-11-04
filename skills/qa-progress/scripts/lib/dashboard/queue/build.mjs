import { attributionItems, attributionNote, candidateItems, prItems, prNote } from './answers.mjs'
import { conflictItems, staleCorrectionItems, untimedItems } from './records.mjs'
import { targetItems } from './targets.mjs'

// M4: "Needs your confirmation" — one list built only from what the calendar body already knows.
// Each row carries exactly one action: confirm, correct, target (set target) or trace (open trace).
const GROUPS = [
  { kind: 'untimed', label: 'Untimed records', items: untimedItems },
  { kind: 'label-conflict', label: 'Label and comment disagree', items: conflictItems },
  { kind: 'pr-confirmation', label: 'Merged PRs awaiting your confirmation', items: prItems, note: prNote },
  { kind: 'candidate-verdict', label: 'Candidates awaiting a verdict', items: candidateItems },
  { kind: 'attribution-answer', label: 'Issues awaiting an AI-label answer', items: attributionItems, note: attributionNote },
  { kind: 'unset-target', label: 'Targets not set', items: targetItems },
  { kind: 'stale-correction', label: 'Corrections whose source value changed', items: staleCorrectionItems },
]

function groupOf(definition, body) {
  const items = definition.items(body)
  return { kind: definition.kind, label: definition.label, count: items.length, items,
    ...(definition.note && items.length && definition.note(body) ? { note: definition.note(body) } : {}) }
}

export function confirmationQueue(body) {
  const groups = GROUPS.map(definition => groupOf(definition, body)).filter(group => group.count > 0)
  return { schema: 'qa-progress-confirmation-queue/v1', total: groups.reduce((sum, group) => sum + group.count, 0), groups }
}
