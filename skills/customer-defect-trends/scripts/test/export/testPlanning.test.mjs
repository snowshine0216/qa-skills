import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeCustomerIndex } from '../../lib/customer/index.mjs'
import { assertExportClean, exportTestPlanning } from '../../lib/export/testPlanning.mjs'
import { listRecords, writeRecord } from '../../lib/record/persist.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-export-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('exportTestPlanning', () => {
  it('projects records without names, INC, customfield_10355, or hasServiceNowCase', async () => {
    const outputRoot = tempRoot()
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report'],
        rcaClass: 'missed-test',
        rcaGist: 'coverage note',
      }),
    ]
    await writeRecord(outputRoot, records[0])
    await writeCustomerIndex(outputRoot, [
      { key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true },
    ])
    const payload = exportTestPlanning(await listRecords(outputRoot))
    expect(payload.records.map((row) => row.key)).toEqual(['BCFR-T001'])
    expect(payload.records[0]).toMatchObject({
      key: 'BCFR-T001',
      project: 'BCFR',
      defectRelease: 'Never',
      deliverySurface: ['Library-Report'],
      rcaClass: 'missed-test',
      rcaGist: 'coverage note',
      statusCategory: 'done',
    })
    expect(payload.records[0]).not.toHaveProperty('customers')
    expect(payload.records[0]).not.toHaveProperty('hasServiceNowCase')
    expect(payload.records[0]).not.toHaveProperty('affectedCustomersText')
    expect(payload.records[0]).not.toHaveProperty('summary')
    expect(() => assertExportClean(payload)).not.toThrow()
    expect(JSON.stringify(payload)).not.toMatch(
      /Acme Fixture Co|INC\d+|customfield_10355|hasServiceNowCase/,
    )
  })

  it('assertExportClean throws on leftover ids, field names, and fixture customer text', () => {
    expect(() => assertExportClean({ note: 'INC999' })).toThrow(/INC/)
    expect(() => assertExportClean({ note: 'SN8888888' })).toThrow(/SN/)
    expect(() => assertExportClean({ customfield_10355: 'x' })).toThrow(/customfield_10355/)
    expect(() => assertExportClean({ hasServiceNowCase: true })).toThrow(/hasServiceNowCase/)
    expect(() => assertExportClean({ name: 'Acme Fixture Co' })).toThrow(/Acme Fixture Co/)
  })
})
