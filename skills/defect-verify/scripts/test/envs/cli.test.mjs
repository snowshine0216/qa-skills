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
