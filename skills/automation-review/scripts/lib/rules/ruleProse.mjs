// The prose of a rule decision, pure. Always the note. A POSSIBLE PROD decision (R-HAND,
// R-DUP: already checked by hand) also carries the Jira STR the contract asks for
// (lib/qa-review/prose.mjs): "Open <open URL or its UNRESOLVED marker> as {{login}}", the spec
// actions numbered, then "<n>. Expect <expected>". The login stays the token; the renderer fills it.
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { LOGIN_TOKEN } from '../render/login.mjs'

const actionsOf = (kase) => (isResolved(kase.actions) && Array.isArray(kase.actions.value) ? kase.actions.value : [])
const expectedOf = (kase) => (isResolved(kase.expected) ? String(kase.expected.value) : 'UNRESOLVED — need the expected result')

/** The STR steps for a case with an open URL field, else [] (the contract checks none then). */
export const strSteps = (kase) => {
  if (kase.openUrl == null || typeof kase.openUrl !== 'object') return []
  const actions = actionsOf(kase).map((a, i) => `${i + 1}. ${a}`)
  return [`Open ${display(kase.openUrl)} as ${LOGIN_TOKEN}`, ...actions, `${actions.length + 1}. Expect ${expectedOf(kase)}`]
}

/** Case prose for a rule decision of class `cls`. */
export const ruleProse = (kase, cls, notes, ruleId) => ({
  notes, steps: cls === 'POSSIBLE PROD' ? strSteps(kase) : [], expect: '', actual: '', authoredBy: `rule:${ruleId}`,
})
