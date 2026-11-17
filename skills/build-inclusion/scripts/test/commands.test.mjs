import { describe, it, expect } from 'vitest'
import {
  k3sReadCommand,
  eksResolveNsCommand,
  eksReadCommand,
  servedFileCommand,
  parseCurlOutput,
  plistValueCommand,
} from '../lib/commands.mjs'

const SLOT = {
  kind: 'k3s',
  host: '10.0.0.1',
  sshUser: 'admin',
  sshPass: 'pa$$ word#1',
  namespace: 'microstrategy',
}

describe('k3sReadCommand', () => {
  const command = k3sReadCommand(SLOT, { PATH: '/bin' })

  it('runs ssh through sshpass -e with password auth only', () => {
    expect(command.cmd).toBe('sshpass')
    expect(command.args.slice(0, 7)).toEqual([
      '-e', 'ssh', '-o', 'PubkeyAuthentication=no', '-o', 'ConnectTimeout=10', 'admin@10.0.0.1',
    ])
  })
  it('never puts the password in argv', () => {
    expect(command.args.join(' ')).not.toContain(SLOT.sshPass)
    expect(JSON.stringify(command.args)).not.toContain('word#1')
  })
  it('passes the password via SSHPASS and stdin for sudo', () => {
    expect(command.env).toEqual({ PATH: '/bin', SSHPASS: SLOT.sshPass })
    expect(command.input).toBe(`${SLOT.sshPass}\n`)
  })
  it('reads deployments and statefulsets of the namespace with sudo -S', () => {
    const remote = command.args.at(-1)
    expect(remote).toContain('IFS= read -r PW')
    expect(remote).toContain('sudo -S -p ""')
    expect(remote).toContain("-n 'microstrategy' get deploy,sts -o json")
  })
})

describe('eks commands', () => {
  it('resolves an alias by sourcing resolve-ns.sh with positional args', () => {
    expect(eksResolveNsCommand('u6btx', '/r/resolve-ns.sh')).toEqual({
      cmd: 'bash',
      args: ['-c', 'source "$1" && resolve_ns "$2"', 'build-inclusion', '/r/resolve-ns.sh', 'u6btx'],
    })
  })
  it('reads the MstrEnvironment with the namespace kubeconfig', () => {
    expect(eksReadCommand('env-abc', '/eks')).toEqual({
      cmd: 'kubectl',
      args: ['--kubeconfig', '/eks/env-abc.kubeconfig', '-n', 'env-abc', 'get', 'mstrenvironment', '-o', 'json'],
    })
  })
})

describe('servedFileCommand / parseCurlOutput', () => {
  const PROXY = 'http://user:s3cret@p:1'
  it('disables curl URL globbing', () => {
    expect(servedFileCommand('https://h/x.js', null, {}).args).toEqual([
      '-sS', '-g', '--max-time', '60', '-w', '\n%{http_code}', 'https://h/x.js',
    ])
  })
  it('passes the proxy through the environment, never argv', () => {
    const command = servedFileCommand('https://h/x.js', PROXY, { PATH: '/bin', https_proxy: 'http://other:2' })
    expect(JSON.stringify(command.args)).not.toContain('s3cret')
    expect(command.args.join(' ')).not.toMatch(/proxy|p:1/)
    expect(command.env).toEqual({
      PATH: '/bin', HTTPS_PROXY: PROXY, https_proxy: PROXY, HTTP_PROXY: PROXY, http_proxy: PROXY,
    })
  })
  it('leaves the environment alone without a proxy', () => {
    expect(servedFileCommand('https://h/x.js', null, { PATH: '/bin' }).env).toEqual({ PATH: '/bin' })
  })
  it('splits body and status', () => {
    expect(parseCurlOutput('a\nb\n200')).toEqual({ status: 200, body: 'a\nb' })
    expect(parseCurlOutput('')).toEqual({ status: 0, body: '' })
  })
})

describe('plistValueCommand', () => {
  it('extracts a raw key from the app Info.plist', () => {
    expect(plistValueCommand('/a/App.app', 'commit_id')).toEqual({
      cmd: 'plutil',
      args: ['-extract', 'commit_id', 'raw', '/a/App.app/Info.plist'],
    })
  })
})
