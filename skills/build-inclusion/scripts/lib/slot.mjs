// Pure: read and validate a QA_ENV_<SLOT>_* environment slot.

const DEFAULT_NAMESPACE = 'microstrategy'
const DEFAULT_ENV_MANAGE_URL = 'http://10.23.35.208:8073'
const REQUIRED = Object.freeze({ k3s: ['HOST', 'SSH_USER', 'SSH_PASS'], eks: ['EKS_ALIAS'] })
// Values that reach ssh/kubectl argv must not be able to start an option or
// break out of the remote shell command.
const SAFE = Object.freeze({
  HOST: /^[A-Za-z0-9][A-Za-z0-9.-]*$/,
  SSH_USER: /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/,
  NAMESPACE: /^[a-z0-9][a-z0-9-]*$/,
  EKS_ALIAS: /^[A-Za-z0-9][A-Za-z0-9-]*$/,
})

export const slotPrefix = (name) => `QA_ENV_${String(name).toUpperCase().replace(/-/g, '_')}_`

const trimSlash = (url) => (url ? url.replace(/\/+$/, '') : null)

function unsafeKey(get, prefix) {
  const key = Object.keys(SAFE).find((k) => get(k) && !SAFE[k].test(get(k)))
  return key ? `${prefix}${key}` : null
}

function buildSlot(name, get) {
  return {
    name,
    kind: get('KIND'),
    host: get('HOST') ?? null,
    sshUser: get('SSH_USER') ?? null,
    sshPass: get('SSH_PASS') ?? null,
    namespace: get('NAMESPACE') ?? DEFAULT_NAMESPACE,
    libraryUrl: trimSlash(get('LIBRARY_URL')),
    proxy: get('PROXY') ?? null,
    eksAlias: get('EKS_ALIAS') ?? null,
    envManageUrl: trimSlash(get('ENV_MANAGE_URL')) ?? DEFAULT_ENV_MANAGE_URL,
  }
}

export function readSlot(config, name) {
  const prefix = slotPrefix(name)
  const get = (key) => (config[`${prefix}${key}`] || undefined)
  const kind = get('KIND')
  if (!REQUIRED[kind]) return { error: `${prefix}KIND must be k3s or eks` }
  const missing = REQUIRED[kind].filter((key) => !get(key)).map((key) => `${prefix}${key}`)
  if (missing.length) return { error: `env slot ${name} is missing ${missing.join(', ')}` }
  const unsafe = unsafeKey(get, prefix)
  if (unsafe) return { error: `${unsafe} has characters that are not allowed` }
  return { slot: buildSlot(name, get) }
}
