export const REQUIRED_SOURCE_FAMILIES = Object.freeze(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'])
export const ARM_IDS = Object.freeze(['control', 'template-only', 'dynamic-lt5'])

const nonEmpty = (value) => typeof value === 'string' && value.trim().length > 0

export function isSafeRelativePath(value) {
  if (!nonEmpty(value) || value.startsWith('/') || value.includes('\\')) return false
  const parts = value.split('/')
  return !parts.includes('..') && !parts.includes('.') && parts.every(Boolean)
}

export function validateConfig(config) {
  if (config?.experiment_id !== 'qpo-ablation-v4') throw new Error('experiment_id must be qpo-ablation-v4')
  if (config?.feature_id !== 'BCIN-8194') throw new Error('feature_id must be BCIN-8194')
  if (JSON.stringify(config?.source_families) !== JSON.stringify(REQUIRED_SOURCE_FAMILIES)) {
    throw new Error(`source_families must be exactly ${REQUIRED_SOURCE_FAMILIES.join(', ')}`)
  }
  if (JSON.stringify((config?.arms ?? []).map((arm) => arm.id)) !== JSON.stringify(ARM_IDS)) {
    throw new Error(`arms must be exactly ${ARM_IDS.join(', ')}`)
  }
  const dynamic = config.arms.find((arm) => arm.id === 'dynamic-lt5')
  if (dynamic?.subagent_budget !== 4) throw new Error('dynamic-lt5 subagent_budget must be 4')
  return config
}

export function normalizeExperimentMetadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const metadata = {
    experiment_id: nonEmpty(value.experiment_id) ? value.experiment_id.trim() : null,
    arm_id: nonEmpty(value.arm_id) ? value.arm_id.trim() : null,
    trial_id: nonEmpty(value.trial_id) ? value.trial_id.trim() : null,
    source_snapshot_sha256: nonEmpty(value.source_snapshot_sha256) ? value.source_snapshot_sha256.trim() : null,
    workflow_id: nonEmpty(value.workflow_id) ? value.workflow_id.trim() : null,
    subagent_budget: Number.isInteger(value.subagent_budget) ? value.subagent_budget : null,
    subagent_calls_used: Number.isInteger(value.subagent_calls_used) ? value.subagent_calls_used : null,
  }
  return metadata.experiment_id && metadata.arm_id ? metadata : null
}
