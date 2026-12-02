import { describe, it, expect } from 'vitest'
import { unknown, compared, imageEvidence, componentFor } from '../lib/evidence.mjs'

const github = (status) => ({ compare: () => ({ status, aheadBy: 2, behindBy: 0 }) })

describe('unknown', () => {
  it('is an unknown verdict with a reason and no evidence', () => {
    expect(unknown('sha', 'why')).toEqual({ method: 'sha', verdict: 'unknown', evidence: {}, reason: 'why' })
  })
})

describe('compared', () => {
  it('maps the compare status to a verdict and records the compare', () => {
    expect(compared({ github: github('ahead'), repoFull: 'o/r', mergeSha: '1111111', head: '11.6.1200.0146_installation_start', evidence: { a: 1 } })).toEqual({
      method: 'sha',
      verdict: 'included',
      evidence: {
        a: 1,
        deployed: '11.6.1200.0146_installation_start',
        compareStatus: 'ahead',
        aheadBy: 2,
        behindBy: 0,
        compareUrl: 'https://github.com/o/r/compare/1111111...11.6.1200.0146_installation_start',
      },
    })
  })
  it('unknown without calling GitHub for a bad ref', () => {
    const gh = { compare: () => { throw new Error('must not call') } }
    expect(compared({ github: gh, repoFull: 'o/r', mergeSha: '1111111', head: 'main' }).verdict).toBe('unknown')
  })
})

describe('imageEvidence / componentFor', () => {
  const hit = { entry: { name: 'iserver', tag: 't', components: { BIN: { git_repo: 'o/server', commit_hash: 'c0ffee1', version: '11.7.0100.00171' } } }, containerVersion: '1.2', source: 's', skipped: ['1.3: HTTP 500'] }
  it('imageEvidence keeps the walk skips', () => {
    expect(imageEvidence(hit)).toEqual({ image: 'iserver', tag: 't', containerVersion: '1.2', source: 's', walkSkipped: ['1.3: HTTP 500'] })
  })
  it('componentFor returns the component commit and evidence', async () => {
    const target = { label: 'env T', entryFor: async () => hit }
    expect(await componentFor('iserver', 'o/server', target)).toMatchObject({
      commit: 'c0ffee1',
      evidence: { component: 'BIN', componentVersion: '11.7.0100.00171', tag: 't' },
    })
    expect(await componentFor('iserver', 'o/other', target)).toEqual({ reason: 'iserver t has no single o/other component commit' })
    expect(await componentFor('biweb', 'o/biweb', { label: 'env T', entryFor: async () => null })).toEqual({ reason: 'env T has no biweb image' })
  })
})
