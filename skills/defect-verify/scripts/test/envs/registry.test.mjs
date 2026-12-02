import { describe, it, expect } from 'vitest'
import { ENV_REGISTRY, slotOf, extractHosts, slotConfigured, resolveHost, resolveTicketEnvs } from '../../lib/envs/registry.mjs'

const K3S = (slot) => ({ [`QA_ENV_${slot}_KIND`]: 'k3s', [`QA_ENV_${slot}_HOST`]: '10.0.0.1', [`QA_ENV_${slot}_SSH_USER`]: 'admin', [`QA_ENV_${slot}_SSH_PASS`]: 'pw' })
const EKS = (slot, alias) => ({ [`QA_ENV_${slot}_KIND`]: 'eks', [`QA_ENV_${slot}_EKS_ALIAS`]: alias })

describe('ENV_REGISTRY', () => {
  it('lists the supported k3s and eks envs and the unsupported ones', () => {
    const by = (support) => ENV_REGISTRY.filter((e) => e.support === support).map((e) => e.label)
    expect(by('supported')).toEqual(['tec-l-1183620', 'tec-l-1219758', 'tec-l-1430177', 'tec-l-1265449', 'tec-l-1191974', 'tec-l-1301917', 'mci-osk33-dev', 'mci-o2fz9-dev', 'mci-pq2sm-dev', 'mci-u6btx-dev'])
    expect(by('unsupported')).toEqual(expect.arrayContaining(['tec-l-1249631', 'hanw16111-test', 'aqueduct', 'testanalysis']))
  })
  it('gives every supported env a kind, and every eks env its alias', () => {
    for (const e of ENV_REGISTRY.filter((x) => x.support === 'supported')) {
      expect(['k3s', 'eks']).toContain(e.kind)
      if (e.kind === 'eks') expect(e.eksAlias).toMatch(/^[a-z0-9]{5}$/)
    }
  })
})

describe('slotOf', () => {
  it('is the host label upper-cased with dashes as underscores', () => {
    expect(slotOf('tec-l-1219758')).toBe('TEC_L_1219758')
    expect(slotOf('mci-osk33-dev')).toBe('MCI_OSK33_DEV')
  })
})

describe('extractHosts', () => {
  it('finds lab, hypernow and named hosts in URLs and bare tec-l names, deduplicated in order', () => {
    const text = 'open https://tec-l-1219758.labs.microstrategy.com/MicroStrategyLibrary/app/X then see https://mci-osk33-dev.hypernow.microstrategy.com/x and tec-l-1219758 again; prod https://aqueduct.microstrategy.com/a; jira https://strategyagile.atlassian.net/browse/X; also tec-l-1430177'
    expect(extractHosts(text)).toEqual(['tec-l-1219758', 'mci-osk33-dev', 'aqueduct', 'tec-l-1430177'])
  })
  it('ignores www and non-env microstrategy hosts and returns [] for no text', () => {
    expect(extractHosts('https://www.microstrategy.com/x https://community.microstrategy.com/y')).toEqual([])
    expect(extractHosts(undefined)).toEqual([])
  })
})

describe('slotConfigured', () => {
  it('needs HOST, SSH_USER and SSH_PASS for k3s, EKS_ALIAS for eks, and a known KIND', () => {
    expect(slotConfigured(K3S('A'), 'A')).toEqual({ configured: true, missing: [] })
    expect(slotConfigured({ ...K3S('A'), QA_ENV_A_SSH_PASS: '' }, 'A')).toEqual({ configured: false, missing: ['QA_ENV_A_SSH_PASS'] })
    expect(slotConfigured(EKS('B', 'osk33'), 'B')).toEqual({ configured: true, missing: [] })
    expect(slotConfigured({}, 'C')).toEqual({ configured: false, missing: ['QA_ENV_C_KIND'] })
  })
})

describe('resolveHost', () => {
  it('a supported env with its slot set is ready, with the --env value to pass', () => {
    expect(resolveHost('tec-l-1183620', K3S('TEC_L_1183620'))).toMatchObject({ host: 'tec-l-1183620', status: 'ready', slot: 'TEC_L_1183620', kind: 'k3s' })
  })
  it('a supported env without its slot is slot-missing and names the keys', () => {
    const r = resolveHost('tec-l-1219758', {})
    expect(r).toMatchObject({ status: 'slot-missing', slot: 'TEC_L_1219758' })
    expect(r.missing).toEqual(['QA_ENV_TEC_L_1219758_KIND'])
  })
  it('a listed unsupported env says why; an unlisted host is unknown', () => {
    expect(resolveHost('aqueduct', {})).toMatchObject({ status: 'unsupported', slot: null, note: expect.stringMatching(/production/i) })
    expect(resolveHost('tec-l-9999999', {})).toMatchObject({ status: 'unknown', slot: null })
  })
  it('tec-l-1265449 and tec-l-1191974 resolve to their own slots', () => {
    expect(resolveHost('tec-l-1265449', K3S('TEC_L_1265449'))).toMatchObject({ status: 'ready', slot: 'TEC_L_1265449', kind: 'k3s' })
    expect(resolveHost('tec-l-1191974', K3S('TEC_L_1191974'))).toMatchObject({ status: 'ready', slot: 'TEC_L_1191974', kind: 'k3s' })
  })
  it('tec-l-1301917 resolves to its own k3s slot', () => {
    expect(resolveHost('tec-l-1301917', K3S('TEC_L_1301917'))).toMatchObject({ status: 'ready', slot: 'TEC_L_1301917', kind: 'k3s' })
  })
  it('every tec-w-* (Windows) host is unsupported and skipped, whatever its number', () => {
    for (const h of ['tec-w-006240', 'tec-w-123456']) {
      expect(resolveHost(h, K3S(slotOf(h)))).toMatchObject({ host: h, status: 'unsupported', slot: null, note: expect.stringMatching(/windows/i) })
    }
  })
})

describe('resolveTicketEnvs', () => {
  const adf = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }, { type: 'inlineCard', attrs: { url: 'https://mci-o2fz9-dev.hypernow.microstrategy.com/x' } }] }] })
  it('reads hosts from the ADF description and every comment body', () => {
    const issue = { key: 'A-1', fields: { description: adf('repro on tec-l-1219758'), comment: { comments: [{ body: adf('also https://aqueduct.microstrategy.com') }] } } }
    expect(resolveTicketEnvs(issue, {}).map((e) => [e.host, e.status])).toEqual([
      ['tec-l-1219758', 'slot-missing'], ['mci-o2fz9-dev', 'slot-missing'], ['aqueduct', 'unsupported'],
    ])
  })
  it('handles plain-string descriptions, a comment array, and missing fields', () => {
    expect(resolveTicketEnvs({ fields: { description: 'see tec-l-1183620', comment: [{ body: 'x' }] } }, K3S('TEC_L_1183620'))[0].status).toBe('ready')
    expect(resolveTicketEnvs({ fields: {} }, {})).toEqual([])
  })
})
