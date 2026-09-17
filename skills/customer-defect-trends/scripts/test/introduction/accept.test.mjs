import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildReleaseCohort } from '../../lib/analytics/releaseCohort.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { readAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { analyticsMetricsPath } from '../../lib/analytics/paths.mjs'
import { acceptIntroduction } from '../../lib/introduction/accept.mjs'
import { lineageHistoryPath } from '../../lib/introduction/lineage.mjs'
import {
  INTRODUCTION_SCHEMA_VERSION,
  introductionStampPath,
} from '../../lib/introduction/schema.mjs'
import {
  listIntroductionDrafts,
  writeIntroductionDraft,
} from '../../lib/introduction/draftSchema.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { writeRecord, readRecord } from '../../lib/record/persist.mjs'
import { persistRefreshAnalytics } from '../../lib/refresh/analyticsWrite.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { refreshLockPath } from '../../lib/refresh/lock.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const SNAPSHOT_ID = 'snap-intro-1'
const RELEASE = '25.12'
const C1 = 'BCFR-C001'
const C2 = 'BCFR-C002'
const GIST = 'Coverage missed the export filter.'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-intro-accept-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const customerRecord = (key) => trendsRecord({
  key,
  reportBuild: 'MicroStrategy ONE December 2025',
  rcaClass: 'missed-test',
  rcaGist: GIST,
})

const sidecarBody = () => ({
  release: RELEASE,
  cohortId: 'jira-release-25.12',
  features: [
    { key: 'FEAT-1', summary: 'One', release: RELEASE, defectKeys: ['T-1'], outcome: 'unresolved' },
    { key: 'FEAT-2', summary: 'Two', release: RELEASE, defectKeys: ['T-2'], outcome: 'unresolved' },
  ],
})

const observedEscapes = (publishedRoot) => {
  const metrics = JSON.parse(readFileSync(analyticsMetricsPath(publishedRoot), 'utf8'))
  return metrics.find((row) => row.metricId === 'changes-with-observed-escapes')
}

const readSidecar = (publishedRoot) => JSON.parse(
  readFileSync(join(publishedRoot, 'cohorts', RELEASE, 'features.json'), 'utf8'),
)

const outcomeOf = (sidecar, key) => sidecar.features.find((row) => row.key === key).outcome

async function plantPublished(outputRoot) {
  await writeCurrent(outputRoot, { snapshotId: SNAPSHOT_ID, reviewRevision: 0 })
  const publishedRoot = snapshotDir(outputRoot, SNAPSHOT_ID)
  await writeRecord(publishedRoot, customerRecord(C1))
  await writeRecord(publishedRoot, customerRecord(C2))
  mkdirSync(join(publishedRoot, 'cohorts', RELEASE), { recursive: true })
  const sidecar = sidecarBody()
  writeFileSync(
    join(publishedRoot, 'cohorts', RELEASE, 'features.json'),
    `${JSON.stringify(sidecar, null, 2)}\n`,
  )
  const input = buildReleaseCohort({
    features: sidecar.features.map((row) => ({ key: row.key, featureKey: row.key, summary: row.summary })),
    testDefects: sidecar.features.flatMap((row) =>
      row.defectKeys.map((key) => ({ key, parentKey: row.key })),
    ),
    customerDefects: [{ key: C1 }, { key: C2 }],
    release: RELEASE,
    snapshotId: SNAPSHOT_ID,
    introductions: [],
  })
  await persistRefreshAnalytics(publishedRoot, SNAPSHOT_ID, input)
  return publishedRoot
}

async function plantCurrentBundle(publishedRoot) {
  const analytics = await readAnalyticsSnapshot(publishedRoot)
  const features = readSidecar(publishedRoot)
  await publishReleaseBundle({
    snapshotRoot: publishedRoot,
    release: RELEASE,
    version: 'before-accept',
    availability: 'full-inventory',
    cohort: {
      snapshotId: SNAPSHOT_ID,
      attributionRevision: 'before-accept',
      definitionPolicy: 'fixture-policy',
      sourceDigests: { fixture: 'fixture-digest' },
      observationWindow: { asOf: '2026-09-12T00:00:00.000Z', days: 90 },
    },
    artifacts: {
      'analytics.json': analytics,
      'features.json': features,
      'prs.json': { acquisition: { status: 'complete' }, features: [], evidenceReceipts: [] },
      'pr-evidence.json': [],
      'metric-reconciliation.json': {},
      'evidence-ledgers.json': {},
      'evidence-attempts.json': {},
      'findings.json': {},
      'prevention.json': {},
    },
  })
}

async function plantSourceReleaseBundle(publishedRoot) {
  await publishReleaseBundle({
    snapshotRoot: publishedRoot,
    release: '25.11',
    version: 'before-cross-release-accept',
    availability: 'full-inventory',
    cohort: {
      snapshotId: SNAPSHOT_ID,
      attributionRevision: 'before-cross-release-accept',
      definitionPolicy: 'fixture-policy',
      sourceDigests: { fixture: 'fixture-digest' },
      observationWindow: { asOf: '2026-09-12T00:00:00.000Z', days: 90 },
    },
    artifacts: {
      'analytics.json': await readAnalyticsSnapshot(publishedRoot),
      'features.json': { release: '25.11', features: [{ key: 'BCIN-9122', outcome: 'unresolved' }] },
      'prs.json': { acquisition: { status: 'complete' }, features: [], evidenceReceipts: [] },
      'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
      'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
    },
  })
}

const accept = (outputRoot, extras = {}) => acceptIntroduction({
  outputRoot,
  release: RELEASE,
  skillDir: SKILL_DIR,
  ...extras,
})

describe('acceptIntroduction', () => {
  it('stamps an in-cohort Feature as escape and leaves the other unresolved', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    const result = await accept(outputRoot, { key: C1, feature: 'FEAT-1', gist: GIST })
    const stampPath = introductionStampPath(publishedRoot, RELEASE, C1)
    expect(existsSync(stampPath)).toBe(true)
    expect(JSON.parse(readFileSync(stampPath, 'utf8'))).toMatchObject({
      schemaVersion: INTRODUCTION_SCHEMA_VERSION,
      key: C1,
      release: RELEASE,
      introducedByFeature: 'FEAT-1',
      decision: 'in-cohort',
      gist: GIST,
      source: { kind: 'feature', id: 'FEAT-1', release: RELEASE },
    })
    expect(JSON.parse(readFileSync(join(outputRoot, 'lineage', `${C1}.json`), 'utf8'))).toMatchObject({
      key: C1,
      source: { kind: 'feature', id: 'FEAT-1', release: RELEASE },
    })
    const sidecar = readSidecar(publishedRoot)
    expect(outcomeOf(sidecar, 'FEAT-1')).toBe('escape')
    expect(outcomeOf(sidecar, 'FEAT-2')).toBe('unresolved')
    expect(result.features.features.find((row) => row.key === 'FEAT-1').outcome).toBe('escape')
    const manager = JSON.parse(readFileSync(
      join(publishedRoot, 'projections', 'manager.json'),
      'utf8',
    ))
    expect(manager.features.rows.find((row) => row.key === 'FEAT-1').outcome).toBe('escape')
    expect(manager.features.rows.find((row) => row.key === 'FEAT-2').outcome).toBe('unresolved')
    const escapes = observedEscapes(publishedRoot)
    expect(escapes.status).toBe('withheld')
    expect(escapes.reason).toBe('unresolved-outcomes')
    expect(escapes.value).toBeNull()
    expect(escapes.denominator.count).not.toBe(2)
    expect(await readRecord(publishedRoot, C1)).toMatchObject({ rcaClass: 'missed-test' })
  })

  it('persists an accepted immutable lineage edge using the supplied acceptance time', async () => {
    const outputRoot = tempRoot()
    await plantPublished(outputRoot)
    await accept(outputRoot, {
      key: C1, feature: 'FEAT-1', gist: GIST, now: '2026-09-12T03:04:05.000Z',
    })
    const historyRoot = lineageHistoryPath(outputRoot, C1)
    const pointer = JSON.parse(readFileSync(join(historyRoot, 'current.json'), 'utf8'))
    const edge = JSON.parse(readFileSync(join(historyRoot, 'revisions', `${pointer.revision}.json`), 'utf8'))
    expect(edge).toMatchObject({
      key: C1,
      targetKey: C1,
      source: { kind: 'feature', id: 'FEAT-1', release: RELEASE },
      reportBuild: 'MicroStrategy ONE December 2025',
      decision: 'accepted',
      evidenceRefs: [],
      reviewer: null,
      provenance: null,
      availableAt: null,
      retrievedAt: null,
      acceptedAt: '2026-09-12T03:04:05.000Z',
    })
  })

  it('republishes the versioned release bundle after accepting an introduction', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await plantCurrentBundle(publishedRoot)

    await accept(outputRoot, { key: C1, feature: 'FEAT-1', gist: GIST })

    const bundle = await readReleaseBundle(publishedRoot, RELEASE)
    expect(bundle.availability).toBe('full-inventory')
    expect(bundle.version).not.toBe('before-accept')
    expect(bundle.artifacts['features.json'].features).toContainEqual(
      expect.objectContaining({ key: 'FEAT-1', outcome: 'escape' }),
    )
    expect(bundle.artifacts['features.json'].customerSources).toContainEqual(
      expect.objectContaining({
        key: C1,
        reportBuild: RELEASE,
        source: { kind: 'feature', id: 'FEAT-1', release: RELEASE },
        state: 'same-release',
      }),
    )
  })

  it('rebuilds a source-release bundle offline when acceptance adds cross-release lineage', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await writeRecord(publishedRoot, trendsRecord({
      key: 'BCIN-C003', reportBuild: 'MicroStrategy ONE November 2025',
      rcaClass: 'missed-test', rcaGist: GIST,
    }))
    await plantCurrentBundle(publishedRoot)
    await plantSourceReleaseBundle(publishedRoot)

    await accept(outputRoot, {
      key: C1,
      feature: 'none',
      gist: GIST,
      sourceKind: 'feature',
      sourceId: 'BCIN-9122',
      sourceRelease: '25.11',
    })

    const sourceBundle = await readReleaseBundle(publishedRoot, '25.11')
    expect(sourceBundle.availability).toBe('full-inventory')
    expect(sourceBundle.cohort.attributionRevision).not.toBe('before-cross-release-accept')
    expect(sourceBundle.cohort.sourceDigests).not.toEqual({ fixture: 'fixture-digest' })
    expect(sourceBundle.cohort.sourceDigests.attributionCustomerDefects).toMatch(/^[a-f0-9]{64}$/)
    expect(sourceBundle.artifacts['features.json'].features).toContainEqual(
      expect.objectContaining({ key: 'BCIN-9122', outcome: 'escape' }),
    )
    expect(sourceBundle.artifacts['features.json'].customerSources).toContainEqual(
      expect.objectContaining({
        key: C1,
        reportBuild: RELEASE,
        source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
        state: 'earlier-release',
      }),
    )
    expect(sourceBundle.cohort.sourceDigests.customerDefects).toBe(digestOf(['BCIN-C003']))
    const ratio = sourceBundle.artifacts['analytics.json'].metrics
      .find((metric) => metric.metricId === 'test-customer-defect-ratio')
    expect(ratio).toMatchObject({ status: 'withheld', value: null })
  })

  it('labels both Features no-known-escape when every C is accepted as none', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await accept(outputRoot, { key: C1, feature: 'none', gist: GIST })
    await accept(outputRoot, { key: C2, feature: 'none', gist: GIST })
    expect(JSON.parse(readFileSync(introductionStampPath(publishedRoot, RELEASE, C1), 'utf8')).source)
      .toBeNull()
    expect(existsSync(join(outputRoot, 'lineage', `${C1}.json`))).toBe(false)
    expect(existsSync(join(outputRoot, 'lineage', `${C2}.json`))).toBe(false)
    const sidecar = readSidecar(publishedRoot)
    expect(outcomeOf(sidecar, 'FEAT-1')).toBe('no-known-escape')
    expect(outcomeOf(sidecar, 'FEAT-2')).toBe('no-known-escape')
    const manager = JSON.parse(readFileSync(
      join(publishedRoot, 'projections', 'manager.json'),
      'utf8',
    ))
    expect(manager.features.rows.every((row) => row.outcome === 'no-known-escape')).toBe(true)
    const escapes = observedEscapes(publishedRoot)
    expect(escapes.status).toBe('withheld')
    expect(escapes.reason).toBe('unresolved-outcomes')
    expect(escapes.value).toBeNull()
    expect(escapes.denominator.count).toBe(0)
  })

  it('leaves the leftover Feature unresolved when only one C is stamped in-cohort', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await accept(outputRoot, { key: C1, feature: 'FEAT-1', gist: GIST })
    const sidecar = readSidecar(publishedRoot)
    expect(outcomeOf(sidecar, 'FEAT-1')).toBe('escape')
    expect(outcomeOf(sidecar, 'FEAT-2')).toBe('unresolved')
  })

  it('rejects a dirty gist without writing a stamp or relabeling', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await expect(accept(outputRoot, {
      key: C1,
      feature: 'FEAT-1',
      gist: 'INC0012345 still in the gist',
    })).rejects.toMatchObject({ message: 'GIST_PII_REJECTED', code: 'GIST_PII_REJECTED' })
    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, C1))).toBe(false)
    expect(existsSync(join(outputRoot, 'lineage', `${C1}.json`))).toBe(false)
    expect(existsSync(lineageHistoryPath(outputRoot, C1))).toBe(false)
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-1')).toBe('unresolved')
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-2')).toBe('unresolved')
  })

  it('does not write acceptance state while another refresh owns the shared lock', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    writeFileSync(refreshLockPath(outputRoot), `${JSON.stringify({ pid: process.pid })}\n`)

    await expect(accept(outputRoot, { key: C1, feature: 'FEAT-1', gist: GIST }))
      .rejects.toThrow(/refresh locked/)

    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, C1))).toBe(false)
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-1')).toBe('unresolved')
  })

  it('rolls back the acceptance write set when post-write freshness verification fails', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await plantCurrentBundle(publishedRoot)
    await expect(accept(outputRoot, {
      key: C1,
      feature: 'FEAT-1',
      gist: GIST,
      verify: async () => { throw new Error('accepted inputs changed') },
    })).rejects.toThrow('accepted inputs changed')

    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, C1))).toBe(false)
    expect(existsSync(join(outputRoot, 'lineage', `${C1}.json`))).toBe(false)
    expect(existsSync(lineageHistoryPath(outputRoot, C1))).toBe(false)
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-1')).toBe('unresolved')
    expect(existsSync(join(publishedRoot, 'projections', 'manager.json'))).toBe(false)
    await expect(readReleaseBundle(publishedRoot, RELEASE)).resolves.toMatchObject({
      version: 'before-accept',
    })
  })

  it('allows jiraAdapter GET and never calls PUT or POST', async () => {
    const outputRoot = tempRoot()
    await plantPublished(outputRoot)
    const request = vi.fn(async (_config, method) => {
      if (method !== 'GET') throw new Error(`unexpected ${method}`)
      return { fields: { customfield_10355: 'Acme Fixture Co' } }
    })
    await accept(outputRoot, {
      key: C1,
      feature: 'FEAT-1',
      gist: GIST,
      jiraAdapter: { request },
    })
    expect(request.mock.calls.every((call) => call[1] === 'GET')).toBe(true)
    expect(request.mock.calls.filter((call) => call[1] === 'PUT' || call[1] === 'POST')).toHaveLength(0)
  })

  it('fills Feature details from an in-cohort draft until a stamp wins', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await writeIntroductionDraft(outputRoot, {
      schemaVersion: INTRODUCTION_SCHEMA_VERSION,
      key: C1,
      release: RELEASE,
      introducedByFeature: 'FEAT-1',
      decision: 'in-cohort',
      gist: GIST,
    })
    const { projection } = await writeManagerProjection(publishedRoot, {
      skillDir: SKILL_DIR,
      introductionDrafts: await listIntroductionDrafts(outputRoot),
      pointer: { snapshotId: SNAPSHOT_ID },
    })
    expect(projection.features.rows.find((row) => row.key === 'FEAT-1').outcome).toBe('proposed-escape')
    expect(existsSync(join(publishedRoot, 'cohorts', RELEASE, 'introductions'))).toBe(false)
    const withheld = observedEscapes(publishedRoot)
    expect(withheld.value).toBeNull()
    expect(['withheld', 'uncertified']).toContain(withheld.status)
    expect(withheld.status === 'computed' && withheld.value === 0).toBe(false)

    await accept(outputRoot, { key: C1, feature: 'FEAT-2', gist: GIST })
    await accept(outputRoot, { key: C2, feature: 'none', gist: GIST })
    const sidecar = readSidecar(publishedRoot)
    expect(outcomeOf(sidecar, 'FEAT-2')).toBe('escape')
    expect(outcomeOf(sidecar, 'FEAT-1')).toBe('no-known-escape')
    const manager = JSON.parse(readFileSync(
      join(publishedRoot, 'projections', 'manager.json'),
      'utf8',
    ))
    expect(manager.features.rows.find((row) => row.key === 'FEAT-2').outcome).toBe('escape')
    expect(manager.features.rows.find((row) => row.key === 'FEAT-1').outcome).toBe('no-known-escape')
  })

  it('throws when --feature is not in the sidecar Feature set and writes no stamp', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await expect(accept(outputRoot, {
      key: C1,
      feature: 'FEAT-9',
      gist: GIST,
    })).rejects.toThrow(/feature/)
    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, C1))).toBe(false)
    expect(existsSync(join(outputRoot, 'lineage', `${C1}.json`))).toBe(false)
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-1')).toBe('unresolved')
  })

  it('writes lineage for --feature none with an explicit source without flipping this-release Escape', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await accept(outputRoot, {
      key: C1,
      feature: 'none',
      gist: GIST,
      sourceKind: 'feature',
      sourceId: 'BCIN-9122',
      sourceRelease: '25.11',
    })
    await accept(outputRoot, { key: C2, feature: 'none', gist: GIST })
    expect(JSON.parse(readFileSync(introductionStampPath(publishedRoot, RELEASE, C1), 'utf8')))
      .toMatchObject({
        decision: 'not-in-cohort',
        introducedByFeature: null,
        source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
      })
    expect(JSON.parse(readFileSync(join(outputRoot, 'lineage', `${C1}.json`), 'utf8'))).toMatchObject({
      key: C1,
      source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
    })
    expect(existsSync(join(outputRoot, 'lineage', `${C2}.json`))).toBe(false)
    const sidecar = readSidecar(publishedRoot)
    expect(outcomeOf(sidecar, 'FEAT-1')).toBe('no-known-escape')
    expect(outcomeOf(sidecar, 'FEAT-2')).toBe('no-known-escape')
  })

  it('ignores CLI source flags when --feature is an in-cohort key', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await accept(outputRoot, {
      key: C1,
      feature: 'FEAT-1',
      gist: GIST,
      sourceKind: 'defect',
      sourceId: 'DE328107',
      sourceRelease: '25.06',
    })
    expect(JSON.parse(readFileSync(introductionStampPath(publishedRoot, RELEASE, C1), 'utf8')).source)
      .toEqual({ kind: 'feature', id: 'FEAT-1', release: RELEASE })
  })

  it('throws when sourceKind is set without sourceId', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await expect(accept(outputRoot, {
      key: C1,
      feature: 'none',
      gist: GIST,
      sourceKind: 'feature',
    })).rejects.toThrow(/sourceId/)
    expect(existsSync(introductionStampPath(publishedRoot, RELEASE, C1))).toBe(false)
    expect(existsSync(join(outputRoot, 'lineage', `${C1}.json`))).toBe(false)
  })
})
