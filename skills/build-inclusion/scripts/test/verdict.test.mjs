import { describe, it, expect } from 'vitest'
import {
  verdictFromCompareStatus,
  prAction,
  keyVerdict,
  keyNextAction,
} from '../lib/verdict.mjs'

describe('verdictFromCompareStatus', () => {
  it.each([
    ['ahead', 'included'],
    ['identical', 'included'],
    ['behind', 'not-included'],
    ['diverged', 'not-included'],
    [undefined, 'unknown'],
    ['weird', 'unknown'],
  ])('%s -> %s', (status, expected) => {
    expect(verdictFromCompareStatus(status)).toBe(expected)
  })
})

describe('prAction', () => {
  it('VERIFY when the current target includes the PR', () => {
    expect(prAction({ current: 'included' })).toBe('VERIFY')
  })
  it('UNKNOWN when the current verdict is unknown', () => {
    expect(prAction({ current: 'unknown', latest: 'included' })).toBe('UNKNOWN')
  })
  it('AWAIT_ENV_UPGRADE when the env lacks it and the latest container has it', () => {
    expect(prAction({ current: 'not-included', latest: 'included' })).toBe('AWAIT_ENV_UPGRADE')
  })
  it('INSTALL_APP when a mobile PR is in the latest fetched build', () => {
    expect(prAction({ current: 'not-included', latest: 'included', mobile: true })).toBe('INSTALL_APP')
  })
  it('WAITING_FOR_BUILD when no build has it', () => {
    expect(prAction({ current: 'not-included', latest: 'not-included' })).toBe('WAITING_FOR_BUILD')
  })
  it('CONFIRM_IN_UI when the route has no build evidence and asks for a UI check', () => {
    expect(prAction({ current: 'unknown', ui: true })).toBe('CONFIRM_IN_UI')
  })
  it('UNKNOWN when the latest evidence is missing', () => {
    expect(prAction({ current: 'not-included', latest: 'unknown' })).toBe('UNKNOWN')
    expect(prAction({ current: 'not-included' })).toBe('UNKNOWN')
  })
})

describe('keyVerdict', () => {
  it('included only when every PR is included', () => {
    expect(keyVerdict(['included', 'included'])).toBe('included')
  })
  it('not-included when any PR is not included', () => {
    expect(keyVerdict(['included', 'unknown', 'not-included'])).toBe('not-included')
  })
  it('unknown otherwise', () => {
    expect(keyVerdict(['included', 'unknown'])).toBe('unknown')
    expect(keyVerdict([])).toBe('unknown')
  })
})

describe('keyNextAction', () => {
  it('VERIFY when every PR is verified', () => {
    expect(keyNextAction(['VERIFY', 'VERIFY'])).toBe('VERIFY')
  })
  it('WAITING_FOR_BUILD wins: waiting is required whatever else is unknown', () => {
    expect(keyNextAction(['UNKNOWN', 'WAITING_FOR_BUILD', 'AWAIT_ENV_UPGRADE'])).toBe('WAITING_FOR_BUILD')
  })
  it('UNKNOWN beats an upgrade or install', () => {
    expect(keyNextAction(['AWAIT_ENV_UPGRADE', 'UNKNOWN'])).toBe('UNKNOWN')
  })
  it('AWAIT_ENV_UPGRADE beats INSTALL_APP and VERIFY', () => {
    expect(keyNextAction(['INSTALL_APP', 'AWAIT_ENV_UPGRADE', 'VERIFY'])).toBe('AWAIT_ENV_UPGRADE')
  })
  it('INSTALL_APP beats VERIFY', () => {
    expect(keyNextAction(['VERIFY', 'INSTALL_APP'])).toBe('INSTALL_APP')
  })
  it('CONFIRM_IN_UI beats VERIFY and loses to every other action', () => {
    expect(keyNextAction(['VERIFY', 'CONFIRM_IN_UI'])).toBe('CONFIRM_IN_UI')
    expect(keyNextAction(['CONFIRM_IN_UI', 'INSTALL_APP'])).toBe('INSTALL_APP')
    expect(keyNextAction(['CONFIRM_IN_UI', 'UNKNOWN'])).toBe('UNKNOWN')
  })
  it('UNKNOWN for no PRs', () => {
    expect(keyNextAction([])).toBe('UNKNOWN')
  })
})
