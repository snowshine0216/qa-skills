import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  CUSTOMER_INDEX_SCHEMA_VERSION,
  customerIndexPath,
  indexByKey,
  readCustomerIndex,
  validateCustomerIndex,
  writeCustomerIndex,
} from '../../lib/customer/index.mjs'
import { validateRecord } from '../../lib/record/schema.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-customer-index-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const entries = [
  { key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true },
]

const indexOf = (list = entries) => ({
  schemaVersion: CUSTOMER_INDEX_SCHEMA_VERSION,
  entries: list,
})

describe('customerIndexPath', () => {
  it('resolves under live/ and never under records/', () => {
    const outputRoot = tempRoot()
    const path = customerIndexPath(outputRoot)
    expect(path).toBe(join(outputRoot, 'live', 'customer-index.json'))
    expect(path.endsWith(join('live', 'customer-index.json'))).toBe(true)
    expect(path.includes('/records/')).toBe(false)
  })
})

describe('writeCustomerIndex / readCustomerIndex', () => {
  it('roundtrips entries under live/customer-index.json', async () => {
    const outputRoot = tempRoot()
    await writeCustomerIndex(outputRoot, entries)
    const path = customerIndexPath(outputRoot)
    expect(existsSync(path)).toBe(true)
    expect(existsSync(join(outputRoot, 'records'))).toBe(false)
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(onDisk).toEqual(indexOf())
    expect(await readCustomerIndex(outputRoot)).toEqual(indexOf())
  })

  it('returns null when the index file is missing', async () => {
    expect(await readCustomerIndex(tempRoot())).toBeNull()
  })

  it('refuses to write when the resolved path contains /records/', async () => {
    const outputRoot = join(tempRoot(), 'records', 'nested')
    await expect(writeCustomerIndex(outputRoot, entries)).rejects.toThrow(/records/)
  })
})

describe('validateCustomerIndex', () => {
  it('rejects leftover INC or SN tokens in a display name', () => {
    expect(() => validateCustomerIndex(indexOf([
      { key: 'BCFR-T001', customers: ['Acme Fixture Co INC999'], hasServiceNowCase: false },
    ]))).toThrow(/INC|SN|display/i)
  })

  it('rejects a Trends-record-shaped document', () => {
    expect(() => validateCustomerIndex(trendsRecord({ key: 'BCFR-T001' }))).toThrow()
  })
})

describe('indexByKey', () => {
  it('maps keys to customer lists and returns an empty map for a missing index', () => {
    const map = indexByKey(indexOf())
    expect(map.get('BCFR-T001')).toEqual({
      customers: ['Acme Fixture Co'],
      hasServiceNowCase: true,
    })
    expect(indexByKey(null).size).toBe(0)
  })
})

describe('record schema isolation', () => {
  it('still forbids customers on a Trends record', () => {
    expect(() => validateRecord({ ...trendsRecord(), customers: ['Acme Fixture Co'] })).toThrow(
      /forbidden|must not/i,
    )
  })
})
