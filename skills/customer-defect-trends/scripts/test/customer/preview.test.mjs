import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ISSUE_PREVIEW_SCHEMA_VERSION,
  issuePreviewPath,
  previewByKey,
  readIssuePreview,
  validateIssuePreview,
  writeIssuePreview,
} from '../../lib/customer/preview.mjs'
import { validateRecord } from '../../lib/record/schema.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-issue-preview-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const entries = [
  {
    key: 'BCFR-T001',
    summary: 'Acme Fixture Co cannot export INC0099999',
    status: 'Waiting for customer',
    customers: ['Acme Fixture Co'],
  },
]

const previewOf = (list = entries) => ({
  schemaVersion: ISSUE_PREVIEW_SCHEMA_VERSION,
  entries: list,
})

describe('issuePreviewPath', () => {
  it('resolves under live/ and never under records/', () => {
    const outputRoot = tempRoot()
    const path = issuePreviewPath(outputRoot)
    expect(path).toBe(join(outputRoot, 'live', 'issue-preview.json'))
    expect(path.endsWith(join('live', 'issue-preview.json'))).toBe(true)
    expect(path.includes('/records/')).toBe(false)
  })
})

describe('writeIssuePreview / readIssuePreview', () => {
  it('roundtrips entries under live/issue-preview.json', async () => {
    const outputRoot = tempRoot()
    await writeIssuePreview(outputRoot, entries)
    const path = issuePreviewPath(outputRoot)
    expect(existsSync(path)).toBe(true)
    expect(existsSync(join(outputRoot, 'records'))).toBe(false)
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(onDisk).toEqual(previewOf())
    expect(await readIssuePreview(outputRoot)).toEqual(previewOf())
  })

  it('returns null when the preview file is missing', async () => {
    expect(await readIssuePreview(tempRoot())).toBeNull()
  })

  it('refuses to write when the resolved path contains /records/', async () => {
    const outputRoot = join(tempRoot(), 'records', 'nested')
    await expect(writeIssuePreview(outputRoot, entries)).rejects.toThrow(/records/)
  })
})

describe('validateIssuePreview', () => {
  it('rejects leftover INC or SN tokens in a display name', () => {
    expect(() => validateIssuePreview(previewOf([
      {
        key: 'BCFR-T001',
        summary: 'export failed',
        status: 'Done',
        customers: ['Acme Fixture Co INC999'],
      },
    ]))).toThrow(/INC|SN|display/i)
  })

  it('rejects hasServiceNowCase on a preview entry', () => {
    expect(() => validateIssuePreview(previewOf([
      { ...entries[0], hasServiceNowCase: true },
    ]))).toThrow(/unexpected key|hasServiceNowCase/i)
  })

  it('rejects a Trends-record-shaped document', () => {
    expect(() => validateIssuePreview(trendsRecord({ key: 'BCFR-T001' }))).toThrow()
  })
})

describe('previewByKey', () => {
  it('indexes entries by key without sharing the source arrays', () => {
    const preview = previewOf()
    const map = previewByKey(preview)
    expect(map.get('BCFR-T001')).toEqual({
      summary: 'Acme Fixture Co cannot export INC0099999',
      status: 'Waiting for customer',
      customers: ['Acme Fixture Co'],
    })
    map.get('BCFR-T001').customers.push('mutated')
    expect(preview.entries[0].customers).toEqual(['Acme Fixture Co'])
    expect(previewByKey(null).size).toBe(0)
  })
})

describe('record schema isolation', () => {
  it('still forbids summary and customers on a Trends record', () => {
    expect(() => validateRecord({ ...trendsRecord(), summary: 'nope' })).toThrow(/forbidden|must not/i)
    expect(() => validateRecord({ ...trendsRecord(), customers: ['Acme Fixture Co'] })).toThrow(
      /forbidden|must not/i,
    )
  })
})
