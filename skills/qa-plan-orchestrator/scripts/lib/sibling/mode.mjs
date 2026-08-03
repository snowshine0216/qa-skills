const truthy = (value) => ['1', 'true', 'yes'].includes(String(value ?? '').trim().toLowerCase())

export function resolveSiblingPlanMode(env = {}) {
  const enabled = truthy(env.FQPO_ENABLE_SIBLING_PLANS)
  const legacyDisabled = truthy(env.FQPO_NO_SIBLING_PLANS)
  if (enabled && legacyDisabled) {
    const error = new Error('FQPO_ENABLE_SIBLING_PLANS and deprecated FQPO_NO_SIBLING_PLANS cannot both be enabled')
    error.code = 1
    throw error
  }
  if (enabled) {
    return { enabled: true, modeSource: env.FQPO_SIBLING_PLANS_MODE_SOURCE === 'cli' ? 'cli' : 'env', warning: null }
  }
  return {
    enabled: false,
    modeSource: legacyDisabled ? 'env' : 'default',
    warning: legacyDisabled
      ? 'FQPO_NO_SIBLING_PLANS is deprecated and redundant because sibling retrieval now defaults off; remove it and use FQPO_ENABLE_SIBLING_PLANS=1 only when retrieval is wanted.'
      : null,
  }
}
