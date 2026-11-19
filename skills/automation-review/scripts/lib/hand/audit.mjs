// Scope audit (SPEC-hand-check "Validation"), pure: every entry of the agent's own action log must
// be an action of the script's Actions list. Owner decision C (2026-11-19): every scripted action
// is in scope, the data-changing ones (`needsPermission`) included, with or without a hand-action
// approval (`approvedSteps` is still accepted and recorded, it widens nothing). The action text is
// matched exactly (blanks around it ignored); the step number the agent claims proves nothing.
// Honest limit: this audits a log, it cannot stop a click — a violation voids the verdict.

const norm = (s) => String(s ?? '').trim()

/** The action texts the check may perform: every action of the script. */
export const permittedActions = ({ allowedActions, needsPermission }) => new Set([
  ...allowedActions.map(norm),
  ...needsPermission.map((n) => norm(n.action)),
])

/**
 * @param {{ step, action, target }[]|undefined} actionsPerformed
 * @param {{ allowedActions: string[], needsPermission: { step, action }[], approvedSteps: number[] }} audit
 * @returns {{ ok: boolean, violations: object[] }}
 */
export const auditActions = (actionsPerformed, audit) => {
  const permitted = permittedActions(audit)
  const list = Array.isArray(actionsPerformed) ? actionsPerformed : []
  const violations = list.filter((e) => !permitted.has(norm(e?.action)))
  return { ok: violations.length === 0, violations }
}
