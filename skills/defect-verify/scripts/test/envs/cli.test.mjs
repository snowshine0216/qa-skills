import { describe, it, expect } from 'vitest'
import { runEnvs } from '../../lib/envs/cli.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'

const ticket = { key: 'BCFR-1', fields: { summary: 's', description: 'repro https://tec-l-1219758.labs.microstrategy.com/MicroStrategyLibrary and https://aqueduct.microstrategy.com', comment: { comments: [] } } }
const deps = (over = {}) => {
  const queries = []
  return { queries, env: { QA_ENV_TEC_L_1183620_KIND: 'eks', QA_ENV_TEC_L_1183620_EKS_ALIAS: 'x' }, listIssues: async (q) => { queries.push(q); return [ticket] }, ...over }
}

describe('envs (no key)', () => {
  it('lists every registry env with its support and slot status', async () => {
    const res = await runEnvs([], deps())
    expect(res.code).toBe(0)
    expect(res.stdout).toMatch(/tec-l-1183620\s+supported\s+ready/)
    expect(res.stdout).toMatch(/tec-l-1219758\s+supported\s+slot-missing/)
    expect(res.stdout).toMatch(/aqueduct\s+unsupported/)
  })
  it('--json lists the same envs as objects', async () => {
    const rows = JSON.parse((await runEnvs(['--json'], deps())).stdout)
    expect(rows.find((r) => r.label === 'tec-l-1183620')).toMatchObject({ status: 'ready', slot: 'TEC_L_1183620' })
  })
})

describe('envs <KEY>', () => {
  it('reads the ticket and prints each repro host with what to pass to build-inclusion', async () => {
    const d = deps()
    const res = await runEnvs(['BCFR-1'], d)
    expect(d.queries).toEqual(['key = BCFR-1'])
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('tec-l-1219758\tslot-missing\t--env TEC_L_1219758')
    expect(res.stdout).toContain('aqueduct\tunsupported')
  })
  it('says when the ticket names no env', async () => {
    const res = await runEnvs(['BCFR-1'], deps({ listIssues: async () => [{ key: 'BCFR-1', fields: { description: 'no host' } }] }))
    expect(res.stdout).toMatch(/names no repro env/)
  })
  it('exits 1 on a bad key or a missing ticket, 3 on a Jira error', async () => {
    expect((await runEnvs(['bad'], deps())).code).toBe(1)
    expect((await runEnvs(['BCFR-1'], deps({ listIssues: async () => [] }))).code).toBe(1)
    expect((await runEnvs(['BCFR-1'], deps({ listIssues: async () => { throw new Error('401') } }))).code).toBe(3)
  })
  it('is routed by runVerify', async () => {
    expect((await runVerify(['envs'], deps())).code).toBe(0)
  })
})

describe('accounts <KEY>', () => {
  const issue = { key: 'BCED-1', fields: { description: 'repro on https://tec-l-1301917.labs.microstrategy.com/MicroStrategyLibrary', comment: { comments: [{ body: 'open the dashboard, login with tqmsuser/ddset' }] } } }
  const env = { QA_ENV_TEC_L_1301917_KIND: 'k3s', QA_ENV_TEC_L_1301917_HOST: 'h', QA_ENV_TEC_L_1301917_SSH_USER: 'admin', QA_ENV_TEC_L_1301917_SSH_PASS: 'p', QA_ENV_TEC_L_1301917_LIBRARY_URL: 'https://tec-l-1301917.labs.microstrategy.com/MicroStrategyLibrary' }
  const accDeps = (over = {}) => {
    const saved = []
    return { saved, env, listIssues: async () => [issue], appendDotenv: (lines) => { saved.push(...lines) }, ...over }
  }
  it('prints the ticket accounts for the ready slot, password masked', async () => {
    const res = await runVerify(['accounts', 'BCED-1', '--json'], accDeps())
    expect(res.code).toBe(0)
    expect(JSON.parse(res.stdout)).toEqual({ key: 'BCED-1', slot: 'TEC_L_1301917', prefix: 'QA_LIBRARY_TEC_L_1301917', accounts: [{ user: 'tqmsuser', pass: '***' }], configured: false, saved: false })
    expect(res.stdout).not.toContain('ddset')
  })
  it('--save writes the first account to .env when the slot has none', async () => {
    const d = accDeps()
    const res = await runVerify(['accounts', 'BCED-1', '--save', '--json'], d)
    expect(JSON.parse(res.stdout).saved).toBe(true)
    expect(d.saved).toEqual(['QA_LIBRARY_TEC_L_1301917_USER=tqmsuser', 'QA_LIBRARY_TEC_L_1301917_PASS=ddset', 'QA_LIBRARY_TEC_L_1301917_URL=https://tec-l-1301917.labs.microstrategy.com/MicroStrategyLibrary'])
  })
  it('--save never overwrites an account the slot already has', async () => {
    const d = accDeps({ env: { ...env, QA_LIBRARY_TEC_L_1301917_USER: 'other' } })
    const out = JSON.parse((await runVerify(['accounts', 'BCED-1', '--save', '--json'], d)).stdout)
    expect(out).toMatchObject({ configured: true, saved: false })
    expect(d.saved).toEqual([])
  })
  it('--slot overrides the ticket env', async () => {
    const out = JSON.parse((await runVerify(['accounts', 'BCED-1', '--slot', 'TEC_L_1183620', '--json'], accDeps())).stdout)
    expect(out.slot).toBe('TEC_L_1183620')
  })
})

