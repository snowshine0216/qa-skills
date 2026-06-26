// skills/library-language-users/scripts/lib/env.mjs
const REQUIRED = ['LIB_BASE_URL', 'LIB_ADMIN_USER', 'LIB_ADMIN_PASS', 'NEW_USER_PASS']

export function loadEnv(env) {
  const missing = REQUIRED.filter((k) => !env[k] || String(env[k]).trim() === '')
  if (missing.length) {
    throw new Error(
      `Missing required env vars: ${missing.join(', ')}. ` +
        `Set them in the skill-local .env (see skills/library-language-users/.env.example).`,
    )
  }
  return {
    baseUrl: env.LIB_BASE_URL.replace(/\/+$/, ''),
    adminUser: env.LIB_ADMIN_USER,
    adminPass: env.LIB_ADMIN_PASS,
    newUserPass: env.NEW_USER_PASS,
    sourceUser: env.SOURCE_USER && env.SOURCE_USER.trim() !== '' ? env.SOURCE_USER : 'aexpm',
  }
}

export function redact(config) {
  return { ...config, adminPass: '***', newUserPass: '***' }
}
