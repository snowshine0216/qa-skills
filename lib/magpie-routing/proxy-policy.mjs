const CLAUDE_PROXY_KEYS = ['https_proxy', 'HTTPS_PROXY', 'http_proxy', 'HTTP_PROXY']
const PREFLIGHT_ERROR = 'Claude subscription proxy preflight failed'

function failPreflight() {
  throw new Error(PREFLIGHT_ERROR)
}

function effectiveClaudeProxy(processEnv, claudeSettingsEnv) {
  const effectiveEnv = { ...processEnv, ...claudeSettingsEnv }
  return CLAUDE_PROXY_KEYS.map((key) => effectiveEnv[key]).find(Boolean)
}

function selectedMagpieProxy(magpieProviders, claudeAccount) {
  const provider = magpieProviders.find(({ id }) => id === 'claude')
  if (!provider) return undefined

  const account = claudeAccount?.trim().toLowerCase()
  return (account && provider.accountProxies?.[account]) || provider.proxy
}

function normalizedProxy(proxy) {
  try {
    const parsed = new URL(proxy)
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/'
    return parsed.toString()
  } catch {
    failPreflight()
  }
}

export function prepareClaudeSubscriptionStart({
  processEnv,
  claudeSettingsEnv,
  magpieProviders,
  claudeAccount,
}) {
  const directProxy = effectiveClaudeProxy(processEnv, claudeSettingsEnv)
  const magpieProxy = selectedMagpieProxy(magpieProviders, claudeAccount)
  if (!directProxy || !magpieProxy) failPreflight()
  if (normalizedProxy(directProxy) !== normalizedProxy(magpieProxy)) failPreflight()

  return { ...processEnv, CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1' }
}
