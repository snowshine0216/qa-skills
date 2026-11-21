// hand/<slug>/setup.json (SPEC-hand-check F1 shape (b)): what hand-setup.sh runs, written by `hand`
// from the packet's setup / cleanup steps. Pure.
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { selectHandChecks } from '../../lib/hand/select.mjs'
import { handSetupFile, setupPin, setupText } from '../../lib/hand/setupFile.mjs'
import { CLEANUP_STEPS, PASSWORD, PROFILE, SETUP_STEPS, qaItem, setupItem } from './fixtures.mjs'

const groupOf = (item) => selectHandChecks({ current: [item], earlier: [], maxCases: 6 }).selected[0]
const PROFILE_WITH_REPO = { ...PROFILE, network: { proxy: 'http://proxy.test:8888' }, testRepo: { path: '~/Documents/Repository/web-dossier', branch: 'm2021', specRoot: 'tests/wdio' } }

describe('handSetupFile', () => {
  it('carries the case, the Library base URL, the proxy, the saved spec sources, the test repo and the steps', () => {
    const g = groupOf(setupItem({ tcId: 'TC76714' }))
    expect(handSetupFile({ group: g, profile: PROFILE_WITH_REPO, home: '/home/qa' })).toEqual({
      apiVersion: 'automation-review/v1', kind: 'HandSetup', caseId: g.caseId,
      baseUrl: 'https://lib.test/MicroStrategyLibrary/', proxy: 'http://proxy.test:8888',
      specFiles: 'evidence/_spec/7c8d9e0f',
      testRepo: { path: '/home/qa/Documents/Repository/web-dossier', specRoot: 'tests/wdio' },
      setup: SETUP_STEPS, cleanup: CLEANUP_STEPS,
    })
  })

  it('holds no password', () => {
    const g = groupOf(setupItem({ tcId: 'TC76714' }))
    expect(JSON.stringify(handSetupFile({ group: g, profile: PROFILE_WITH_REPO, home: '/home/qa' }))).not.toContain(PASSWORD)
  })

  it('holds no setup account (F1d: its user and password live only in the secrets file)', () => {
    const setupAccount = { user: { value: 'setup_user_91', source: 's' }, password: { value: 'Setup-Pw-6612', source: 's', secret: true } }
    const g = groupOf(setupItem({ tcId: 'TC76714', over: { setupAccount } }))
    expect(JSON.stringify(handSetupFile({ group: g, profile: PROFILE_WITH_REPO, home: '/home/qa' }))).not.toMatch(/setupAccount|setup_user_91|Setup-Pw-6612/)
  })

  it('is null for a check without setup steps, or without a base URL', () => {
    expect(handSetupFile({ group: groupOf(qaItem({ tcId: 'TC1001_01' })), profile: PROFILE_WITH_REPO, home: '/h' })).toBeNull()
    const item = setupItem({ tcId: 'TC76714' })
    const noBase = { ...item, kase: { ...item.kase, baseUrl: { unresolved: 'none' } } }
    expect(handSetupFile({ group: groupOf(noBase), profile: PROFILE_WITH_REPO, home: '/h' })).toBeNull()
  })

  // Security audit H1: hand-setup verifies the file it is given against this pin (in the secrets file).
  it('setupText is the exact bytes hand writes; setupPin holds their sha256 and the fields hand-setup trusts', () => {
    const file = handSetupFile({ group: groupOf(setupItem({ tcId: 'TC76714' })), profile: PROFILE_WITH_REPO, home: '/home/qa' })
    expect(setupText(file)).toBe(`${JSON.stringify(file, null, 2)}\n`)
    expect(setupPin(file)).toEqual({
      sha256: createHash('sha256').update(setupText(file)).digest('hex'),
      baseUrl: file.baseUrl, proxy: file.proxy, specFiles: file.specFiles, testRepo: file.testRepo,
    })
    expect(setupPin(null)).toBeNull()
  })

  it('a profile without a proxy writes proxy null', () => {
    const g = groupOf(setupItem({ tcId: 'TC76714' }))
    expect(handSetupFile({ group: g, profile: { ...PROFILE_WITH_REPO, network: {} }, home: '/h' }).proxy).toBeNull()
  })
})
