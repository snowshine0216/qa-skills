import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { acceptOverlay } from '../../lib/overlay/accept.mjs'
import { REVIEW_EVENT_KEYS } from '../../lib/review/schema.mjs'
import { listRecords, readRecord, writeRecord } from '../../lib/record/persist.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { writeDraft } from '../../lib/overlay/draftSchema.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const NOW = '2026-09-05T12:00:00.000Z'
const LATER = '2026-09-05T13:00:00.000Z'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-accept-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const seed = async (outputRoot, overrides = {}) => {
  const record = trendsRecord({ key: 'BCFR-T001', ...overrides })
  await writeRecord(outputRoot, record)
  return record
}

const accept = (outputRoot, overlay, extras = {}) => acceptOverlay({
  outputRoot,
  key: 'BCFR-T001',
  overlay,
  now: NOW,
  skillDir: SKILL_DIR,
  readAffectedCustomers: async () => 'Acme Fixture Co',
  ...extras,
})

describe('acceptOverlay', () => {
  it('ADDs Library-Prompt to the living delivery-surface registry', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    const written = await accept(outputRoot, { deliverySurface: ['Library-Prompt'] })
    expect(written.deliverySurface).toEqual(['Library-Prompt'])
    expect(written.overlay.deliverySurfaceAcceptedAt).toBe(NOW)
    const living = JSON.parse(readFileSync(
      join(outputRoot, 'registries', 'delivery-surface.json'),
      'utf8',
    ))
    expect(living.tokens).toContain('Library-Prompt')
    expect(living.tokens).toContain('Library-Report')
  })

  it('throws when RCA class is set without a gist in this accept', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await expect(accept(outputRoot, { rcaClass: 'missed-test' })).rejects.toThrow(/rcaGist/)
    expect(await readRecord(outputRoot, 'BCFR-T001')).toMatchObject({
      rcaClass: null,
      rcaGist: null,
    })
  })

  it('stores Unknown as absence, not a member', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot, {
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    const written = await accept(outputRoot, { rcaClass: null })
    expect(written.rcaClass).toBeNull()
    expect(written.rcaGist).toBeNull()
    expect(written.overlay.rcaAcceptedAt).toBe(NOW)
    expect(JSON.stringify(written)).not.toMatch(/Unknown/)
  })

  it('partial accept leaves other overlays untouched', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot, {
      deliverySurface: ['Library-Report'],
      overlay: { deliverySurfaceAcceptedAt: '2026-09-01T00:00:00.000Z' },
    })
    const written = await accept(outputRoot, { capability: ['export'] })
    expect(written.deliverySurface).toEqual(['Library-Report'])
    expect(written.overlay.deliverySurfaceAcceptedAt).toBe('2026-09-01T00:00:00.000Z')
    expect(written.capability).toEqual(['export'])
    expect(written.overlay.capabilityAcceptedAt).toBe(NOW)
    expect(written.rcaClass).toBeNull()
    expect(written.overlay.rcaAcceptedAt).toBeNull()
  })

  it('latest accept wins', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await accept(outputRoot, { deliverySurface: ['Library-Prompt'] }, { now: NOW })
    const written = await accept(outputRoot, { deliverySurface: ['Library-Report'] }, { now: LATER })
    expect(written.deliverySurface).toEqual(['Library-Report'])
    expect(written.overlay.deliverySurfaceAcceptedAt).toBe(LATER)
  })

  it('does not call Jira write APIs', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    const request = vi.fn(async (_config, method) => {
      if (method !== 'GET') throw new Error(`unexpected ${method}`)
      return { fields: { customfield_10355: 'Acme Fixture Co' } }
    })
    await acceptOverlay({
      outputRoot,
      key: 'BCFR-T001',
      overlay: {
        rcaClass: 'missed-test',
        rcaGist: 'Coverage missed the export filter.',
      },
      now: NOW,
      skillDir: SKILL_DIR,
      jiraAdapter: { request },
    })
    const writes = request.mock.calls.filter((call) => call[1] === 'PUT' || call[1] === 'POST')
    expect(writes).toHaveLength(0)
    const record = await readRecord(outputRoot, 'BCFR-T001')
    expect(JSON.stringify(record)).not.toContain('Acme Fixture Co')
  })

  it('throws on an unknown RCA class and does not ADD it', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await expect(accept(outputRoot, {
      rcaClass: 'product-code',
      rcaGist: 'not a closed class',
    })).rejects.toThrow(/rcaClass/)
    expect(await readRecord(outputRoot, 'BCFR-T001')).toMatchObject({ rcaClass: null })
    expect(existsSync(join(outputRoot, 'registries', 'delivery-surface.json'))).toBe(false)
  })

  it('appends an audit line without PII and rebuilds the manager projection', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await accept(outputRoot, {
      deliverySurface: ['Library-Prompt'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    const line = readFileSync(join(outputRoot, 'overlay-accepts.jsonl'), 'utf8')
    expect(line).toContain('BCFR-T001')
    expect(line).toContain('Library-Prompt')
    expect(line).not.toContain('Acme Fixture Co')
    expect(line).not.toMatch(/INC0012345/)
    const projection = JSON.parse(readFileSync(
      join(outputRoot, 'projections', 'manager.json'),
      'utf8',
    ))
    expect(projection.strip.unlabeled.deliverySurface.labeled).toBe(1)
  })

  it('keeps raw projectRecords unlabeled and lets writeManagerProjection use drafts until stamp', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    const records = await listRecords(outputRoot)
    expect(projectRecords(records).strip.unlabeled.deliverySurface.unlabeledRate).toBe(1)
    const { projection } = await writeManagerProjection(outputRoot, { skillDir: SKILL_DIR })
    expect(projection.strip.unlabeled.deliverySurface.unlabeledRate).toBe(0)
    expect(projection.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Prompt'])
    await accept(outputRoot, { deliverySurface: ['Library-Report'] })
    const stamped = JSON.parse(readFileSync(
      join(outputRoot, 'projections', 'manager.json'),
      'utf8',
    ))
    expect(stamped.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Report'])
    expect(stamped.rankings.deliverySurface.bars.some((bar) => bar.slug === 'Library-Prompt')).toBe(false)
  })

  it('passes injected jiraConfig to getIssue and rejects ADF customer names in gist', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    const jiraConfig = { baseUrl: 'https://jira.example', email: 'a@b', token: 't' }
    const getIssue = vi.fn(async () => ({
      fields: {
        customfield_10355: {
          type: 'doc',
          version: 1,
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Acme Fixture Co' }] }],
        },
      },
    }))
    await expect(acceptOverlay({
      outputRoot,
      key: 'BCFR-T001',
      overlay: { rcaClass: 'missed-test', rcaGist: 'Acme Fixture Co cannot export' },
      now: NOW,
      skillDir: SKILL_DIR,
      jiraAdapter: { getIssue },
      jiraConfig,
    })).rejects.toThrow(/GIST_PII_REJECTED/)
    expect(getIssue).toHaveBeenCalledWith(jiraConfig, 'BCFR-T001')
    expect(await readRecord(outputRoot, 'BCFR-T001')).toMatchObject({ rcaClass: null, rcaGist: null })
  })

  it('writes judger-feedback when a stamped field differs from the draft', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    await accept(outputRoot, {
      deliverySurface: ['Library-Prompt'],
      capability: ['search'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    const dir = join(outputRoot, 'judger-feedback')
    const names = readdirSync(dir)
    expect(names).toEqual(['BCFR-T001-2026-09-05T12-00-00.000Z.json'])
    const row = JSON.parse(readFileSync(join(dir, names[0]), 'utf8'))
    expect(row.key).toBe('BCFR-T001')
    expect(row.fieldsChanged).toEqual(['capability'])
    expect(row.accepted.capability).toEqual(['search'])
    expect(row.draft.capability).toEqual(['export'])
    expect(JSON.stringify(row)).not.toContain('Acme Fixture Co')
  })

  it('writes no judger-feedback for an unedited stamp without a note', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    await accept(outputRoot, {
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    expect(existsSync(join(outputRoot, 'judger-feedback'))).toBe(false)
    const row = JSON.parse(readFileSync(join(outputRoot, 'reviews', 'events.jsonl'), 'utf8').trim())
    expect(row.outcome).toBe('positive-unchanged')
    expect(row.key).toBe('BCFR-T001')
    for (const key of REVIEW_EVENT_KEYS) expect(row).toHaveProperty(key)
  })

  it('writes judger-feedback when the stamp matches the draft but note is nonempty', async () => {
    const outputRoot = tempRoot()
    await seed(outputRoot)
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    await accept(outputRoot, {
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    }, { note: 'keep the draft; gist needed a comma' })
    const names = readdirSync(join(outputRoot, 'judger-feedback'))
    expect(names).toHaveLength(1)
    const row = JSON.parse(readFileSync(join(outputRoot, 'judger-feedback', names[0]), 'utf8'))
    expect(row.fieldsChanged).toEqual([])
    expect(row.note).toBe('keep the draft; gist needed a comma')
  })
})
