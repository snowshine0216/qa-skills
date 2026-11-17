// Pure: the on-demand upgrade plan. env_manage takes env_pwd as a query
// parameter (its API, not ours), so every printable form is redacted.

const VERSION = /^(latest|\d+(?:\.\d+)+)$/

export const redactPassword = (url) => url.replace(/([?&]env_pwd=)[^&]*/, '$1***')

function envManageUrl(base, path, params) {
  const url = new URL(path, `${base.replace(/\/+$/, '')}/`)
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value))
  return url.toString()
}

function envManagePlan({ slot, version, branch }) {
  const creds = { env_ip: slot.host, env_user: slot.sshUser, env_pwd: slot.sshPass }
  const url = envManageUrl(slot.envManageUrl, 'environment/version', {
    ...creds, branch, version, verbose: 'false', wait: 'false',
  })
  const poll = envManageUrl(slot.envManageUrl, 'environment/', creds)
  return {
    kind: 'env_manage',
    request: { method: 'POST', url, redactedUrl: redactPassword(url) },
    pollUrl: { url: poll, redacted: redactPassword(poll) },
  }
}

function eksPlan({ slot, version, branch, scriptPath }) {
  const pin = version === 'latest' ? ['--branch', branch] : ['--build', version]
  return { kind: 'eks', command: { cmd: 'bash', args: [scriptPath, slot.eksAlias, ...pin] } }
}

export function upgradePlan(input) {
  if (!VERSION.test(String(input.version))) {
    return { error: 'version must be "latest" or a container version like 11.6.1200.0093' }
  }
  return input.slot.kind === 'eks' ? eksPlan(input) : envManagePlan(input)
}
