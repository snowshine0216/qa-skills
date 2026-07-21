// Pure env helpers for QPO Phase 4.5 (XF Audit). See ADR-0004 + docs/2026-05-21-xf-augmentation.
// Kept in a sibling module (not in runtimeEnv.mjs) to honor CLAUDE.md file-size soft target.

const TRUTHY_VALUES = new Set(['true', '1'])
const FALSY_VALUES = new Set(['false', '0'])

/**
 * AC-ENV-1: Is Phase 4.5 (XF Audit) enabled via env flag?
 * Default: true (Stage D — default-on). Set FQPO_XF_AUDIT_ENABLED=false or =0 to opt-out.
 *
 * @param {Record<string, string | undefined>} env  — defaults to process.env
 * @returns {boolean}
 */
export function isXfAuditEnabled(env = process.env) {
  const raw = env.FQPO_XF_AUDIT_ENABLED
  if (raw == null) return true
  const v = String(raw).toLowerCase()
  if (TRUTHY_VALUES.has(v)) return true
  // false / 0 → explicitly disabled. Any other value → disabled (conservative).
  return false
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

/**
 * AC-ENV-3 / AC-T-6: Is the cross-functional reservoir's failure path opted-in
 * to silent-degrade? When true, retrieval failures emit `reservoir_status: 'empty'`
 * (NOT `'failed'`), suppress the stderr warning, and omit `reservoir_failure`.
 * Restores pre-item-003 behavior for environments (CI bootstrap, fresh-clone)
 * that intentionally run without a populated knowledge dir.
 *
 * Strict membership in `TRUTHY_VALUES` — degenerate synonyms ('yes', 'on', '0',
 * 'false', '') all evaluate to false (fail-loud). Matches the existing
 * `isXfAuditEnabled` convention.
 *
 * @param {Record<string, string | undefined>} env  — defaults to process.env
 * @returns {boolean}
 */
export function isReservoirOptional(env = process.env) {
  const raw = env.FQPO_XF_RESERVOIR_OPTIONAL
  if (raw == null) return false
  return TRUTHY_VALUES.has(String(raw).trim().toLowerCase())
}
