import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readSecretValues, removeHandSecrets, secretRecord, writeHandSecrets } from '../../lib/hand/secrets.mjs'
import { selectHandChecks } from '../../lib/hand/select.mjs'
import { PASSWORD, qaItem, setupItem } from './fixtures.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-hand-secrets-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const groups = () => selectHandChecks({ current: [qaItem({ tcId: 'TC1001_01' }), qaItem({ tcId: 'TC2002', cluster: 'B#1:bbbb2222' })], earlier: [], maxCases: 6 }).selected
const mode = (path) => statSync(path).mode & 0o777

describe('secretRecord', () => {
  it('holds the caseId, the account user and the password', () => {
    const kase = qaItem().kase
    expect(secretRecord(kase)).toEqual({ caseId: kase.caseId, user: 'qa_user', password: PASSWORD })
  })
})

// F1d: the account the setup call passes, only for a check that runs hand-setup.
const SETUP_PW = 'Setup-Pw-6612'
const SETUP_ACCOUNT = Object.freeze({ user: { value: 'setup_user', source: 'constant:info.mstrUser.credentials.username' }, password: { value: SETUP_PW, source: 'constant:info.mstrUser.credentials.password', secret: true } })
const withSetupAccount = (account = SETUP_ACCOUNT) => setupItem({ over: { setupAccount: account } })

describe('secretRecord: the setup account (F1d)', () => {
  it('adds setupAccount { user, password } for a check that runs hand-setup', () => {
    const { kase, packet } = withSetupAccount()
    expect(secretRecord(kase, packet)).toEqual({ caseId: kase.caseId, user: 'qa_user', password: PASSWORD, setupAccount: { user: 'setup_user', password: SETUP_PW } })
  })

  it('leaves it out when the setup account is unresolved (hand-setup then uses the case account)', () => {
    const { kase, packet } = withSetupAccount({ user: { unresolved: 'need makeCredentials()' }, password: null })
    expect(Object.hasOwn(secretRecord(kase, packet), 'setupAccount')).toBe(false)
  })

  it('adds the setup file pin when given (security audit H1), and leaves it out for null', () => {
    const { kase, packet } = withSetupAccount()
    const pin = { sha256: 'a'.repeat(64), baseUrl: 'https://lib.test/L/', proxy: null, specFiles: 'evidence/_spec/7c8d9e0f', testRepo: { path: '/r', specRoot: 'tests/wdio' } }
    expect(secretRecord(kase, packet, pin).setupFile).toEqual(pin)
    expect(Object.hasOwn(secretRecord(kase, packet, null), 'setupFile')).toBe(false)
  })

  it('leaves it out when the check does not run hand-setup', () => {
    const { kase, packet } = qaItem({ over: { setupAccount: SETUP_ACCOUNT } })
    expect(Object.hasOwn(secretRecord(kase, packet), 'setupAccount')).toBe(false)
  })
})

describe('writeHandSecrets / removeHandSecrets', () => {
  it('writes the setup account into the 0600 secrets file and reads its password back for scrubbing', async () => {
    const [group] = selectHandChecks({ current: [withSetupAccount()], earlier: [], maxCases: 6 }).selected
    const [rel] = await writeHandSecrets(dir, [group])
    expect(mode(join(dir, rel))).toBe(0o600)
    expect(JSON.parse(readFileSync(join(dir, rel), 'utf8')).setupAccount).toEqual({ user: 'setup_user', password: SETUP_PW })
    expect((await readSecretValues(dir)).sort()).toEqual([PASSWORD, SETUP_PW].sort())
  })

  it('writes one 0600 file per selected check in a 0700 hand/secrets folder', async () => {
    const written = await writeHandSecrets(dir, groups())
    expect(written).toEqual(groups().map((g) => `hand/secrets/${g.slug}.json`))
    expect(mode(join(dir, 'hand', 'secrets'))).toBe(0o700)
    for (const rel of written) {
      expect(mode(join(dir, rel))).toBe(0o600)
      expect(JSON.parse(readFileSync(join(dir, rel), 'utf8')).password).toBe(PASSWORD)
    }
  })

  it('reads the secret values back (for scrubbing) and removes the whole folder', async () => {
    await writeHandSecrets(dir, groups())
    expect(await readSecretValues(dir)).toEqual([PASSWORD])
    expect(await removeHandSecrets(dir)).toEqual({ removed: 2 })
    expect(existsSync(join(dir, 'hand', 'secrets'))).toBe(false)
    expect(await removeHandSecrets(dir)).toEqual({ removed: 0 })
    expect(await readSecretValues(dir)).toEqual([])
  })
})
