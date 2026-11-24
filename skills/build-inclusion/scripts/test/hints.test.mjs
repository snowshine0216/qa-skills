import { describe, it, expect } from 'vitest'
import { nextActionHint, missingEvidence } from '../lib/hints.mjs'

const base = { opts: { env: 'TEC', iosDevice: null, branch: 'm2021' }, latest: { containerVersion: '11.6.1200.0094', iosApp: '/l.app' }, prs: [], missing: [] }

describe('nextActionHint', () => {
  it('VERIFY', () => {
    expect(nextActionHint({ ...base, nextAction: 'VERIFY' })).toMatch(/proceed to verification/)
  })
  it('AWAIT_ENV_UPGRADE on an env defaults to waiting and prints only the plan command', () => {
    const hint = nextActionHint({ ...base, nextAction: 'AWAIT_ENV_UPGRADE' })
    expect(hint).toBe(
      "latest container 11.6.1200.0094 includes it; default is to wait for the env's scheduled upgrade; "
      + 'on-demand upgrade requires owner approval; plan only: bash skills/build-inclusion/scripts/run.sh upgrade --env TEC --version 11.6.1200.0094 --branch m2021',
    )
    expect(hint).not.toContain('--allow-upgrade')
  })
  it('AWAIT_ENV_UPGRADE names the resolved branch, not a fixed m2021', () => {
    const hint = nextActionHint({ ...base, opts: { ...base.opts, branch: 'm2612' }, nextAction: 'AWAIT_ENV_UPGRADE' })
    expect(hint).toMatch(/upgrade --env TEC --version 11\.6\.1200\.0094 --branch m2612$/)
  })
  it('AWAIT_ENV_UPGRADE on a container target', () => {
    expect(nextActionHint({ ...base, opts: { ...base.opts, env: null }, nextAction: 'AWAIT_ENV_UPGRADE' })).toMatch(/test on an env running container 11.6.1200.0094/)
  })
  it('INSTALL_APP without a device', () => {
    expect(nextActionHint({ ...base, nextAction: 'INSTALL_APP' })).toBe(
      'install the latest fetched build: bash skills/mobile-app/scripts/run.sh ios-install --app "/l.app"',
    )
  })
  it('WAITING_FOR_BUILD adds the iOS fetch hint for a mobile PR', () => {
    const prs = [{ mobile: true }]
    expect(nextActionHint({ ...base, prs, nextAction: 'WAITING_FOR_BUILD' })).toMatch(/not BLOCKED.*ios-fetch --branch m2021/)
  })
  it('lists every distinct per-PR action after the precedence winner', () => {
    const prs = [
      { action: 'INSTALL_APP', mobile: true },
      { action: 'AWAIT_ENV_UPGRADE' },
      { action: 'VERIFY' },
      { action: 'AWAIT_ENV_UPGRADE' },
    ]
    const hint = nextActionHint({ ...base, prs, nextAction: 'AWAIT_ENV_UPGRADE' })
    expect(hint).toMatch(/^latest container 11\.6\.1200\.0094 includes it; default is to wait/)
    expect(hint).toContain(' | also INSTALL_APP: install the latest fetched build: ')
    expect(hint.match(/also /g)).toHaveLength(1)
    expect(hint).not.toContain('VERIFY')
  })
  it('orders the extra actions by precedence', () => {
    const prs = [{ action: 'INSTALL_APP' }, { action: 'AWAIT_ENV_UPGRADE' }, { action: 'UNKNOWN' }, { action: 'WAITING_FOR_BUILD' }]
    const hint = nextActionHint({ ...base, prs, missing: ['o/r#1: PR not merged'], nextAction: 'WAITING_FOR_BUILD' })
    const order = [...hint.matchAll(/also ([A-Z_]+):/g)].map((m) => m[1])
    expect(order).toEqual(['UNKNOWN', 'AWAIT_ENV_UPGRADE', 'INSTALL_APP'])
    expect(hint).toContain('also UNKNOWN: missing evidence: o/r#1: PR not merged')
  })
  it('appends every metadata update the PRs need, whatever the action', () => {
    const requires = [{ pr: 'mstr-kiai/binsource#1402', metadataUpdate: '11.06.12.0000' }]
    const hint = nextActionHint({ ...base, requires, nextAction: 'VERIFY' })
    expect(hint).toBe(
      'every PR is in the target; proceed to verification | requires: metadata update to 11.06.12.0000 (mstr-kiai/binsource#1402): '
      + 'a container upgrade does not run it; inclusion says nothing about the env metadata version; run Update Metadata on the env (or confirm it ran) before verifying',
    )
  })
  it('says when a metadata requirement could not be read', () => {
    const requires = [{ pr: 'o/r#1', unknown: 'GitHub sent no patch for A.PDS' }]
    expect(nextActionHint({ ...base, requires, nextAction: 'VERIFY' })).toMatch(/ \| requires: metadata update unknown \(o\/r#1\): GitHub sent no patch for A\.PDS$/)
  })
  it('CONFIRM_IN_UI names the PRs whose strings must be checked in the served UI', () => {
    const prs = [{ repo: 'mstr-kiai/productstrings', number: 17589, action: 'CONFIRM_IN_UI' }, { repo: 'o/r', number: 2, action: 'VERIFY' }]
    expect(nextActionHint({ ...base, prs, nextAction: 'CONFIRM_IN_UI' })).toBe(
      'no build records mstr-kiai/productstrings#17589; confirm each changed string in the served UI (new text shown, old text gone), '
      + 'then verify; not BLOCKED',
    )
  })
  it('UNKNOWN lists the missing evidence', () => {
    expect(nextActionHint({ ...base, missing: ['a', 'b'], nextAction: 'UNKNOWN' })).toBe('missing evidence: a; b')
  })
})

describe('missingEvidence', () => {
  it('names each UNKNOWN PR with its latest or current reason', () => {
    const prs = [
      { repo: 'o/r', number: 1, action: 'UNKNOWN', reason: 'r1' },
      { repo: 'o/r', number: 2, action: 'UNKNOWN', verdict: 'not-included', latest: { error: 'e2' } },
      { repo: 'o/r', number: 3, action: 'VERIFY' },
    ]
    expect(missingEvidence(prs)).toEqual(['o/r#1: r1', 'o/r#2: e2'])
  })
})
