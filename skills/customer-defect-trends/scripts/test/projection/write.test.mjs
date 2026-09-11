import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { writeAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { writeCustomerIndex } from '../../lib/customer/index.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { writeDraft } from '../../lib/overlay/draftSchema.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { CALENDAR_POLICY_CAPTION } from '../../lib/projection/health.mjs'
import { MANAGER_SCHEMA_VERSION } from '../../lib/projection/project.mjs'
import { CURRENT_CALENDAR_POLICY } from '../../lib/series/calendarPolicy.mjs'
import {
  loadRegistries,
  managerProjectionPath,
  writeManagerProjection,
} from '../../lib/projection/write.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-write-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const writeStarter = (skillDir, tokens) => {
  mkdirSync(join(skillDir, 'config'), { recursive: true })
  writeFileSync(
    join(skillDir, 'config', 'delivery-surface-starter.json'),
    `${JSON.stringify({ tokens }, null, 2)}\n`,
  )
}

describe('writeManagerProjection', () => {
  it('writes projections/manager.json from persisted records', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T002' }))
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    const { path, projection } = await writeManagerProjection(outputRoot)
    expect(path).toBe(managerProjectionPath(outputRoot))
    expect(path).toBe(join(outputRoot, 'projections', 'manager.json'))
    expect(existsSync(path)).toBe(true)
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(onDisk.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    expect(projection.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    expect(onDisk.strip.population).toBe(2)
    expect(projection.strip.population).toBe(2)
  })

  it('does not invent ranking bars for extra starter tokens', async () => {
    const outputRoot = tempRoot()
    const skillDir = join(outputRoot, 'skill')
    writeStarter(skillDir, ['Library-Report', 'Library-Dashboard', 'Library-Prompt'])
    await writeRecord(outputRoot, trendsRecord({
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
    }))
    const { projection } = await writeManagerProjection(outputRoot, { skillDir })
    expect(projection.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Prompt'])
    expect(projection.rankings.capability.bars).toEqual([])
  })

  it('writes population 0 when the records directory is missing', async () => {
    const outputRoot = tempRoot()
    const { path, projection } = await writeManagerProjection(outputRoot)
    expect(existsSync(path)).toBe(true)
    expect(projection.strip.population).toBe(0)
    expect(JSON.parse(readFileSync(path, 'utf8')).strip.population).toBe(0)
  })

  it('folds live/customer-index.json into customer ranking bars', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeCustomerIndex(outputRoot, [
      { key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true },
    ])
    const { path, projection } = await writeManagerProjection(outputRoot)
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(projection.rankings.customer.bars.map((bar) => bar.label)).toEqual(['Acme Fixture Co'])
    expect(onDisk.rankings.customer.bars.map((bar) => bar.label)).toEqual(['Acme Fixture Co'])
    expect(projection.rankings.customer.reason).toBeUndefined()
    const record = JSON.parse(readFileSync(join(outputRoot, 'records', 'BCFR-T001.json'), 'utf8'))
    expect(record).not.toHaveProperty('customers')
    expect(record).not.toHaveProperty('hasServiceNowCase')
  })

  it('marks customer ranking index-missing when the index file is absent', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    const { projection } = await writeManagerProjection(outputRoot)
    expect(projection.rankings.customer.reason).toBe('index-missing')
    expect(projection.rankings.customer.bars).toEqual([])
    const record = JSON.parse(readFileSync(join(outputRoot, 'records', 'BCFR-T001.json'), 'utf8'))
    expect(record).not.toHaveProperty('customers')
  })

  it('uses draft overlay tokens in ranking and strip until stamp', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeDraft(outputRoot, {
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })
    const { projection } = await writeManagerProjection(outputRoot)
    expect(projection.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Prompt'])
    expect(projection.strip.unlabeled.deliverySurface.unlabeledRate).toBe(0)
    expect(projection.strip.unlabeled.capability.unlabeledRate).toBe(0)
    expect(projection.strip.unlabeled.rcaClass.unlabeledRate).toBe(0)
    const record = JSON.parse(readFileSync(join(outputRoot, 'records', 'BCFR-T001.json'), 'utf8'))
    expect(record.deliverySurface).toEqual([])
    expect(record.rcaClass).toBeNull()
  })

  it('summarizes sidecar decisions when assessments exist and still writes records-only when they do not', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({
      key: 'BCFR-T001',
      rcaClass: 'spec-gap',
      rcaGist: 'Prompt locale decimal behavior is unspecified.',
      overlay: { rcaAcceptedAt: '2026-08-01T00:00:00.000Z' },
    }))
    await writeJsonAtomic(join(outputRoot, 'assessments', 'BCFR-T001.json'), {
      key: 'BCFR-T001',
      snapshotId: 'snap-1',
      outcome: 'classified',
      proposed: { rca: { value: 'missed-test' } },
    })
    const { projection } = await writeManagerProjection(outputRoot)
    expect(projection.decisions.rca.conflicted).toEqual({ count: 1, denominator: 1 })
    expect(projection.rca.rows.find((row) => row.rcaClass === 'spec-gap').count).toBe(0)
    expect(projection.strip.unlabeled.rcaClass.labeled).toBe(1)
  })

  it('keeps featuresReleased at 0 without deliveryIndexDir or delivery', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' }))
    mkdirSync(join(outputRoot, 'cqt'), { recursive: true })
    writeFileSync(
      join(outputRoot, 'cqt', 'index-25.12.json'),
      `${JSON.stringify({ features: [{ featureKey: 'FEAT-1' }, { featureKey: 'FEAT-2' }] }, null, 2)}\n`,
    )
    const { projection } = await writeManagerProjection(outputRoot)
    expect(projection.releases.calendar.buckets[0]).toMatchObject({
      name: '25.12',
      featuresReleased: 0,
      churnLoc: null,
    })
  })

  it('attaches featuresReleased from deliveryIndexDir CQT index files', async () => {
    const outputRoot = tempRoot()
    const deliveryIndexDir = join(outputRoot, 'cqt-index')
    mkdirSync(deliveryIndexDir, { recursive: true })
    writeFileSync(
      join(deliveryIndexDir, 'index-25.12.json'),
      `${JSON.stringify({
        release: '25.12',
        featureCount: 409,
        features: Array.from({ length: 18 }, (_, i) => ({ featureKey: `FEAT-${i + 1}`, count: 1 })),
      }, null, 2)}\n`,
    )
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' }))
    const { projection } = await writeManagerProjection(outputRoot, { deliveryIndexDir })
    expect(projection.releases.calendar.buckets[0]).toMatchObject({
      name: '25.12',
      featuresReleased: 18,
      churnLoc: null,
    })
  })

  it('lets a 31-row Feature sidecar win over deliveryIndexDir CQT 18', async () => {
    const outputRoot = tempRoot()
    const deliveryIndexDir = join(outputRoot, 'cqt-index')
    mkdirSync(deliveryIndexDir, { recursive: true })
    writeFileSync(
      join(deliveryIndexDir, 'index-25.12.json'),
      `${JSON.stringify({
        release: '25.12',
        featureCount: 409,
        features: Array.from({ length: 18 }, (_, i) => ({ featureKey: `CQT-${i + 1}`, count: 1 })),
      }, null, 2)}\n`,
    )
    mkdirSync(join(outputRoot, 'cohorts', '25.12'), { recursive: true })
    writeFileSync(
      join(outputRoot, 'cohorts', '25.12', 'features.json'),
      `${JSON.stringify({
        release: '25.12',
        cohortId: 'jira-release-25.12',
        features: Array.from({ length: 31 }, (_, i) => ({
          key: `FEAT-${i + 1}`,
          summary: `Feature ${i + 1}`,
          release: '25.12',
          defectKeys: [],
          outcome: 'unresolved',
        })),
      }, null, 2)}\n`,
    )
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' }))
    const { projection } = await writeManagerProjection(outputRoot, { deliveryIndexDir })
    expect(projection.releases.calendar.buckets[0]).toMatchObject({
      name: '25.12',
      featuresReleased: 31,
      churnLoc: null,
    })
    expect(projection.features.rows).toHaveLength(31)
  })

  it('prefers options.delivery over deliveryIndexDir', async () => {
    const outputRoot = tempRoot()
    const deliveryIndexDir = join(outputRoot, 'cqt-index')
    mkdirSync(deliveryIndexDir, { recursive: true })
    writeFileSync(
      join(deliveryIndexDir, 'index-25.12.json'),
      `${JSON.stringify({ features: [{ featureKey: 'FEAT-1' }, { featureKey: 'FEAT-2' }] }, null, 2)}\n`,
    )
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' }))
    const { projection } = await writeManagerProjection(outputRoot, {
      deliveryIndexDir,
      delivery: { featuresByCalendar: { '25.12': 18 } },
    })
    expect(projection.releases.calendar.buckets[0]).toMatchObject({
      name: '25.12',
      featuresReleased: 18,
      churnLoc: null,
    })
  })

  it('loads analytics/metrics.json onto the manager payload with the same snapshotId and no leakage', async () => {
    const outputRoot = tempRoot()
    const snapshotId = 'snap-write-analytics'
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeAnalyticsSnapshot(outputRoot, computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    }))
    const { projection } = await writeManagerProjection(outputRoot, {
      pointer: { snapshotId, reviewRevision: 1 },
    })
    expect(projection.analytics.snapshotId).toBe(snapshotId)
    expect(projection.analytics.metrics.some((row) => row.metricId === 'test-customer-defect-ratio')).toBe(true)
    expect(JSON.stringify(projection.analytics)).not.toMatch(
      /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/,
    )
    expect(projection.health.calendarPolicyCaption).toBe(CALENDAR_POLICY_CAPTION)
    expect(projection.health.calendarPolicyVersion).toBe(CURRENT_CALENDAR_POLICY)
    expect(projection.health.snapshotId).toBe(snapshotId)
  })

  it('leaves features null when no cohort sidecar exists', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    const { projection } = await writeManagerProjection(outputRoot)
    expect(projection.features).toBeNull()
  })

  it('loads planted cohorts/25.12/features.json onto the manager projection', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    mkdirSync(join(outputRoot, 'cohorts', '25.12'), { recursive: true })
    writeFileSync(
      join(outputRoot, 'cohorts', '25.12', 'features.json'),
      `${JSON.stringify({
        release: '25.12',
        cohortId: 'jira-release-25.12',
        features: [
          {
            key: 'FEAT-1',
            summary: 'One',
            release: '25.12',
            defectKeys: ['T-1', 'T-2'],
            outcome: 'unresolved',
          },
          {
            key: 'FEAT-2',
            summary: 'Two',
            release: '25.12',
            defectKeys: ['T-3'],
            outcome: 'unresolved',
          },
        ],
      }, null, 2)}\n`,
    )
    mkdirSync(join(outputRoot, 'cohorts', 'not-a-release'), { recursive: true })
    writeFileSync(
      join(outputRoot, 'cohorts', 'not-a-release', 'features.json'),
      `${JSON.stringify({ release: 'not-a-release', features: [{ key: 'SKIP' }] }, null, 2)}\n`,
    )
    const { projection } = await writeManagerProjection(outputRoot)
    expect(projection.features.rows).toHaveLength(2)
    expect(projection.features.release).toBe('25.12')
    expect(projection.features.cohortId).toBe('jira-release-25.12')
    expect(projection.features.releases).toEqual(['25.12'])
    expect(projection.features.rows.map((row) => row.key)).toEqual(['FEAT-1', 'FEAT-2'])
    expect(projection.features.rows.map((row) => row.prs)).toEqual([[], []])
  })

  it('merges planted cohorts/25.12/prs.json onto Feature rows', async () => {
    const outputRoot = tempRoot()
    await writeRecord(outputRoot, trendsRecord({ key: 'BCFR-T001' }))
    mkdirSync(join(outputRoot, 'cohorts', '25.12'), { recursive: true })
    writeFileSync(
      join(outputRoot, 'cohorts', '25.12', 'features.json'),
      `${JSON.stringify({
        release: '25.12',
        cohortId: 'jira-release-25.12',
        features: [
          {
            key: 'FEAT-1',
            summary: 'One',
            release: '25.12',
            defectKeys: ['T-1'],
            outcome: 'unresolved',
          },
          {
            key: 'FEAT-2',
            summary: 'Two',
            release: '25.12',
            defectKeys: [],
            outcome: 'unresolved',
          },
        ],
      }, null, 2)}\n`,
    )
    writeFileSync(
      join(outputRoot, 'cohorts', '25.12', 'prs.json'),
      `${JSON.stringify({
        release: '25.12',
        cohortId: 'jira-release-25.12',
        features: [
          {
            key: 'FEAT-1',
            storyKeys: ['STORY-1'],
            prs: [{
              url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
              owner: 'mstr-kiai',
              repo: 'web-dossier',
              number: 42,
            }],
          },
          {
            key: 'FEAT-2',
            storyKeys: [],
            prs: [],
          },
        ],
      }, null, 2)}\n`,
    )
    const { projection } = await writeManagerProjection(outputRoot)
    expect(projection.features.rows.find((row) => row.key === 'FEAT-1')).toMatchObject({
      storyKeys: ['STORY-1'],
      prs: [{
        url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
        owner: 'mstr-kiai',
        repo: 'web-dossier',
        number: 42,
      }],
    })
    expect(projection.features.rows.find((row) => row.key === 'FEAT-2').prs).toEqual([])
  })
})

describe('loadRegistries', () => {
  it('falls back to starter delivery-surface tokens and empty capability', async () => {
    const outputRoot = tempRoot()
    const skillDir = join(outputRoot, 'skill')
    writeStarter(skillDir, ['Library-Report', 'Library-Dashboard'])
    expect(await loadRegistries({ outputRoot, skillDir })).toEqual({
      deliverySurface: ['Library-Report', 'Library-Dashboard'],
      capability: [],
    })
  })

  it('prefers living registry files over starter tokens', async () => {
    const outputRoot = tempRoot()
    const skillDir = join(outputRoot, 'skill')
    writeStarter(skillDir, ['Library-Report'])
    mkdirSync(join(outputRoot, 'registries'), { recursive: true })
    writeFileSync(
      join(outputRoot, 'registries', 'delivery-surface.json'),
      `${JSON.stringify({ tokens: ['Workstation-Report'] }, null, 2)}\n`,
    )
    writeFileSync(
      join(outputRoot, 'registries', 'capability.json'),
      `${JSON.stringify({ tokens: ['export'] }, null, 2)}\n`,
    )
    expect(await loadRegistries({ outputRoot, skillDir })).toEqual({
      deliverySurface: ['Workstation-Report'],
      capability: ['export'],
    })
  })
})
