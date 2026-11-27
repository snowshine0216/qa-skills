// The plan's open-questions count for a plan_round record (owner decision Q3) — PURE.
// One open question is one top-level list item (`1.`, `1)`, `-`, `*`, `+` at column 0) under
// `## Open questions`; wrapped and nested lines belong to their item. A `None…` item is the explicit
// empty marker, and an item marked `**Answered` is not open. Prose lines are not questions.
// No section, or no plan text → null: a count is never guessed.
import { sectionLines } from '../briefing/markdownSection.mjs'

const ITEM = /^(?:\d+[.)]|[-*+])\s+(.*)$/
const NONE_MARKER = /^[*_\s]*none\b/i
const ANSWERED_MARKER = /\*\*answered\b/i

const isOpenItem = (body) => !NONE_MARKER.test(body) && !ANSWERED_MARKER.test(body)

/** test-plan.md text → number of open questions, or null when the plan has no open-questions section. */
export const openQuestionCount = (planText) => {
  if (typeof planText !== 'string') return null
  const lines = sectionLines(planText, '## Open questions')
  if (lines === null) return null
  return lines
    .map((line) => line.match(ITEM)?.[1])
    .filter((body) => body !== undefined && isOpenItem(body))
    .length
}
