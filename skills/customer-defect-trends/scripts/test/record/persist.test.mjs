import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listRecords, recordPath, writeRecord, readRecord } from '../../lib/record/persist.mjs'

const validRecord = (key = 'BCFR-S001') => ({
  schemaVersion: 'customer-defect-trends-record/v2',
  key,
  project: key.split('-')[0],
  defectRelease: '',
  reportBuild: '',
  escalated: false,
  regression: false,
  issueCategory: null,
  deliverySurface: [],
  capability: [],
  rcaClass: null,
  rcaGist: null,
  created: '2026-01-15T10:00:00.000Z',
  firstToDoneAt: null,
  statusCategory: 'new',
  overlay: {
    deliverySurfaceAcceptedAt: null,
    capabilityAcceptedAt: null,
    rcaAcceptedAt: null,
  },
})

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-persist-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('persist', () => {
  it('writes one records/<KEY>.json file via atomic rename', async () => {
    const outputRoot = tempRoot()
    const record = validRecord('BCFR-S001')
    const path = await writeRecord(outputRoot, record)
    expect(path).toBe(join(outputRoot, 'records', 'BCFR-S001.json'))
    expect(recordPath(outputRoot, 'BCFR-S001')).toBe(path)
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(onDisk.key).toBe('BCFR-S001')
    expect(await readRecord(outputRoot, 'BCFR-S001')).toEqual(record)
    expect(readdirSync(join(outputRoot, 'records')).every((name) => !name.endsWith('.tmp'))).toBe(true)
  })

  it('writes one file per key', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, validRecord('BCFR-S001'))
    await writeRecord(outputRoot, validRecord('BCED-S001'))
    expect(readdirSync(join(outputRoot, 'records')).sort()).toEqual(['BCED-S001.json', 'BCFR-S001.json'])
  })

  it('rejects a traversal key before writing', async () => {
    const outputRoot = tempRoot()
    await expect(writeRecord(outputRoot, validRecord('../etc'))).rejects.toThrow()
    expect(() => readdirSync(join(outputRoot, 'records'))).toThrow()
  })

  it('does not write under the module directory', async () => {
    const outputRoot = tempRoot()
    const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '../../lib/record')
    const before = readdirSync(moduleDir)
    await writeRecord(outputRoot, validRecord('BCIN-S001'))
    expect(readdirSync(moduleDir)).toEqual(before)
    expect(readdirSync(outputRoot)).toEqual(['records'])
  })

  it('lists records sorted by key and skips non-json files', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, validRecord('BCFR-S002'))
    await writeRecord(outputRoot, validRecord('BCVE-S001'))
    await writeRecord(outputRoot, validRecord('BCED-S001'))
    writeFileSync(join(outputRoot, 'records', 'notes.txt'), 'not a record')
    writeFileSync(join(outputRoot, 'records', 'BCFR-S001.tmp'), '{}')
    const listed = await listRecords(outputRoot)
    expect(listed.map((record) => record.key)).toEqual(['BCED-S001', 'BCFR-S002', 'BCVE-S001'])
    expect(listed[0]).toEqual(validRecord('BCED-S001'))
  })

  it('returns an empty list when the records directory is missing', async () => {
    expect(await listRecords(tempRoot())).toEqual([])
  })

  it('migrates a v1 on-disk record without reportBuild on read and list', async () => {
    const outputRoot = tempRoot()
    const v1 = {
      schemaVersion: 'customer-defect-trends-record/v1',
      key: 'BCFR-S001',
      project: 'BCFR',
      defectRelease: 'Unscheduled',
      escalated: false,
      regression: false,
      issueCategory: null,
      deliverySurface: ['Library'],
      capability: ['Export'],
      rcaClass: 'missed-test',
      rcaGist: 'coverage missed this path',
      created: '2026-01-15T10:00:00.000Z',
      firstToDoneAt: '2026-02-01T00:00:00.000Z',
      statusCategory: 'done',
      overlay: {
        deliverySurfaceAcceptedAt: '2026-02-02T00:00:00.000Z',
        capabilityAcceptedAt: '2026-02-03T00:00:00.000Z',
        rcaAcceptedAt: '2026-02-04T00:00:00.000Z',
      },
    }
    mkdirSync(join(outputRoot, 'records'), { recursive: true })
    writeFileSync(join(outputRoot, 'records', 'BCFR-S001.json'), JSON.stringify(v1))
    const migrated = await readRecord(outputRoot, 'BCFR-S001')
    expect(migrated).toMatchObject({
      schemaVersion: 'customer-defect-trends-record/v2',
      key: 'BCFR-S001',
      reportBuild: '',
      firstToDoneAt: '2026-02-01T00:00:00.000Z',
      overlay: {
        deliverySurfaceAcceptedAt: '2026-02-02T00:00:00.000Z',
        capabilityAcceptedAt: '2026-02-03T00:00:00.000Z',
        rcaAcceptedAt: '2026-02-04T00:00:00.000Z',
      },
    })
    expect(migrated).not.toHaveProperty('schemaVersion', 'customer-defect-trends-record/v1')
    const listed = await listRecords(outputRoot)
    expect(listed).toHaveLength(1)
    expect(listed[0]).toEqual(migrated)
  })

  it('round-trips a strict v2 record', async () => {
    const outputRoot = tempRoot()
    const record = validRecord('BCFR-S001')
    await writeRecord(outputRoot, record)
    expect(await readRecord(outputRoot, 'BCFR-S001')).toEqual(record)
    expect(await listRecords(outputRoot)).toEqual([record])
  })

  it('still throws when a persisted record has a forbidden key', async () => {
    const outputRoot = tempRoot()
    const forbidden = { ...validRecord('BCFR-S001'), summary: 'nope' }
    mkdirSync(join(outputRoot, 'records'), { recursive: true })
    writeFileSync(join(outputRoot, 'records', 'BCFR-S001.json'), JSON.stringify(forbidden))
    await expect(readRecord(outputRoot, 'BCFR-S001')).rejects.toThrow(/forbidden|must not/i)
    await expect(listRecords(outputRoot)).rejects.toThrow(/forbidden|must not/i)
  })
})
