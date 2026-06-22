// Pure config parsing + validation. Credentials come from the environment,
// never from the config file or CLI args.

const DEFAULT_LOGIN_PATH = '/api/auth/login'

const require = (cond, msg) => {
  if (!cond) throw new Error(`load-test config: ${msg}`)
}

export const loadConfig = (raw, env) => {
  require(raw && raw.baseUrl, 'baseUrl is required in config')
  require(raw.template, 'template is required in config')
  require(Array.isArray(raw.stages) && raw.stages.length > 0, 'stages must be a non-empty array')
  require(raw.breaker, 'breaker is required in config')

  const hasToken = Boolean(env.LT_TOKEN && env.LT_COOKIE)
  const hasCreds = Boolean(env.LT_USER && env.LT_PASS)
  require(hasToken || hasCreds, 'set LT_TOKEN+LT_COOKIE (static session) or LT_USER+LT_PASS (login) in env')

  return {
    baseUrl: raw.baseUrl.replace(/\/+$/, ''),
    loginPath: raw.loginPath ?? DEFAULT_LOGIN_PATH,
    template: raw.template,
    stages: raw.stages,
    pilot: raw.pilot,
    dossierId: raw.dossierId,
    projectId: raw.projectId,
    applicationId: raw.applicationId,
    requestTimeoutMs: raw.requestTimeoutMs,
    breaker: raw.breaker,
    creds: hasCreds ? { user: env.LT_USER, pass: env.LT_PASS } : null,
    session: hasToken ? { token: env.LT_TOKEN, cookieHeader: env.LT_COOKIE } : null,
  }
}

// Returns a copy safe to persist (secrets masked). Does not mutate input.
export const redactConfig = (config) => ({
  ...config,
  creds: config.creds ? { user: config.creds.user, pass: '***' } : null,
  session: config.session ? { ...config.session, token: '***' } : null,
})
