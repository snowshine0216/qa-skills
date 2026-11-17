import { describe, it, expect } from 'vitest'
import { upgradePlan, redactPassword } from '../lib/upgradePlan.mjs'

const K3S = {
  name: 'TEC',
  kind: 'k3s',
  host: '10.0.0.1',
  sshUser: 'admin',
  sshPass: 'p&w=1#',
  envManageUrl: 'http://em:8073/',
}

describe('upgradePlan (k3s / env_manage)', () => {
  const plan = upgradePlan({ slot: K3S, version: 'latest', branch: 'm2021' })

  it('POSTs /environment/version with the slot credentials and wait=false', () => {
    const url = new URL(plan.request.url)
    expect(plan.kind).toBe('env_manage')
    expect(plan.request.method).toBe('POST')
    expect(url.origin + url.pathname).toBe('http://em:8073/environment/version')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      env_ip: '10.0.0.1',
      env_user: 'admin',
      env_pwd: 'p&w=1#',
      branch: 'm2021',
      version: 'latest',
      verbose: 'false',
      wait: 'false',
    })
  })
  it('redacts the password in printable URLs', () => {
    expect(plan.request.redactedUrl).not.toContain('p%26w')
    expect(plan.request.redactedUrl).toContain('env_pwd=***')
    expect(plan.pollUrl.redacted).toContain('env_pwd=***')
    expect(new URL(plan.pollUrl.url).pathname).toBe('/environment/')
  })
})

describe('upgradePlan (eks)', () => {
  const slot = { name: 'E', kind: 'eks', eksAlias: 'u6btx' }
  it('uses --build for an explicit container version', () => {
    expect(upgradePlan({ slot, version: '11.6.1200.0093', branch: 'm2021', scriptPath: '/s/apply.sh' })).toEqual({
      kind: 'eks',
      command: { cmd: 'bash', args: ['/s/apply.sh', 'u6btx', '--build', '11.6.1200.0093'] },
    })
  })
  it('uses --branch for latest', () => {
    const plan = upgradePlan({ slot, version: 'latest', branch: 'm2605', scriptPath: '/s/apply.sh' })
    expect(plan.command.args).toEqual(['/s/apply.sh', 'u6btx', '--branch', 'm2605'])
  })
})

describe('upgradePlan validation', () => {
  it('rejects a malformed version', () => {
    expect(upgradePlan({ slot: K3S, version: '1.2; rm', branch: 'm2021' })).toEqual({
      error: 'version must be "latest" or a container version like 11.6.1200.0093',
    })
  })
})

describe('redactPassword', () => {
  it('masks env_pwd only', () => {
    expect(redactPassword('http://h/x?env_ip=1&env_pwd=abc&wait=false')).toBe('http://h/x?env_ip=1&env_pwd=***&wait=false')
  })
})
