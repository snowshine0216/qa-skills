import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readSecretValues, removeHandSecrets, secretRecord, writeHandSecrets } from '../../lib/hand/secrets.mjs'
import { selectHandChecks } from '../../lib/hand/select.mjs'
import { PASSWORD, qaItem } from './fixtures.mjs'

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

describe('writeHandSecrets / removeHandSecrets', () => {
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
