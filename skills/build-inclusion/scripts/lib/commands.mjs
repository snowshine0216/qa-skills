// Pure: argv builders for every external command. Secrets travel in env or
// stdin, never in argv (argv is visible to every local user via `ps`).

const KUBECTL_K3S = '/usr/local/bin/kubectl --kubeconfig=/etc/rancher/k3s/k3s.yaml'

// The remote shell reads the password from ssh stdin and hands it to sudo -S,
// so it appears in neither the local nor the remote argv.
function k3sRemoteCommand(namespace) {
  return [
    'IFS= read -r PW;',
    `printf '%s\\n' "$PW" | sudo -S -p "" ${KUBECTL_K3S} -n '${namespace}' get deploy,sts -o json`,
  ].join(' ')
}

export function k3sReadCommand(slot, baseEnv) {
  return {
    cmd: 'sshpass',
    args: [
      '-e', 'ssh', '-o', 'PubkeyAuthentication=no', '-o', 'ConnectTimeout=10',
      `${slot.sshUser}@${slot.host}`,
      k3sRemoteCommand(slot.namespace),
    ],
    env: { ...baseEnv, SSHPASS: slot.sshPass },
    input: `${slot.sshPass}\n`,
  }
}

export function eksResolveNsCommand(alias, resolveScript) {
  return {
    cmd: 'bash',
    args: ['-c', 'source "$1" && resolve_ns "$2"', 'build-inclusion', resolveScript, alias],
  }
}

export function eksReadCommand(namespace, eksDir) {
  return {
    cmd: 'kubectl',
    args: ['--kubeconfig', `${eksDir}/${namespace}.kubeconfig`, '-n', namespace, 'get', 'mstrenvironment', '-o', 'json'],
  }
}

// The proxy URL may carry credentials, so it travels in the environment
// (curl reads https_proxy/HTTPS_PROXY and lower-case http_proxy), not argv.
// -g: the URL is literal; [] and {} are not curl glob ranges.
const proxyEnv = (proxy) => ({ HTTPS_PROXY: proxy, https_proxy: proxy, HTTP_PROXY: proxy, http_proxy: proxy })

export function servedFileCommand(url, proxy, baseEnv) {
  return {
    cmd: 'curl',
    args: ['-sS', '-g', '--max-time', '60', '-w', '\n%{http_code}', url],
    env: proxy ? { ...baseEnv, ...proxyEnv(proxy) } : baseEnv,
  }
}

export function parseCurlOutput(stdout) {
  const text = String(stdout ?? '')
  const nl = text.lastIndexOf('\n')
  if (nl < 0) return { status: Number(text) || 0, body: '' }
  return { status: Number(text.slice(nl + 1)) || 0, body: text.slice(0, nl) }
}

export function plistValueCommand(appPath, key) {
  return { cmd: 'plutil', args: ['-extract', key, 'raw', `${appPath}/Info.plist`] }
}
