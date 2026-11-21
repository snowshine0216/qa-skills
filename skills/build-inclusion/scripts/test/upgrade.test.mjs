import { describe, it, expect } from 'vitest'
import { runUpgrade } from '../lib/upgrade.mjs'

const CONFIG = {
  QA_ENV_TEC_KIND: 'k3s',
  QA_ENV_TEC_HOST: '10.0.0.1',
  QA_ENV_TEC_SSH_USER: 'admin',
  QA_ENV_TEC_SSH_PASS: 'topsecret',
}

function recorder(response = { status: 202, ok: true }) {
  const calls = []
  return { calls, fetchFn: async (url, init) => { calls.push({ url, init }); return response } }
}

const opts = (over) => ({ env: 'TEC', version: 'latest', branch: 'm2021', allowUpgrade: false, ...over })
const readImages = (images) => () => ({ images, walkStart: null, source: 'k3s' })

describe('runUpgrade gate', () => {
  it('without --allow-upgrade prints the redacted plan, exits 4, and calls nothing', async () => {
    const { calls, fetchFn } = recorder()
    const { exitCode, lines } = await runUpgrade(opts(), { config: CONFIG, fetchFn, run: () => { throw new Error('no') } })
    expect(exitCode).toBe(4)
    expect(calls).toEqual([])
    const text = lines.join('\n')
    expect(text).toContain('POST http://10.23.35.208:8073/environment/version?')
    expect(text).toContain('env_pwd=***')
    expect(text).not.toContain('topsecret')
    expect(text).toMatch(/--allow-upgrade/)
  })
  it('with --allow-upgrade POSTs once and prints a redacted poll hint', async () => {
    const { calls, fetchFn } = recorder()
    const { exitCode, lines } = await runUpgrade(opts({ allowUpgrade: true }), { config: CONFIG, fetchFn })
    expect(exitCode).toBe(0)
    expect(calls).toHaveLength(1)
    expect(calls[0].init.method).toBe('POST')
    expect(new URL(calls[0].url).searchParams.get('env_pwd')).toBe('topsecret')
    expect(lines.join('\n')).not.toContain('topsecret')
    expect(lines.join('\n')).toMatch(/poll: GET .*env_pwd=\*\*\*/)
  })
  it('exits 3 when env_manage refuses', async () => {
    const { fetchFn } = recorder({ status: 500, ok: false })
    const { exitCode, lines } = await runUpgrade(opts({ allowUpgrade: true }), { config: CONFIG, fetchFn })
    expect(exitCode).toBe(3)
    expect(lines.join('\n')).toMatch(/HTTP 500/)
  })
})

describe('runUpgrade eks', () => {
  const config = { QA_ENV_E_KIND: 'eks', QA_ENV_E_EKS_ALIAS: 'u6btx' }
  it('prints the apply-jfrog-images plan and exits 4 without the flag', async () => {
    const { exitCode, lines } = await runUpgrade(opts({ env: 'E', version: '11.6.1200.0093' }), { config, scriptPath: '/s/apply.sh' })
    expect(exitCode).toBe(4)
    expect(lines[0]).toBe('plan: bash /s/apply.sh u6btx --build 11.6.1200.0093')
  })
  it('runs the script with the flag', async () => {
    const commands = []
    const run = (command) => { commands.push(command); return { status: 0 } }
    const { exitCode } = await runUpgrade(opts({ env: 'E', version: 'latest', allowUpgrade: true }), { config, scriptPath: '/s/apply.sh', run })
    expect(exitCode).toBe(0)
    expect(commands[0]).toEqual({ cmd: 'bash', args: ['/s/apply.sh', 'u6btx', '--branch', 'm2021'] })
  })
})

describe('runUpgrade branch', () => {
  it('without --branch, uses the branch the env runs (m2612)', async () => {
    const { fetchFn } = recorder()
    const { exitCode, lines } = await runUpgrade(opts({ branch: null }), { config: CONFIG, fetchFn, readSlotImages: readImages({ iserver: 'm2612-.-11.6.1200.00680' }) })
    expect(exitCode).toBe(4)
    expect(lines[0]).toContain('branch=m2612')
    expect(lines).toContain('branch: m2612 (from the env image tags)')
  })
  it('--branch wins and the env is not read', async () => {
    const readSlotImages = () => { throw new Error('must not read') }
    const { lines } = await runUpgrade(opts({ branch: 'm2603' }), { config: CONFIG, readSlotImages })
    expect(lines[0]).toContain('branch=m2603')
  })
  it('exits 1 asking for --branch when the env branch cannot be read', async () => {
    const readSlotImages = () => { throw new Error('k3s image read failed (exit 255): denied') }
    const { exitCode, lines } = await runUpgrade(opts({ branch: null }), { config: CONFIG, readSlotImages })
    expect(exitCode).toBe(1)
    expect(lines.join('\n')).toMatch(/cannot tell which branch env TEC runs \(k3s image read failed.*\); pass --branch/)
  })
  it('an EKS upgrade to an explicit build needs no branch', async () => {
    const config = { QA_ENV_E_KIND: 'eks', QA_ENV_E_EKS_ALIAS: 'u6btx' }
    const readSlotImages = () => { throw new Error('must not read') }
    const { exitCode, lines } = await runUpgrade(opts({ env: 'E', version: '11.6.1200.0093', branch: null }), { config, scriptPath: '/s/apply.sh', readSlotImages })
    expect(exitCode).toBe(4)
    expect(lines[0]).toBe('plan: bash /s/apply.sh u6btx --build 11.6.1200.0093')
  })
})

describe('runUpgrade config errors', () => {
  it('exits 1 for a bad slot or version', async () => {
    expect((await runUpgrade(opts(), { config: {} })).exitCode).toBe(1)
    expect((await runUpgrade(opts({ version: 'x;y' }), { config: CONFIG })).exitCode).toBe(1)
  })
})
