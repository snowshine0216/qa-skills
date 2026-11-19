// Allowed actions (SPEC-handoff "Packets"), pure: classify a case's spec action list (the it
// block's calls, adapters/wdio-jenkins/resolve/actions.mjs) with the rule pack's reviewed
// `handoff.permissionPatterns`. A call whose page-object method name or a literal label matches
// a pattern (case-insensitive) needs the owner's permission; every other call is allowed.
// Steps are 1-based positions in the action list. Without patterns the classifier fails closed:
// every action needs permission. An unresolved action list stays explicit.
import { isResolved } from '../../../../../lib/qa-review/index.mjs'

const METHOD = /([A-Za-z_$][\w$]*)\s*\(/g
const LITERAL = /'([^']*)'|"([^"]*)"|`([^`]*)`/g

/** Method names called in the action text, then its string literals. */
export const actionTokens = (text) => {
  const s = String(text)
  const methods = [...s.matchAll(METHOD)].map((m) => m[1])
  const literals = [...s.matchAll(LITERAL)].map((m) => m[1] ?? m[2] ?? m[3]).filter((v) => v !== '')
  return [...methods, ...literals]
}

const compile = (patterns) => (Array.isArray(patterns) && patterns.length > 0 ? patterns.map((p) => new RegExp(p, 'i')) : null)

const needsPermission = (regexes) => (text) => regexes === null || actionTokens(text).some((t) => regexes.some((r) => r.test(t)))

/**
 * A prose step (judge-written text, Checkpoint D): needs permission when any pattern matches
 * anywhere in the text (case-insensitive); without patterns every step does (fail closed).
 */
export const textNeedsPermission = (text, patterns) => {
  const regexes = compile(patterns)
  return regexes === null || regexes.some((r) => r.test(String(text)))
}

/**
 * @param {object} actions the case's `actions` Field<string[]>
 * @param {string[]|undefined} patterns the pack's handoff.permissionPatterns
 * @returns {{ allowedActions: string[], needsPermission: { step, action }[], unresolved: string|null }}
 */
export const classifyActions = (actions, patterns) => {
  if (!isResolved(actions) || !Array.isArray(actions.value)) {
    return { allowedActions: [], needsPermission: [], unresolved: actions?.unresolved ?? 'actions not resolved' }
  }
  const flagged = needsPermission(compile(patterns))
  const steps = actions.value.map((action, i) => ({ step: i + 1, action, flagged: flagged(action) }))
  return {
    allowedActions: steps.filter((s) => !s.flagged).map((s) => s.action),
    needsPermission: steps.filter((s) => s.flagged).map(({ step, action }) => ({ step, action })),
    unresolved: null,
  }
}
