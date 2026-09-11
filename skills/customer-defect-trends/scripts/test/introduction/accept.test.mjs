import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildReleaseCohort } from '../../lib/analytics/releaseCohort.mjs'
import { analyticsMetricsPath } from '../../lib/analytics/paths.mjs'
import { acceptIntroduction } from '../../lib/introduction/accept.mjs'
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
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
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
    expect(escapes.status).toBe('computed')
    expect(escapes.value).not.toBe(0)
    expect(escapes.value).not.toBe(0 / 2)
    expect(escapes.denominator.count).not.toBe(2)
    expect(await readRecord(publishedRoot, C1)).toMatchObject({ rcaClass: 'missed-test' })
  })

  it('labels both Features no-known-escape when every C is accepted as none', async () => {
    const outputRoot = tempRoot()
    const publishedRoot = await plantPublished(outputRoot)
    await accept(outputRoot, { key: C1, feature: 'none', gist: GIST })
    await accept(outputRoot, { key: C2, feature: 'none', gist: GIST })
    const sidecar = readSidecar(publishedRoot)
    expect(outcomeOf(sidecar, 'FEAT-1')).toBe('no-known-escape')
    expect(outcomeOf(sidecar, 'FEAT-2')).toBe('no-known-escape')
    const manager = JSON.parse(readFileSync(
      join(publishedRoot, 'projections', 'manager.json'),
      'utf8',
    ))
    expect(manager.features.rows.every((row) => row.outcome === 'no-known-escape')).toBe(true)
    const escapes = observedEscapes(publishedRoot)
    expect(escapes.status).toBe('computed')
    expect(escapes.value).toBe(0)
    expect(escapes.denominator.count).toBe(2)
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
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-1')).toBe('unresolved')
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-2')).toBe('unresolved')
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
    expect(projection.features.rows.find((row) => row.key === 'FEAT-1').outcome).toBe('escape')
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
    expect(outcomeOf(readSidecar(publishedRoot), 'FEAT-1')).toBe('unresolved')
  })
})
