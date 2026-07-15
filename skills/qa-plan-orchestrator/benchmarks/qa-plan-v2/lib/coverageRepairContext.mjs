// coverageRepairContext.mjs — coverage-author input boundary (design §5.4).
//
// No filesystem I/O in this module. Callers inject a digest function (real bytes-in, sha256-hex-out)
// and an allowlist so the core stays pure and testable. This is the firewall: coverage-authoring
// prompts may reference only approved primary-source paths, reviewed capability-article paths, the
// source spine, and — round 2 only — validated sanitized telemetry, each pinned by exact byte digest.
// Golden paths, the scope audit, score bundles, judge result/diagnostic files, residual exports, final
// plans, and any path not on the injected allowlist are rejected outright, even if a caller mistakenly
// tries to allowlist one (defense in depth: hard-deny wins over the allowlist).

const TOP_KEYS = ['schema_version', 'feature_id', 'round', 'sources', 'spine', 'telemetry']
const SOURCE_KEYS = ['path', 'sha256', 'kind']
const SPINE_KEYS = ['path', 'sha256']
const TELEMETRY_KEYS = ['path', 'sha256', 'validated']
const SOURCE_KINDS = new Set(['primary-source', 'capability-article'])
const SHA256_RE = /^[0-9a-f]{64}$/

const HARD_DENY = [
  [/goldens?\//i, 'golden path'],
  [/\.xmind$/i, 'golden fixture'],
  [/scope-audit/i, 'scope audit'],
  [/score[_-]bundle/i, 'score bundle'],
  [/judge[_-](result|diagnostic)/i, 'judge output'],
  [/(recall|calibration)[_-](result|diagnostic)/i, 'judge output'],
  [/diagnostic/i, 'judge diagnostic'],
  [/residual/i, 'residual export'],
  [/qa_plan_final|final[_-]plan/i, 'final plan'],
]

/** Thrown by the fail-closed builders below. Carries the full accumulated error list. */
export class RepairContextError extends Error {
  constructor(errors) {
    super(errors.join('; '))
    this.name = 'RepairContextError'
    this.errors = errors
  }
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value, keys) {
  return isPlainObject(value) && Object.keys(value).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k))
}

function isSha256(value) {
  return typeof value === 'string' && SHA256_RE.test(value)
}

function denyReason(path) {
  for (const [pattern, reason] of HARD_DENY) {
    if (pattern.test(path)) return reason
  }
  return null
}

function validateRef(ref, keys, isAllowed, label, errors) {
  if (!hasExactKeys(ref, keys)) {
    errors.push(`${label}: must have exactly keys ${keys.join(', ')}`)
    return
  }
  if (!isSha256(ref.sha256)) errors.push(`${label}.sha256: must be a lowercase SHA-256 hex digest`)
  if (typeof ref.path !== 'string' || ref.path.length === 0) {
    errors.push(`${label}.path: must be a non-empty string`)
    return
  }
  const deny = denyReason(ref.path)
  if (deny) errors.push(`${label}.path: denied (${deny}): ${ref.path}`)
  else if (!isAllowed(ref.path)) errors.push(`${label}.path: not present in the approved allowlist: ${ref.path}`)
}

function validateSources(sources, allow, errors) {
  if (!Array.isArray(sources) || sources.length === 0) {
    errors.push('sources: must be a non-empty array')
    return
  }
  const primaryAllowed = new Set(allow?.primarySourcePaths ?? [])
  const articleAllowed = new Set(allow?.capabilityArticlePaths ?? [])
  sources.forEach((src, index) => {
    const label = `sources[${index}]`
    if (isPlainObject(src) && !SOURCE_KINDS.has(src.kind)) {
      errors.push(`${label}.kind: must be primary-source or capability-article`)
      return
    }
    const allowedSet = src?.kind === 'primary-source' ? primaryAllowed : articleAllowed
    validateRef(src, SOURCE_KEYS, (p) => allowedSet.has(p), label, errors)
  })
}

function validateTelemetryField(ctx, allow, errors) {
  if (ctx.round === 1) {
    if (ctx.telemetry !== null) errors.push('telemetry: must be null for round 1')
    return
  }
  if (!hasExactKeys(ctx.telemetry, TELEMETRY_KEYS)) {
    errors.push(`telemetry: must have exactly keys ${TELEMETRY_KEYS.join(', ')} for round 2`)
    return
  }
  if (ctx.telemetry.validated !== true) errors.push('telemetry.validated: must be true — round 2 requires validated telemetry')
  validateRef(ctx.telemetry, TELEMETRY_KEYS, (p) => p === allow?.sanitizedTelemetryPath, 'telemetry', errors)
}

/**
 * Validate a coverage-author repair context (design §5.4 coverage-author input boundary).
 * Pure: never throws, never mutates `ctx`, accumulates every error it finds.
 *
 * @param {object} ctx
 * @param {object} opts
 * @param {1|2} opts.round
 * @param {object} opts.allow  { primarySourcePaths[], capabilityArticlePaths[], sourceSpinePath, sanitizedTelemetryPath }
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateRepairContext(ctx, { round, allow } = {}) {
  if (!hasExactKeys(ctx, TOP_KEYS)) {
    return { valid: false, errors: [`context: must have exactly keys ${TOP_KEYS.join(', ')}`] }
  }

  const errors = []
  if (ctx.schema_version !== 1) errors.push('schema_version: must equal 1')
  if (typeof ctx.feature_id !== 'string' || ctx.feature_id.length === 0) errors.push('feature_id: must be a non-empty string')
  if (ctx.round !== 1 && ctx.round !== 2) errors.push('round: must be 1 or 2')
  if (ctx.round !== round) errors.push(`round: context round (${JSON.stringify(ctx.round)}) does not match requested round (${round})`)

  validateSources(ctx.sources, allow, errors)
  validateRef(ctx.spine, SPINE_KEYS, (p) => p === allow?.sourceSpinePath, 'spine', errors)
  validateTelemetryField(ctx, allow, errors)

  return { valid: errors.length === 0, errors }
}

/**
 * Build a repair context from caller-supplied source/spine/telemetry references, computing each
 * digest via the injected `digestOf(path)`. Fail-closed: throws RepairContextError if the assembled
 * context would not pass `validateRepairContext` (e.g. an unapproved or hard-denied path).
 */
export function buildRepairContext({ round, feature_id, sources, spine, telemetry }, { digestOf, allow }) {
  const ctx = {
    schema_version: 1,
    feature_id,
    round,
    sources: (sources ?? []).map((s) => ({ path: s.path, sha256: digestOf(s.path), kind: s.kind })),
    spine: { path: spine.path, sha256: digestOf(spine.path) },
    telemetry: telemetry ? { path: telemetry.path, sha256: digestOf(telemetry.path), validated: telemetry.validated === true } : null,
  }
  const { valid, errors } = validateRepairContext(ctx, { round, allow })
  if (!valid) throw new RepairContextError(errors)
  return ctx
}

/**
 * Assemble the coverage-author dispatch input strictly from an already-validated context. Throws
 * RepairContextError instead of building anything if the context does not validate — proving the
 * dispatch input can only ever be constructed from allowlisted, digest-checked artifacts.
 */
export function buildDispatchInput(ctx, { round, allow }) {
  const { valid, errors } = validateRepairContext(ctx, { round, allow })
  if (!valid) throw new RepairContextError(errors)

  return {
    feature_id: ctx.feature_id,
    round: ctx.round,
    artifacts: [
      ...ctx.sources.map((s) => ({ path: s.path, sha256: s.sha256, kind: s.kind })),
      { path: ctx.spine.path, sha256: ctx.spine.sha256, kind: 'source-spine' },
      ...(ctx.telemetry ? [{ path: ctx.telemetry.path, sha256: ctx.telemetry.sha256, kind: 'sanitized-telemetry' }] : []),
    ],
  }
}
