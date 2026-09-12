import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { writeIntroductionDraft } from '../../lib/introduction/draftSchema.mjs'
import { INTRODUCTION_SCHEMA_VERSION, introductionStampPath } from '../../lib/introduction/schema.mjs'
import { writeLineage } from '../../lib/introduction/lineage.mjs'
import { resumeTagIntroductions, tagIntroductions } from '../../lib/introduction/spawn.mjs'
import { writeDraft } from '../../lib/overlay/draftSchema.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { resolvePublishedRoot } from '../../lib/refresh/resolve.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SNAPSHOT_ID = 'snap-intro-1'
const RELEASE = '25.12'
const PII = /Acme Fixture Co|INC0099999|SN8888888/i
const FEATURE = {
  key: 'BCIN-157',
  summary: 'Export filter for Library-Report',
  release: RELEASE,
  defectKeys: [],
  outcome: 'unresolved',
}

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-introduction-spawn-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  delete process.env.TEST_SPAWN_OUTPUT_MODE
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const decemberRecord = (key, extras = {}) => trendsRecord({
  key,
  reportBuild: 'MicroStrategy ONE December 2025',
  rcaClass: 'missed-test',
  rcaGist: 'Coverage missed the export filter.',
  ...extras,
})

const introductionDraftNames = (outputRoot) => {
  const dir = join(outputRoot, 'drafts', 'introductions')
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.endsWith('.json')).toSorted()
}

const seed = async ({
  outputRoot,
  records,
  features = [FEATURE],
  prs,
} = {}) => {
  await writeCurrent(outputRoot, {
    snapshotId: SNAPSHOT_ID,
    publishedAt: '2026-09-10T00:00:00.000Z',
    refreshStatus: 'published',
    fullRefreshComplete: true,
  })
  const publishedRoot = snapshotDir(outputRoot, SNAPSHOT_ID)
  await Promise.all(records.map((record) => writeRecord(publishedRoot, record)))
  await writeJsonAtomic(join(publishedRoot, 'cohorts', RELEASE, 'features.json'), {
    release: RELEASE,
    cohortId: 'jira-release-25.12',
    features,
  })
  if (prs !== undefined) {
    await writeJsonAtomic(join(publishedRoot, 'cohorts', RELEASE, 'prs.json'), prs)
  }
  return publishedRoot
}

const cohortRecords = () => [
  decemberRecord('BCFR-T001'),
  decemberRecord('BCFR-T002', {
    rcaClass: 'no-test',
    rcaGist: 'Export had no coverage.',
  }),
  trendsRecord({
    key: 'BCFR-T099',
    reportBuild: 'MicroStrategy ONE November 2025',
    rcaClass: 'spec-gap',
    rcaGist: 'Spec never covered the November path.',
  }),
]

describe('tagIntroductions', () => {
  it('writes a spawn manifest and does not write drafts', async () => {
    const outputRoot = tempRoot()
    await seed({ outputRoot, records: cohortRecords() })
    const { manifestPath, keys } = await tagIntroductions({ outputRoot, release: RELEASE })
    expect(keys).toEqual(['BCFR-T001', 'BCFR-T002'])
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.source_kind).toBe('customer-defect-trends-introduction-draft')
    expect(manifest.requests[0].dispatch.agentName).toBe('customer-defect-trends-introduction-drafter')
    const task = manifest.requests[0].dispatch.args.task
    expect(task).toContain('BCFR-T001')
    expect(task).toContain('BCIN-157')
    expect(task).toContain('Coverage missed the export filter.')
    expect(task).not.toContain('BCFR-T099')
    expect(task).not.toMatch(PII)
    expect(introductionDraftNames(outputRoot)).toEqual([])
  })

  it('chunks 26 C keys into 25 + 1 requests', async () => {
    const outputRoot = tempRoot()
    const records = Array.from({ length: 26 }, (_, index) => (
      decemberRecord(`BCFR-K${String(index + 1).padStart(3, '0')}`)
    ))
    await seed({ outputRoot, records })
    const { manifestPath } = await tagIntroductions({ outputRoot, release: RELEASE })
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests).toHaveLength(2)
    expect(manifest.requests[0].dispatch.args.output_file).toBe('work/batch-001.json')
    expect(manifest.requests[0].dispatch.args.keys).toHaveLength(25)
    expect(manifest.requests[1].dispatch.args.output_file).toBe('work/batch-002.json')
    expect(manifest.requests[1].dispatch.args.keys).toEqual(['BCFR-K026'])
  })

  it('inlines overlay-draft RCA when the record overlay is still null', async () => {
    const outputRoot = tempRoot()
    await seed({
      outputRoot,
      records: [decemberRecord('BCFR-T001', { rcaClass: null, rcaGist: null })],
    })
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    const { manifestPath } = await tagIntroductions({ outputRoot, release: RELEASE })
    const task = JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.args.task
    expect(task).toContain('Coverage missed the export filter.')
    expect(task).not.toMatch(PII)
  })

  it('inlines Feature summaries and PR urls when the prs sidecar is present', async () => {
    const outputRoot = tempRoot()
    await seed({
      outputRoot,
      records: cohortRecords(),
      prs: {
        release: RELEASE,
        cohortId: 'jira-release-25.12',
        features: [{
          key: 'BCIN-157',
          storyKeys: ['STORY-1'],
          prs: [{
            url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
            owner: 'mstr-kiai',
            repo: 'web-dossier',
            number: 42,
          }],
        }],
      },
    })
    const { manifestPath } = await tagIntroductions({ outputRoot, release: RELEASE })
    const task = JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.args.task
    expect(task).toContain('Export filter for Library-Report')
    expect(task).toContain('https://github.com/mstr-kiai/web-dossier/pull/42')
    expect(task).toContain('## Pull requests')
  })

  it('keeps only regression keys when regressionOnly is set and inlines lineage source', async () => {
    const outputRoot = tempRoot()
    const records = Array.from({ length: 26 }, (_, index) => (
      decemberRecord(`BCFR-K${String(index + 1).padStart(3, '0')}`, {
        regression: index < 2,
      })
    ))
    await seed({ outputRoot, records })
    await writeLineage(outputRoot, {
      key: 'BCFR-K001',
      source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
    })
    const { manifestPath, keys } = await tagIntroductions({
      outputRoot,
      release: RELEASE,
      regressionOnly: true,
    })
    expect(keys).toEqual(['BCFR-K001', 'BCFR-K002'])
    const task = JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.args.task
    expect(task).toContain('"regression": true')
    expect(task).toContain('"id": "BCIN-9122"')
    expect(task).not.toContain('BCFR-K003')
  })
})

describe('resumeTagIntroductions', () => {
  it('throws when a listed batch file is missing and writes no drafts', async () => {
    const outputRoot = tempRoot()
    await seed({ outputRoot, records: cohortRecords() })
    await tagIntroductions({ outputRoot, release: RELEASE })
    await expect(resumeTagIntroductions({ outputRoot })).rejects.toThrow(
      /missing introduction draft batch: work\/batch-001\.json/,
    )
    expect(introductionDraftNames(outputRoot)).toEqual([])
  })

  it('materialize writes unresolved drafts and does not stamp introductions', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await seed({ outputRoot, records: cohortRecords() })
    await tagIntroductions({ outputRoot, release: RELEASE, key: 'BCFR-T001' })
    process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
    const { written } = await resumeTagIntroductions({ outputRoot })
    expect(written).toEqual(['BCFR-T001'])
    expect(introductionDraftNames(outputRoot)).toEqual(['BCFR-T001.json'])
    const draft = JSON.parse(readFileSync(
      join(outputRoot, 'drafts', 'introductions', 'BCFR-T001.json'),
      'utf8',
    ))
    expect(draft).toMatchObject({
      schemaVersion: INTRODUCTION_SCHEMA_VERSION,
      key: 'BCFR-T001',
      release: RELEASE,
      introducedByFeature: null,
      decision: 'unresolved',
    })
    expect(draft.gist.length).toBeGreaterThan(0)
    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, 'BCFR-T001'))).toBe(false)
    const { publishedRoot: resolved } = await resolvePublishedRoot(outputRoot)
    expect(existsSync(join(resolved, 'cohorts', RELEASE, 'introductions', 'BCFR-T001.json'))).toBe(false)
  })

  it('does not treat an existing draft as an accepted stamp', async () => {
    const outputRoot = tempRoot()
    await seed({ outputRoot, records: cohortRecords() })
    await writeIntroductionDraft(outputRoot, {
      schemaVersion: INTRODUCTION_SCHEMA_VERSION,
      key: 'BCFR-T001',
      release: RELEASE,
      introducedByFeature: null,
      decision: 'unresolved',
      gist: 'Need more evidence to match a Feature.',
    })
    const { keys } = await tagIntroductions({ outputRoot, release: RELEASE, key: 'BCFR-T001' })
    expect(keys).toEqual(['BCFR-T001'])
  })
})
