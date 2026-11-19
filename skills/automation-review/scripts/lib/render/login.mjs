// The {{login}} token (SPEC-judgment "No secret ever enters a prompt"). Pure. The judge writes
// the login as `{{login}}`; the renderer fills `user / password` from the case account, in
// the page only (the case files and review-summary.json keep the token / never carry prose).
// Escaping happens where the text is placed (esc / proseHtml). A {{…}} left in the page fails
// the self-check.
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'

export const LOGIN_TOKEN = '{{login}}'

/** The password as the Login row shows it: `empty` when blank. */
export const passwordText = (field) => {
  if (!isResolved(field)) return display(field)
  return field.value === '' ? 'empty' : String(field.value)
}

export const loginText = (account) => `${display(account.user)} / ${passwordText(account.password)}`

export const fillLogin = (text, account) => (typeof text === 'string' ? text.replaceAll(LOGIN_TOKEN, loginText(account)) : text)

const PROSE_TEXT = Object.freeze(['title', 'notes', 'expect', 'actual'])

const filledProse = (prose, account) => ({
  ...prose,
  ...Object.fromEntries(PROSE_TEXT.filter((k) => k in prose).map((k) => [k, fillLogin(prose[k], account)])),
  steps: Array.isArray(prose.steps) ? prose.steps.map((s) => fillLogin(s, account)) : prose.steps,
})

/** A copy of the case with the token filled in its prose and decision doubt (for the page). */
export const withLoginFilled = (kase) => {
  const prose = kase.prose ? filledProse(kase.prose, kase.account) : kase.prose
  const decision = kase.decision?.doubt ? { ...kase.decision, doubt: fillLogin(kase.decision.doubt, kase.account) } : kase.decision
  return { ...kase, prose, decision }
}
