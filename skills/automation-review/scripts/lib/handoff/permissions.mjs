// Allowed actions (SPEC-handoff "Packets"), pure: classify a case's spec action list (the it
// block's calls, adapters/wdio-jenkins/resolve/actions.mjs) with the rule pack's reviewed
// `handoff.permissionPatterns`. A call whose page-object method name or a literal label matches
// a pattern (case-insensitive) is recorded in `needsPermission` (it changes data); every other call
// is in `allowedActions`. Owner decision C (2026-11-19): the split is information, not a gate —
// the hand check may perform every scripted action. Steps are 1-based positions in the action
// list. Without patterns every action is flagged (fail closed). An unresolved action list stays explicit.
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
