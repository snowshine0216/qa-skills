export const DEFAULT_ENVIRONMENT_ID = 'tec-l-1183620'

export function resolveEnvironmentId({ envId } = {}) {
  if (envId === undefined) return DEFAULT_ENVIRONMENT_ID
  if (typeof envId !== 'string' || envId.trim().length === 0) {
    throw new Error('environment override must be a non-empty string')
  }
  return envId.trim()
}
