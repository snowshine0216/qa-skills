// Structural candidate validation only; accepted authority and execution require later receipt/projection gates.
import { validateSpineObligations } from './validateSpineObligations.mjs'

export function applySpineObligationResult({ base, spine, obligationLedger, obligationBindings, strict, allowPendingClarification = false }) {
  if (!strict && !(obligationLedger && obligationBindings)) return base
  const evidence = obligationLedger && obligationBindings
    ? validateSpineObligations({ obligationLedger, bindings: obligationBindings, spine })
    : { ok: false, failures: ['strict spine source obligations/bindings are missing'] }
  const pendingAccepted = allowPendingClarification && evidence.admissiblePendingClarification
  const blocking = pendingAccepted ? evidence.hardFailures : evidence.failures
  return {
    ...base,
    ok: base.ok && (evidence.ok || pendingAccepted),
    diagnostics: {
      ...base.diagnostics,
      errors: [...base.diagnostics.errors, ...blocking],
      hardErrors: [...(base.diagnostics.hardErrors ?? []), ...blocking],
      obligationErrors: blocking,
      pendingClarificationIds: evidence.pendingClarificationIds ?? [],
    },
  }
}
