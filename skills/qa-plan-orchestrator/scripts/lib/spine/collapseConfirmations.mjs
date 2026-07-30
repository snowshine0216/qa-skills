// Pure: parse the `--confirm-collapse` declaration channel.
//
// The channel is env-only, exactly like `--feature-type` -> FQPO_FEATURE_TYPE
// (featureRouting/decisionContext.mjs): run.sh owns the flag, node reads one
// string. The flag repeats, so run.sh appends with a newline separator — a
// newline cannot occur inside a dimension id or a class id, whereas a comma or a
// semicolon plausibly can.
//
// Parsing is strict and reports EVERY malformed entry rather than the first: a
// typo in one of four answers should not cost four round trips. A rejected
// declaration writes nothing at all, so a half-understood batch can never
// persist half its answers.
import { COLLAPSE_VERDICTS } from './collapseDecisionGate.mjs'

const DECLARATION_RE = /^([^:\s][^:=]*:[^:=]*[^:\s=])=(.+)$/

/** The env var run.sh sets. */
export const CONFIRM_COLLAPSE_ENV = 'FQPO_CONFIRM_COLLAPSE'

/** Pure: the raw declarations, one per line, blanks dropped. */
export const readConfirmDeclarations = (env = process.env) =>
  String(env[CONFIRM_COLLAPSE_ENV] || '').split('\n').map((s) => s.trim()).filter(Boolean)

const invalid = (raw, detail) =>
  `"${raw}" is not a collapse confirmation (${detail}); expected <dimension>:<class>=${COLLAPSE_VERDICTS.join('|')}`

/**
 * Pure: `{ decisions, errors }` for a list of `<dimension>:<class>=<verdict>`
 * declarations.
 *
 * `decidedBy` and `decidedAt` are injected rather than read here — this module
 * stays pure, and the caller is the one that knows the clock and the operator.
 * They are required: an answer with no signature is not an operator decision.
 */
export function parseConfirmDeclarations(declarations, { decidedBy, decidedAt, rationale = null } = {}) {
  const decisions = {}
  const errors = []
  for (const raw of declarations) {
    const match = DECLARATION_RE.exec(raw)
    if (!match) {
      errors.push(invalid(raw, 'expected exactly one "=" after a "<dimension>:<class>" key'))
      continue
    }
    const [, key, verdictRaw] = match
    const verdict = verdictRaw.trim().toLowerCase()
    if (!COLLAPSE_VERDICTS.includes(verdict)) {
      errors.push(invalid(raw, `unknown verdict "${verdictRaw.trim()}"`))
      continue
    }
    if (Object.hasOwn(decisions, key) && decisions[key].verdict !== verdict) {
      errors.push(`"${key}" was declared both ${decisions[key].verdict} and ${verdict} in one invocation — decide which`)
      continue
    }
    decisions[key] = {
      verdict,
      rationale,
      evidence_refs: [],
      decided_by: String(decidedBy ?? '').trim(),
      decided_at: String(decidedAt ?? '').trim(),
    }
  }
  if (errors.length === 0 && Object.values(decisions).some((d) => !d.decided_by || !d.decided_at)) {
    errors.push('a confirmation needs both decided_by and decided_at — refusing to record an unsigned decision')
  }
  // All-or-nothing: a batch with any error persists none of itself.
  return errors.length > 0 ? { decisions: {}, errors } : { decisions, errors }
}
