import { join } from 'node:path'

export const recoveryAdvisoryPath = (runDir) => join(runDir, 'context', 'spine_pending_recovery_advisory.json')

function sameAuthority(rejection, authoritySha256, context) {
  return rejection?.kind === 'sibling-citation'
    && rejection.authority_sha256 === authoritySha256
    && rejection.effective_spine_sha256 === context.effective_spine_sha256
    && rejection.effective_bindings_sha256 === context.effective_bindings_sha256
}

export function decideSiblingRecovery({ siblingConsumption, siblingFeedback, rejection, authoritySha256, context }) {
  if (!siblingConsumption) return { action: 'clear', advisory: null }
  const advisory = `${siblingConsumption.code}: ${siblingConsumption.message}\n${siblingFeedback}`
  return sameAuthority(rejection, authoritySha256, context)
    ? { action: 'proceed-with-advisory', advisory }
    : { action: 'retry-with-feedback', advisory }
}
