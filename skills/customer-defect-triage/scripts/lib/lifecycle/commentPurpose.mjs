import { adfToText } from '../../../../../lib/jira/adf.mjs'

// Only explicit non-progress clauses are excluded. A mixed acknowledgement with
// another substantive clause retains the existing human/QE progress policy.
const NON_PROGRESS = [
  /^(?:ack(?:nowledged)?|noted|thanks?(?: you)?|thank you|received|understood|ok(?:ay)?)[.!]*$/i,
  /^(?:(?:we are |i am |still )?waiting(?: for (?:an? )?(?:update|response|reply))?|still pending)$/i,
  /^(?:no (?:new )?(?:progress|updates?|change)|(?:nothing|no news) (?:new|to report)|status unchanged)(?: yet)?$/i,
  /^(?:(?:cosmetic|formatting|typo|spelling)(?:[- ]only)?(?: update| change| correction| fix)?(?: only)?|(?:fixed|corrected) (?:a )?(?:typo|spelling|formatting)(?: in (?:the )?(?:title|summary|comment))?)$/i,
]

export const isExplicitNonProgressComment = (comment) => {
  const text = comment.bodyText ?? comment.excerpt ?? adfToText(comment.body)
  const clauses = String(text ?? '').split(/[.;,!\n]+/).map(clause => clause.trim()).filter(Boolean)
  return clauses.length > 0 && clauses.every(clause => NON_PROGRESS.some(pattern => pattern.test(clause)))
}
