// The `owner` verb (auto-mode A5): who an auto-mode comment greets and mentions. Read-only.
// The QA Owner field is found by name in the issue's expand=names map, never by a hardcoded id; an
// empty QA Owner falls back to the assignee, else none (no mention, with a warning).
//   deps: env   fetchIssueWithNames(key, env) -> the issue JSON with `names` (jiraIo.mjs)
// Exit: 0 printed (none included), 1 usage, 3 Jira failure (cli.mjs).
import { isIssueKey } from './runDir.mjs'

export const QA_OWNER_FIELD_NAME = 'QA Owner'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The issue's names map (field id → name) → the QA Owner field id, or null. Pure. */
export const qaOwnerFieldId = (names) =>
  (isObject(names) ? Object.keys(names).find((id) => names[id] === QA_OWNER_FIELD_NAME) ?? null : null)

// The email is kept only when Jira shows it (it usually hides it); notify-owners mentions only then (V4.4).
const emailOf = (value) => (typeof value.emailAddress === 'string' && value.emailAddress !== '' ? { email: value.emailAddress } : {})

const userOf = (value) => (isObject(value) && typeof value.accountId === 'string' && value.accountId !== ''
  ? { accountId: value.accountId, displayName: value.displayName || value.accountId, ...emailOf(value) } : null)

const NONE = Object.freeze({ accountId: null, displayName: null, source: 'none' })

/** A raw issue (expand=names) → { accountId, displayName, email? , source: qa-owner|assignee|none }. Pure. */
export const pickOwner = (issue) => {
  const fieldId = qaOwnerFieldId(issue?.names)
  const qa = fieldId ? userOf(issue?.fields?.[fieldId]) : null
  if (qa) return { ...qa, source: 'qa-owner' }
  const assignee = userOf(issue?.fields?.assignee)
  return assignee ? { ...assignee, source: 'assignee' } : { ...NONE }
}

const SOURCE_LABEL = Object.freeze({ 'qa-owner': 'QA Owner', assignee: 'assignee' })

const renderOwner = (o) => (o.source === 'none' ? 'none\n' : `${o.displayName} (${o.accountId}) from ${SOURCE_LABEL[o.source]}\n`)

const noneWarning = (key) => `defect-verify warning: ${key} has no QA Owner or assignee; the comment gets no mention\n`

export const runOwner = async (args, deps) => {
  const key = args.find((a) => !a.startsWith('--'))
  if (!isIssueKey(key)) return { code: 1, stdout: '', stderr: `owner needs an issue key like BCIN-123, got ${JSON.stringify(key ?? '')}\n` }
  const owner = pickOwner(await deps.fetchIssueWithNames(key, deps.env))
  const stdout = args.includes('--json') ? JSON.stringify(owner) + '\n' : renderOwner(owner)
  return { code: 0, stdout, stderr: owner.source === 'none' ? noneWarning(key) : '' }
}
