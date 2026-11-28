// The scheduled sessions' model and tool allow-lists (ADR 0054, SPEC-scheduler "Headless sessions"). Pure.
// profile.schedule.model: the pinned model id passed as --model (never detected, never defaulted).
// profile.schedule.tools: { review: [...], hand: [...], file: [...], fix: [...] }: Claude Code permission rules passed as
// --allowedTools to session A (review: run → judge/synth → resume → handed-off), session B (hand
// check), session C (file: the approved tickets, SPEC-actions F4) and session D (fix: one approved script fix,
// SPEC-actions F5). The sessions run with --permission-mode dontAsk, so anything outside the list is denied,
// for the subagents too (they inherit the session's permission mode and rules).
// `{dataRoot}` in a rule expands to the absolute data root, so `Edit(/{dataRoot}/…)` becomes the
// `Edit(//abs/…)` absolute-path rule (Edit rules cover Write; a `Write(path)` rule never matches).
// Rules a profile may not hold: an unrestricted `Bash`, any Bash rule that starts an agent CLI
// (top of the tree only: no script or tool of the session may start another agent session), and a placeholder
// the session does not fill (`{dataRoot}` everywhere; `{runDir}`, `{worktree}`, `{fixDir}` in fix only; Checkpoint F R2).

export const SESSIONS = Object.freeze({ A: 'review', B: 'hand', C: 'file', D: 'fix' })
// Each session's --effort (the model routing rule): A and B only orchestrate (their judge / synth / hand subagents
// pin their own effort), C writes the Jira ticket itself (jira-handoff: medium), D writes the approved locator /
// interaction fix itself (high).
export const SESSION_EFFORT = Object.freeze({ A: 'medium', B: 'medium', C: 'medium', D: 'high' })
const SESSION_KEYS = Object.freeze(Object.values(SESSIONS))
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const RULE = /^[A-Z][A-Za-z]*(\(.+\))?$/
const AGENT_CLI = /^Bash\(\s*(claude|codex|grok|copilot)\b/
const PLACEHOLDER = /\{([A-Za-z]+)\}/g
const PLACEHOLDERS = Object.freeze({ review: ['dataRoot'], hand: ['dataRoot'], file: ['dataRoot'], fix: ['dataRoot', 'runDir', 'worktree', 'fixDir'] })

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const check = (ok, path, message) => (ok ? [] : [`${path}: ${message}`])
const braced = (names) => names.map((p) => `{${p}}`).join(', ')
const placeholdersOf = (rule) => [...rule.matchAll(PLACEHOLDER)].map((m) => m[1])
const foreignPlaceholders = (rule, key) => placeholdersOf(rule).filter((p) => !PLACEHOLDERS[key].includes(p))

const ruleErrors = (rule, path, key) => {
  if (typeof rule !== 'string' || !RULE.test(rule)) return [`${path}: must be a permission rule like Read or Bash(<command> *)`]
  if (rule === 'Bash') return [`${path}: an unrestricted Bash is not allowed; name the command pattern`]
  const foreign = foreignPlaceholders(rule, key)
  if (foreign.length > 0) return [`${path}: placeholder ${braced(foreign)} is not filled for ${key} (only ${braced(PLACEHOLDERS[key])})`]
  return check(!AGENT_CLI.test(rule), path, 'may not start an agent CLI (ADR 0054: top of the tree only)')
}

const listErrors = (list, path, key) => {
  if (!Array.isArray(list) || list.length === 0) return [`${path}: must be a non-empty array of permission rules`]
  return [
    ...list.flatMap((rule, i) => ruleErrors(rule, `${path}[${i}]`, key)),
    ...check(new Set(list).size === list.length, path, 'must not repeat a rule'),
  ]
}

const toolsErrors = (tools) => {
  if (!isObject(tools)) return [`schedule.tools: must be { ${SESSION_KEYS.join(', ')} }`]
  return [
    ...SESSION_KEYS.flatMap((k) => listErrors(tools[k], `schedule.tools.${k}`, k)),
    ...Object.keys(tools).filter((k) => !SESSION_KEYS.includes(k)).map((k) => `schedule.tools.${k}: unknown session (${SESSION_KEYS.join(', ')})`),
  ]
}

/** Errors of profile.schedule.model and profile.schedule.tools. */
export const sessionConfigErrors = (schedule) => [
  ...check(typeof schedule?.model === 'string' && MODEL.test(schedule.model), 'schedule.model', 'must be the pinned model id'),
  ...toolsErrors(schedule?.tools),
]

const expand = (rule, vars) => Object.entries(vars).reduce((r, [key, value]) => r.replaceAll(`{${key}}`, value), rule)

// Every placeholder of the rule must be one of the session's and have a value: never the text "undefined".
const expandChecked = (rule, vars, key) => {
  const missing = placeholdersOf(rule).filter((p) => !PLACEHOLDERS[key].includes(p) || typeof vars[p] !== 'string' || vars[p] === '')
  if (missing.length > 0) throw new Error(`schedule.tools.${key}: ${rule}: placeholder ${braced(missing)} has no value in this session`)
  return expand(rule, vars)
}

/**
 * The --allowedTools rules of a session ('A' | 'B' | 'C' | 'D') with {dataRoot} expanded, and for session D its own
 * case's {runDir}, {worktree} and {fixDir} (SPEC-actions "Clarified in F5": its Edit rules name one worktree).
 * Throws on a placeholder the session does not fill.
 */
export const sessionTools = (profile, session, dataRoot, vars = {}) => {
  const key = SESSIONS[session]
  return profile.schedule.tools[key].map((rule) => expandChecked(rule, { ...vars, dataRoot }, key))
}

// The deny rules of every session (Checkpoint F R2), in code so no profile can drop them; deny wins over allow in
// Claude Code. Absolute patterns (//…); `//**/x` matches x at any depth; `~/` is the home folder. They bind the Read /
// Edit tools (and Grep / Glob), not the processes a Bash rule starts: session B's hand-login.sh / hand-setup.sh read
// hand/secrets themselves, and the hand agent only passes the path (it never Reads it).
const BASE_DENIED = Object.freeze([
  'Read(//**/.env*)', 'Edit(//**/.env*)',
  'Read(/{dataRoot}/output/automation-review/**/hand/secrets/**)', 'Edit(/{dataRoot}/output/automation-review/**/hand/secrets/**)',
  'Read(//**/.npmrc)', 'Edit(//**/.npmrc)', 'Read(~/.config/gh/**)', 'Edit(~/.config/gh/**)', 'Read(~/.ssh/**)', 'Edit(~/.ssh/**)',
])

// The writing sessions C and D (security audit C) add: no shell or web, no case files or qa-test markdown (they hold
// passwords; R2), no node_modules, .git, package files, wdio config or scripts.
const WRITER_DENIED = Object.freeze([
  'Bash', 'WebFetch', 'WebSearch',
  ...BASE_DENIED,
  'Read(/{dataRoot}/output/automation-review/*/*/cases/**)', 'Edit(/{dataRoot}/output/automation-review/*/*/cases/**)',
  'Read(/{dataRoot}/output/automation-review/*/*/handoff/qa-test/*.md)', 'Edit(/{dataRoot}/output/automation-review/*/*/handoff/qa-test/*.md)',
  'Read(/{dataRoot}/output/automation-review/fix-worktrees/**/node_modules/**)', 'Edit(/{dataRoot}/output/automation-review/fix-worktrees/**/node_modules/**)',
  'Edit(//**/.git)', 'Edit(//**/.git/**)',
  'Edit(//**/package.json)', 'Edit(//**/package-lock.json)', 'Edit(//**/wdio*.conf.*)',
  'Edit(/{dataRoot}/output/automation-review/fix-worktrees/**/tests/wdio/scripts/**)',
])

/** The --disallowedTools rules of a session: C and D get WRITER_DENIED, A and B BASE_DENIED. */
export const sessionDenyRules = (session, dataRoot) =>
  (['C', 'D'].includes(session) ? WRITER_DENIED : BASE_DENIED).map((rule) => expand(rule, { dataRoot }))
