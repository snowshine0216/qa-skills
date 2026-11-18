// Prose rules for one judge result (SPEC-review-contract "Prose", the agent's STR rules). Pure.
//   - POSSIBLE PROD (the class AFTER the guardrails, so a call G2 turns into POSSIBLE PROD
//     needs the STR too): steps[0] = `Open <open URL or UNRESOLVED marker>` with the login
//     token, and an `Expect ` step
//   - the login only as the {{login}} token: no "<account user> / …", no other {{…}} token
//   - no angle-bracket placeholder in any string of the result
//   - a GUID in a step must be one present in the case
import { PLACEHOLDER_PATTERN, display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { stringLeaves } from '../../../../../lib/qa-review/walk.mjs'
import { guard } from '../rules/guard.mjs'
import { isObject, safeText } from './resultRules.mjs'

export const LOGIN_TOKEN = '{{login}}'
const EXPECT_STEP = /^(?:\d+\.\s+)?Expect /
const TOKEN = /\{\{[\s\S]*?\}\}/g
const GUID_IN_TEXT = /\b[0-9A-F]{32}\b/gi
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const afterGuard = (cls, ruling) => (ruling.guardrails.length > 0 && cls === 'POSSIBLE PROD'
  ? ` (the call ends as POSSIBLE PROD after ${ruling.guardrails.at(-1).id})` : '')

const strErrors = (r, kase, ruling) => {
  if (ruling.class !== 'POSSIBLE PROD' || !Array.isArray(r.prose?.steps)) return []
  const why = afterGuard(ruling.class, ruling)
  const opener = `Open ${display(kase.openUrl ?? { unresolved: 'no open URL in the case' })}`
  const first = typeof r.prose.steps[0] === 'string' ? r.prose.steps[0] : ''
  return [
    ...(first.startsWith(opener) ? [] : [`prose.steps[0]: a POSSIBLE PROD STR must start with "${safeText(opener, 2000)}"${why}`]),
    ...(first.startsWith(opener) && !first.includes(LOGIN_TOKEN) ? ['prose.steps[0]: must write the login as the double-brace login token'] : []),
    ...(r.prose.steps.some((s) => EXPECT_STEP.test(s)) ? [] : [`prose.steps: a POSSIBLE PROD STR needs an "Expect " step${why}`]),
  ]
}

const credentialErrors = (leaves, kase) => {
  const user = isResolved(kase.account?.user) ? String(kase.account.user.value) : ''
  if (user.length < 2) return []
  // Credential phrasing only ("as app / pw", "log in as app/pw", "Login: app / pw"): a bare username
  // is too common a word (user "app" appears in every Library URL and in "no app/ URL template").
  const lead = '(?:\\bas|\\blog\\s*-?\\s*in(?:\\s+as)?|\\buser(?:name)?|\\baccount|\\bcredentials?)\\s*:?\\s*'
  const written = new RegExp(`${lead}${escapeRegExp(user)}\\s*/\\s*\\S`, 'i')
  return leaves.filter((l) => written.test(l.value)).map((l) => `${l.path}: writes a credential (${safeText(user)} / …); use the login token`)
}

const tokenErrors = (leaves) => leaves.flatMap((l) => (l.value.match(TOKEN) ?? [])
  .filter((t) => t !== LOGIN_TOKEN)
  .map((t) => `${l.path}: unknown token "${safeText(t)}"; only the login token is allowed`))

const placeholderErrors = (leaves) => leaves
  .filter((l) => PLACEHOLDER_PATTERN.test(l.value))
  .map((l) => `${l.path}: contains an angle-bracket placeholder "${safeText(PLACEHOLDER_PATTERN.exec(l.value)[0])}"`)

// GUIDs the judge may quote: anywhere in its frozen input (cases, evidence context, history). Quoting
// evidence (a DiagTrace URL) is not inventing a GUID; a GUID found nowhere in the input is.
export const inputGuids = (input) => new Set((JSON.stringify(input).match(GUID_IN_TEXT) ?? []).map((g) => g.toUpperCase()))

const guidErrors = (r, known) => {
  if (!Array.isArray(r.prose?.steps)) return []
  return r.prose.steps.flatMap((s, i) => (typeof s === 'string' ? s.match(GUID_IN_TEXT) ?? [] : [])
    .filter((g) => !known.has(g.toUpperCase()))
    .map((g) => `prose.steps[${i}]: GUID ${g} is not in the judge input`))
}

const resultLeaves = (r) => stringLeaves(Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'caseId')))

/**
 * @param r one judge result whose class is an allowed class
 * @param {{ kase, prior, imageRoles: string[] }} ctx kase = the public case from the frozen input
 */
export const proseErrors = (r, { kase, prior = null, imageRoles = [], knownGuids = null }) => {
  const ruling = guard({ result: r, prior, signals: (kase.signals ?? []).map((s) => s.id), imageRoles })
  const leaves = isObject(r) ? resultLeaves(r) : []
  return [
    ...strErrors(r, kase, ruling),
    ...credentialErrors(leaves, kase),
    ...tokenErrors(leaves),
    ...placeholderErrors(leaves),
    ...guidErrors(r, knownGuids ?? inputGuids({ kase })),
  ]
}
