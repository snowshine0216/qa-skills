import { describe, it, expect } from 'vitest'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import { contractDigest } from '../../lib/contract/paths.mjs'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

describe('planDigest', () => {
  it('hashes NIST FIPS 180-2 "abc" as lowercase sha256', () => {
    expect(planDigest('abc')).toBe(
      'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('hashes the empty string to the well-known empty digest', () => {
    expect(planDigest('')).toBe(
      'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })

  it('does not strip a trailing newline (no canonicalization)', () => {
    expect(planDigest('hello')).toBe(
      'sha256:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    )
    expect(planDigest('hello\n')).toBe(
      'sha256:5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03',
    )
  })

  it('differs from the canonical contract digest of a rendered plan', () => {
    const contract = loadContractFixture('tc-shape')
    const markdown = renderAutomationPlan({
      contract,
      parsed: { feature: 'BCIN-9122' },
      task: {
        env: 'pq2sm',
        env_url: ENV_URLS.pq2sm,
        automation_user: 'tqmsuser',
      },
    })
    expect(contractDigest(contract)).not.toBe(planDigest(markdown))
  })

  it('does not change the contract digest when skip bullets are rendered', () => {
    const contract = loadContractFixture('tc-shape')
    const skips = [{
      change_id: 'PR-13466',
      surface: 'iServer',
      reason: 'iServer is not Library; qa-wdio-author authors Library WDIO only',
    }]
    const withSkips = renderAutomationPlan({
      contract,
      parsed: { feature: 'BCIN-9122' },
      task: { env: 'pq2sm', env_url: ENV_URLS.pq2sm, automation_user: 'tqmsuser' },
      skips,
    })
    expect(withSkips).toContain('## Skips')
    expect(contractDigest(contract)).toBe(contractDigest(loadContractFixture('tc-shape')))
    expect(contractDigest(contract)).not.toBe(planDigest(withSkips))
  })
})
