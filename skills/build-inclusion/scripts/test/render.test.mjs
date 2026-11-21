import { describe, it, expect } from 'vitest'
import { renderCheckText } from '../lib/render.mjs'

const RESULT = {
  key: 'BCFR-6784',
  target: { label: 'env TEC' },
  verdict: 'not-included',
  nextAction: 'AWAIT_ENV_UPGRADE',
  hint: 'latest container X includes it',
  prs: [
    {
      repo: 'mstr-kiai/server', number: 15127, method: 'sha', verdict: 'not-included',
      evidence: { image: 'iserver', tag: 't477', deployed: 'bfc5cf732313', compareStatus: 'behind' },
      latest: { verdict: 'included', evidence: { tag: 't480' } },
      action: 'AWAIT_ENV_UPGRADE',
    },
    {
      repo: 'mstr-kiai/mojojs', number: 10752, method: 'fingerprint', verdict: 'unknown',
      evidence: {}, error: 'curl failed', action: 'UNKNOWN',
    },
  ],
}

describe('renderCheckText', () => {
  const text = renderCheckText(RESULT)
  it('heads with the key and target', () => {
    expect(text.split('\n')[0]).toBe('build-inclusion BCFR-6784 on env TEC')
  })
  it('summarises each PR with method, verdict, and evidence', () => {
    expect(text).toContain('mstr-kiai/server#15127  sha  not-included  iserver t477 commit bfc5cf73 (compare behind)')
    expect(text).toContain('    latest: included  t480')
    expect(text).toContain('mstr-kiai/mojojs#10752  fingerprint  unknown  error: curl failed')
  })
  it('names the branch and prints a PR warning when present', () => {
    const withBranch = renderCheckText({
      ...RESULT,
      branch: 'm2612',
      prs: [{ ...RESULT.prs[0], warning: 'PR merged into m2021, but the target runs m2612' }],
    })
    expect(withBranch.split('\n')[0]).toBe('build-inclusion BCFR-6784 on env TEC (branch m2612)')
    expect(withBranch).toContain('    warning: PR merged into m2021, but the target runs m2612')
  })
  it('ends with verdict, next action, and hint', () => {
    expect(text).toContain('verdict: not-included   nextAction: AWAIT_ENV_UPGRADE')
    expect(text.trim().split('\n').at(-1)).toBe('hint: latest container X includes it')
  })
})
