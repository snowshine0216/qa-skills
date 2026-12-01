import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, statSync, writeFileSync, chmodSync, existsSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadDotenv } from '../../env.mjs'
import { credentialKey } from '../keys.mjs'
import { envPathOf, forgetCredential, listCredentials, readCredential, saveCredentials } from '../storeIo.mjs'

const setup = (initial) => {
  const dir = mkdtempSync(join(tmpdir(), 'cs-io-'))
  const envPath = join(dir, '.env')
  if (initial !== undefined) writeFileSync(envPath, initial)
  return { dir, envPath, indexPath: join(dir, 'output', 'credentials.json') }
}
const rec = (o = {}) => ({ host: 'h.example.com', user: 'u1', role: 'ci', password: 'Pw #1 "x"', source: 'job#5', ...o })
const KEY = credentialKey({ host: 'h.example.com', user: 'u1' })
const now = () => new Date('2026-11-26T00:00:00Z')

describe('saveCredentials', () => {
  it('creates a missing .env at 0600 and keeps outside lines byte-identical', async () => {
    const s = setup()
    await saveCredentials({ ...s, records: [rec()], now })
    expect(statSync(s.envPath).mode & 0o777).toBe(0o600)
    const outside = '# my\nTOKEN=abc  \n\n'
    writeFileSync(s.envPath, outside + readFileSync(s.envPath, 'utf8') + 'AFTER=1 # x\n')
    await saveCredentials({ ...s, records: [rec({ password: 'new' })], now })
    const text = readFileSync(s.envPath, 'utf8')
    expect(text.startsWith(outside)).toBe(true)
    expect(text.endsWith('AFTER=1 # x\n')).toBe(true)
    expect(loadDotenv(s.envPath)[KEY]).toBe('new')
  })
  it('rotates, and an unchanged value writes nothing', async () => {
    const s = setup('A=1\n')
    expect((await saveCredentials({ ...s, records: [rec()], now })).changed).toEqual([{ key: KEY, action: 'added' }])
    const before = readFileSync(s.envPath, 'utf8')
    const mtime = statSync(s.envPath).mtimeMs
    expect((await saveCredentials({ ...s, records: [rec()], now })).changed).toEqual([])
    expect(statSync(s.envPath).mtimeMs).toBe(mtime)
    expect(readFileSync(s.envPath, 'utf8')).toBe(before)
    expect((await saveCredentials({ ...s, records: [rec({ password: 'p2' })], now })).changed).toEqual([{ key: KEY, action: 'rotated' }])
    expect(await readCredential({ envPath: s.envPath, key: KEY })).toBe('p2')
  })
  it('tightens a loose mode, keeps a stricter one', async () => {
    const s = setup('A=1\n')
    chmodSync(s.envPath, 0o644)
    await saveCredentials({ ...s, records: [rec()], now })
    expect(statSync(s.envPath).mode & 0o777).toBe(0o600)
    chmodSync(s.envPath, 0o400)
    await saveCredentials({ ...s, records: [rec({ password: 'z' })], now })
    expect(statSync(s.envPath).mode & 0o777).toBe(0o400)
  })
  it('lands two parallel saves', async () => {
    const s = setup('A=1\n')
    await Promise.all([1, 2, 3, 4].map((n) => saveCredentials({ ...s, records: [rec({ user: `u${n}`, password: `p${n}` })], now })))
    const env = loadDotenv(s.envPath)
    ;[1, 2, 3, 4].forEach((n) => expect(env[credentialKey({ host: 'h.example.com', user: `u${n}` })]).toBe(`p${n}`))
    expect(existsSync(`${s.envPath}.areview-lock`)).toBe(false)
    expect((await listCredentials(s)).length).toBe(4)
  })
  it('skips empty or unresolved records; the index has no password', async () => {
    const s = setup()
    const r = await saveCredentials({ ...s, records: [rec({ password: '' }), rec({ host: '' }), rec({ user: '' })], now })
    expect(r.changed).toEqual([])
    await saveCredentials({ ...s, records: [rec({ password: 'SECRET-VALUE-9' })], now })
    const index = readFileSync(s.indexPath, 'utf8')
    expect(index).not.toContain('SECRET-VALUE-9')
    expect(JSON.parse(index)).toEqual([{ key: KEY, host: 'h.example.com', user: 'u1', role: 'ci', source: 'job#5', updatedAt: '2026-11-26T00:00:00.000Z' }])
  })
  it('reads a plain line and forgets a key', async () => {
    const s = setup('PLAIN_KEY=abc\n')
    expect(await readCredential({ envPath: s.envPath, key: 'PLAIN_KEY' })).toBe('abc')
    await saveCredentials({ ...s, records: [rec()], now })
    expect((await forgetCredential({ ...s, key: KEY })).removed).toBe(true)
    expect(await readCredential({ envPath: s.envPath, key: KEY })).toBeNull()
    expect(await listCredentials(s)).toEqual([])
    expect(readFileSync(s.envPath, 'utf8')).toContain('PLAIN_KEY=abc')
  })
  it('envPathOf honours QA_SKILLS_MAIN_ROOT', () => {
    const s = setup()
    try {
      expect(envPathOf({ env: { QA_SKILLS_MAIN_ROOT: s.dir } })).toBe(join(realpathSync(s.dir), '.env'))
    } finally {
      rmSync(s.dir, { recursive: true, force: true })
    }
  })
})
