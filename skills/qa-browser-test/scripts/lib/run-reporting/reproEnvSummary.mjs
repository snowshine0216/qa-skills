// Pure Library env summary for the re-verification sidecar: URL, user,
// pass_env name, resolved password (or null). project_id is filled later
// from the first enriched strategy object. No I/O; config is injected.

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function resolvePassword({ passEnv, config }) {
  if (!isNonEmptyString(passEnv)) return null
  const value = config?.[passEnv]
  return isNonEmptyString(value) ? value : null
}

export function summarizeEnv({ envJson, config } = {}) {
  const lib = envJson?.envs?.library || {}
  const firstUser = Object.values(lib.users || {})[0]
  const pass_env = firstUser?.pass_env ?? null
  return {
    url: lib.urls?.default ?? '',
    user: firstUser?.user ?? '',
    pass_env,
    password: resolvePassword({ passEnv: pass_env, config }),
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
