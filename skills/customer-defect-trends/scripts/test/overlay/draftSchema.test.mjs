import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DRAFT_SCHEMA_VERSION,
  listDrafts,
  readDraft,
  validateDraft,
  writeDraft,
} from '../../lib/overlay/draftSchema.mjs'
import { listRecords, writeRecord } from '../../lib/record/persist.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-draft-schema-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const validDraft = (overrides = {}) => ({
  schemaVersion: DRAFT_SCHEMA_VERSION,
  key: 'BCFR-T001',
  deliverySurface: ['Library-Report'],
  capability: ['export'],
  rcaClass: 'missed-test',
  rcaGist: 'Coverage missed the export filter.',
  ...overrides,
})

describe('validateDraft', () => {
  it('accepts a draft that is not a Trends record', () => {
    expect(validateDraft(validDraft())).toMatchObject({
      schemaVersion: DRAFT_SCHEMA_VERSION,
      key: 'BCFR-T001',
    })
  })

  it('rejects forbidden Trends record keys', () => {
    expect(() => validateDraft(validDraft({ summary: 'secret' }))).toThrow(/summary/)
    expect(() => validateDraft(validDraft({ affectedCustomers: 'Acme Fixture Co' }))).toThrow()
    expect(() => validateDraft(validDraft({ hasServiceNowCase: true }))).toThrow()
    expect(() => validateDraft(validDraft({ customers: [] }))).toThrow()
  })
})

describe('writeDraft', () => {
  it('writes drafts/<KEY>.json that projectRecords does not read', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    const path = await writeDraft(outputRoot, validDraft({ key: 'BCFR-T001' }))
    expect(path).toBe(join(outputRoot, 'drafts', 'BCFR-T001.json'))
    expect(existsSync(path)).toBe(true)
    const records = await listRecords(outputRoot)
    const projection = projectRecords(records)
    expect(projection.strip.unlabeled.deliverySurface.unlabeledRate).toBe(1)
    expect(projection.strip.unlabeled.capability.unlabeledRate).toBe(1)
    expect(projection.strip.unlabeled.rcaClass.unlabeledRate).toBe(1)
    const { projection: manager } = await writeManagerProjection(outputRoot)
    expect(manager.strip.unlabeled.deliverySurface.unlabeledRate).toBe(0)
    expect(manager.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Report'])
  })

  it('does not treat a file under drafts/ as a Trends record even if dropped in records/', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T002' }))
    mkdirSync(join(outputRoot, 'drafts'), { recursive: true })
    writeFileSync(
      join(outputRoot, 'drafts', 'BCFR-T002.json'),
      `${JSON.stringify(validDraft({ key: 'BCFR-T002' }), null, 2)}\n`,
    )
    const records = await listRecords(outputRoot)
    expect(records).toHaveLength(1)
    expect(records[0].deliverySurface).toEqual([])
    expect(projectRecords(records).strip.unlabeled.deliverySurface.unlabeledRate).toBe(1)
  })
})

describe('readDraft', () => {
  it('returns the draft when present and null when missing', async () => {
    const outputRoot = tempRoot()
    expect(await readDraft(outputRoot, 'BCFR-T001')).toBeNull()
    await writeDraft(outputRoot, validDraft({ key: 'BCFR-T001' }))
    expect(await readDraft(outputRoot, 'BCFR-T001')).toMatchObject({
      schemaVersion: DRAFT_SCHEMA_VERSION,
      key: 'BCFR-T001',
      deliverySurface: ['Library-Report'],
      capability: ['export'],
      rcaClass: 'missed-test',
    })
  })
})

describe('listDrafts', () => {
  it('returns an empty list when the drafts directory is missing', async () => {
    expect(await listDrafts(tempRoot())).toEqual([])
  })

  it('skips invalid files and sorts valid drafts by key', async () => {
    const outputRoot = tempRoot()
    await writeDraft(outputRoot, validDraft({ key: 'BCFR-T002' }))
    await writeDraft(outputRoot, validDraft({ key: 'BCFR-T001' }))
    writeFileSync(join(outputRoot, 'drafts', 'broken.json'), '{not json')
    writeFileSync(
      join(outputRoot, 'drafts', 'invalid.json'),
      `${JSON.stringify({ key: 'BCFR-T003' }, null, 2)}\n`,
    )
    expect((await listDrafts(outputRoot)).map((draft) => draft.key)).toEqual([
      'BCFR-T001',
      'BCFR-T002',
    ])
  })
})
