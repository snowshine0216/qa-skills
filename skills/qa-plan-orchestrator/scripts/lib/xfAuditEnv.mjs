// Pure env helpers for QPO Phase 4.5 (XF Audit). See ADR-0004 + docs/2026-05-21-xf-augmentation.
// Kept in a sibling module (not in runtimeEnv.mjs) to honor CLAUDE.md file-size soft target.

const TRUTHY_VALUES = new Set(['true', '1'])

/**
 * AC-ENV-1: Is Phase 4.5 (XF Audit) enabled via env flag?
 * Default: false (Stage A — opt-in). Stage D will flip the default via a one-line edit here.
 *
 * @param {Record<string, string | undefined>} env  — defaults to process.env
 * @returns {boolean}
 */
export function isXfAuditEnabled(env = process.env) {
  const raw = env.FQPO_XF_AUDIT_ENABLED
  if (raw == null) return false
  return TRUTHY_VALUES.has(String(raw).toLowerCase())
}

/**
 * AC-ENV-2: Was Phase 4.5 explicitly disabled for this invocation via the
 * --no-xf-audit CLI flag? The bash run.sh sets FQPO_XF_AUDIT_DISABLED_BY_CLI=true
 * when --no-xf-audit is parsed.
 *
 * @param {Record<string, string | undefined>} env  — defaults to process.env
 * @returns {boolean}
 */
export function isXfAuditDisabledByCli(env = process.env) {
  const raw = env.FQPO_XF_AUDIT_DISABLED_BY_CLI
  if (raw == null) return false
  return TRUTHY_VALUES.has(String(raw).toLowerCase())
}
