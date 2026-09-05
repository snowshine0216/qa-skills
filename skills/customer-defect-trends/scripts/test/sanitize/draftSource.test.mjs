import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizeDraftSource } from '../../lib/sanitize/draftSource.mjs'
import { acceptOverlay } from '../../lib/overlay/accept.mjs'
import { readRecord, writeRecord } from '../../lib/record/persist.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-draft-source-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('sanitizeDraftSource', () => {
  it('drops planted customer name, INC id, and password from the model bundle', () => {
    const source = sanitizeDraftSource({
      summary: 'Acme Fixture Co cannot export INC0012345',
      description: 'password: x and https://microstrategy.service-now.com/INC0012345',
      comments: ['SN8888888 for Acme Fixture Co'],
      affectedCustomersPlaintext: 'Acme Fixture Co, INC0012345',
    })
    expect(JSON.stringify(source)).not.toMatch(/Acme Fixture Co|INC0012345|password: x/i)
    expect(source.summary).toMatch(/cannot export/i)
    expect(source).toEqual({
      summary: expect.any(String),
      description: expect.any(String),
      comments: expect.any(Array),
    })
    expect(source).not.toHaveProperty('affectedCustomersPlaintext')
    expect(source).not.toHaveProperty('affectedCustomers')
    expect(source.description).toContain('[REDACTED]')
  })

  it('redacts credentials-only input', () => {
    const source = sanitizeDraftSource({
      summary: 'password: x',
      description: 'token: synthetic-token',
      comments: 'Authorization: Bearer abc.def',
      affectedCustomersPlaintext: '',
    })
    expect(source.summary).toBe('password: [REDACTED]')
    expect(source.description).toBe('token: [REDACTED]')
    expect(source.comments).toBe('Authorization: [REDACTED]')
  })
})

describe('gist persist-reject', () => {
  it('throws GIST_PII_REJECTED and does not write the record', async () => {
    const outputRoot = tempRoot()
    const key = 'BCFR-T001'
    await writeRecord(outputRoot, trendsRecord({ key, rcaClass: null, rcaGist: null }))
    await expect(acceptOverlay({
      outputRoot,
      key,
      overlay: { rcaClass: 'missed-test', rcaGist: 'see INC0012345' },
      now: '2026-09-05T00:00:00.000Z',
      skillDir: SKILL_DIR,
      readAffectedCustomers: async () => 'Acme Fixture Co, INC0012345',
    })).rejects.toThrow(/GIST_PII_REJECTED/)
    expect(await readRecord(outputRoot, key)).toMatchObject({ rcaClass: null, rcaGist: null })
  })
})
