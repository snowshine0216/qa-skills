// The scheduled sessions' model and tool allow-lists (ADR 0054, SPEC-scheduler "Headless sessions"). Pure.
// profile.schedule.model: the pinned model id passed as --model (never detected, never defaulted).
// profile.schedule.tools: { review: [...], hand: [...], file: [...], fix: [...] }: Claude Code permission rules passed as
// --allowedTools to session A (review: run → judge/synth → resume → handed-off), session B (hand
// check), session C (file: the approved tickets, SPEC-actions F4) and session D (fix: one approved script fix,
// SPEC-actions F5). The sessions run with --permission-mode dontAsk, so anything outside the list is denied,
// for the subagents too (they inherit the session's permission mode and rules).
// `{dataRoot}` in a rule expands to the absolute data root, so `Edit(/{dataRoot}/…)` becomes the
// `Edit(//abs/…)` absolute-path rule (Edit rules cover Write; a `Write(path)` rule never matches).
// Rules a profile may not hold: an unrestricted `Bash`, and any Bash rule that starts an agent CLI
// (top of the tree only: no script or tool of the session may start another agent session).

export const SESSIONS = Object.freeze({ A: 'review', B: 'hand', C: 'file', D: 'fix' })
const SESSION_KEYS = Object.freeze(Object.values(SESSIONS))
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const RULE = /^[A-Z][A-Za-z]*(\(.+\))?$/
const AGENT_CLI = /^Bash\(\s*(claude|codex|grok|copilot)\b/

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const check = (ok, path, message) => (ok ? [] : [`${path}: ${message}`])

const ruleErrors = (rule, path) => {
  if (typeof rule !== 'string' || !RULE.test(rule)) return [`${path}: must be a permission rule like Read or Bash(<command> *)`]
  if (rule === 'Bash') return [`${path}: an unrestricted Bash is not allowed; name the command pattern`]
  return check(!AGENT_CLI.test(rule), path, 'may not start an agent CLI (ADR 0054: top of the tree only)')
}

const listErrors = (list, path) => {
  if (!Array.isArray(list) || list.length === 0) return [`${path}: must be a non-empty array of permission rules`]
  return [
    ...list.flatMap((rule, i) => ruleErrors(rule, `${path}[${i}]`)),
    ...check(new Set(list).size === list.length, path, 'must not repeat a rule'),
  ]
}

const toolsErrors = (tools) => {
  if (!isObject(tools)) return [`schedule.tools: must be { ${SESSION_KEYS.join(', ')} }`]
  return [
    ...SESSION_KEYS.flatMap((k) => listErrors(tools[k], `schedule.tools.${k}`)),
    ...Object.keys(tools).filter((k) => !SESSION_KEYS.includes(k)).map((k) => `schedule.tools.${k}: unknown session (${SESSION_KEYS.join(', ')})`),
  ]
}

/** Errors of profile.schedule.model and profile.schedule.tools. */
export const sessionConfigErrors = (schedule) => [
  ...check(typeof schedule?.model === 'string' && MODEL.test(schedule.model), 'schedule.model', 'must be the pinned model id'),
  ...toolsErrors(schedule?.tools),
]

const expand = (rule, vars) => Object.entries(vars).reduce((r, [key, value]) => r.replaceAll(`{${key}}`, value), rule)

/**
 * The --allowedTools rules of a session ('A' | 'B' | 'C' | 'D') with {dataRoot} expanded, and for session D its own
 * case's {runDir}, {worktree} and {fixDir} (SPEC-actions "Clarified in F5": its Edit rules name one worktree).
 */
export const sessionTools = (profile, session, dataRoot, vars = {}) =>
  profile.schedule.tools[SESSIONS[session]].map((rule) => expand(rule, { ...vars, dataRoot }))

// The deny rules of the writing sessions C and D (security audit C), in code so no profile can drop them; deny wins
// over allow in Claude Code. Absolute patterns (//…); `//**/x` matches x at any depth.
const DENIED = Object.freeze([
  'Bash', 'WebFetch', 'WebSearch',
  'Read(//**/.env*)', 'Edit(//**/.env*)',
  'Read(/{dataRoot}/output/automation-review/**/hand/secrets/**)', 'Edit(/{dataRoot}/output/automation-review/**/hand/secrets/**)',
  'Read(/{dataRoot}/output/automation-review/fix-worktrees/**/node_modules/**)', 'Edit(/{dataRoot}/output/automation-review/fix-worktrees/**/node_modules/**)',
  'Edit(//**/.git)', 'Edit(//**/.git/**)',
  'Edit(//**/package.json)', 'Edit(//**/package-lock.json)', 'Read(//**/.npmrc)', 'Edit(//**/.npmrc)', 'Edit(//**/wdio*.conf.*)',
  'Edit(/{dataRoot}/output/automation-review/fix-worktrees/**/tests/wdio/scripts/**)',
])

// Session B (security audit H1): its profile allows Read and Edit of hand/**, so hand/secrets (the passwords, the
// setup file pins, the created-app ids) is denied to its file tools. hand-login.sh and hand-setup.sh read it
// themselves (deny rules do not reach a script's own file reads). B keeps Bash for its allowlisted commands.
const DENIED_B = Object.freeze([
  'Read(/{dataRoot}/output/automation-review/**/hand/secrets/**)', 'Edit(/{dataRoot}/output/automation-review/**/hand/secrets/**)',
])

const DENY_OF = Object.freeze({ B: DENIED_B, C: DENIED, D: DENIED })

/** The --disallowedTools rules of a session: B the hand/secrets denials, C and D DENIED, A none. */
export const sessionDenyRules = (session, dataRoot) => (DENY_OF[session] ?? []).map((rule) => expand(rule, { dataRoot }))
