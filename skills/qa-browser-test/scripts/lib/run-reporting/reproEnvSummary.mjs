// Pure Library env summary for the re-verification sidecar: URL, user,
// credential environment-variable reference. project_id is filled later
// from the first enriched strategy object. Credential values never enter reports.

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

export function summarizeEnv({ envJson } = {}) {
  const lib = envJson?.envs?.library || {}
  const firstUser = Object.values(lib.users || {})[0]
  const pass_env = firstUser?.pass_env ?? null
  return {
    url: lib.urls?.default ?? '',
    user: firstUser?.user ?? '',
    pass_env,
    project_id: null,
  }
}

function firstNonNullProjectId(objects) {
  const found = (objects?.strategy_objects || []).find((entry) => isNonEmptyString(entry?.project_id))
  return found?.project_id ?? null
}

export function envWithProjectId({ env, objects } = {}) {
  return { ...env, project_id: env?.project_id ?? firstNonNullProjectId(objects) }
}
