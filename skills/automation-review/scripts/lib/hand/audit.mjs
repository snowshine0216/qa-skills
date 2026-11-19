// Scope audit (SPEC-hand-check "Validation"), pure: every entry of the agent's own action log must
// be one of the packet's allowedActions or a step needing permission that an `Approval` with
// for: hand-action covers (`approvedSteps`, computed when the manifest was written). The action
// text is matched exactly (blanks around it ignored); the step number the agent claims proves
// nothing. Honest limit: this audits a log, it cannot stop a click — a violation voids the verdict.

const norm = (s) => String(s ?? '').trim()

/** The action texts the check may perform. */
export const permittedActions = ({ allowedActions, needsPermission, approvedSteps }) => new Set([
  ...allowedActions.map(norm),
  ...needsPermission.filter((n) => approvedSteps.includes(n.step)).map((n) => norm(n.action)),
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
