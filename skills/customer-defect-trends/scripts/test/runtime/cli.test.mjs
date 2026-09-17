import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main, parseArgs, usage } from '../../cli.mjs'
import { buildCqtCohort } from '../../lib/analytics/cqtCohort.mjs'
import { analyticsMetricsPath } from '../../lib/analytics/paths.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { writeCustomerIndex } from '../../lib/customer/index.mjs'
import { publicationInput } from '../refresh/fixtures/releaseBundle.mjs'
import { shadowReportPath } from '../../lib/migration/paths.mjs'
import { MANAGER_SCHEMA_VERSION } from '../../lib/projection/project.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { baselineBundle, plantSnapshotTree, shadowBundle } from '../migration/fixtures/bundles.mjs'

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '../source/fixtures/population.json')
const RELEASE_COHORT_FIXTURE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../analytics/fixtures/release-cohort-population.json',
)
const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-cli-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const currentOf = (outputRoot) => JSON.parse(readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8'))

const publishedRecordsDir = (outputRoot) => join(snapshotDir(outputRoot, currentOf(outputRoot).snapshotId), 'records')

const jsonNames = (dir) => readdirSync(dir).filter((name) => name.endsWith('.json'))

describe('cli', () => {
  it('lists refresh in usage', () => {
    expect(usage()).toMatch(/refresh/)
    expect(usage()).toMatch(/CURRENT/)
    expect(parseArgs(['--help']).help).toBe(true)
    expect(parseArgs(['refresh', '--output-dir', '/tmp/out', '--jira-fixture', 'x.json'])).toEqual({
      verb: 'refresh',
      outputDir: '/tmp/out',
      jiraFixture: 'x.json',
      analyticsInput: null,
      deliveryIndexDir: null,
      host: null,
      port: null,
      help: false,
      resume: false,
      key: null,
      overlay: null,
      baselineDir: null,
      from: null,
      to: null,
      release: null,
      feature: null,
      gist: null,
      sourceKind: null,
      sourceId: null,
      sourceRelease: null,
      regressionOnly: false,
    })
  })

  it('refresh --jira-fixture writes one record per fixture key and skips live Jira', async () => {
    const outputRoot = tempRoot()
    const logs = []
    const code = await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    expect(existsSync(join(outputRoot, 'CURRENT.json'))).toBe(true)
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'))
    const recordsDir = publishedRecordsDir(outputRoot)
    const names = jsonNames(recordsDir)
    expect(names.map((name) => name.replace(/\.json$/, '')).sort()).toEqual(
      fixture.issues.map((issue) => issue.key).sort(),
    )
    const text = names.map((name) => readFileSync(join(recordsDir, name), 'utf8')).join('\n')
    expect(text).not.toContain('Acme Fixture Co')
    expect(text).not.toContain('INC')
    expect(text).not.toContain('SN8888888')
    const stdout = logs.join('')
    expect(stdout).toMatch(/published snapshot .+ \(\d+ records\); full refresh complete/)
    expect(stdout).not.toMatch(/assessment pending/)
  })

  it('refresh --analytics-input publishes metrics that are not all analytics-input-absent', async () => {
    expect(usage()).toMatch(/--analytics-input/)
    const outputRoot = tempRoot()
    const analyticsPath = join(tempRoot(), 'analytics-input.json')
    writeFileSync(analyticsPath, `${JSON.stringify(buildCqtCohort({
      features: [{ featureKey: 'FEAT-1' }, { featureKey: 'FEAT-2' }],
      testDefects: [{ key: 'T-1' }, { key: 'T-2' }, { key: 'T-3' }],
      customerDefects: [{ key: 'C-1' }, { key: 'C-2' }],
    }), null, 2)}\n`)
    expect(parseArgs([
      'refresh',
      '--output-dir',
      outputRoot,
      '--jira-fixture',
      FIXTURE,
      '--analytics-input',
      analyticsPath,
    ]).analyticsInput).toBe(analyticsPath)
    const logs = []
    const code = await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE, '--analytics-input', analyticsPath],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    const snapshotRoot = snapshotDir(outputRoot, currentOf(outputRoot).snapshotId)
    const metrics = JSON.parse(readFileSync(analyticsMetricsPath(snapshotRoot), 'utf8'))
    expect(metrics.every((metric) => metric.reason === 'analytics-input-absent')).toBe(false)
    const volume = metrics.find((metric) => metric.metricId === 'released-change-volume')
    expect(volume.status).toBe('computed')
    expect(volume.value).toBe(2)
    const ratio = metrics.find((metric) => metric.metricId === 'test-customer-defect-ratio')
    expect(ratio).toMatchObject({
      status: 'withheld', value: null,
      reason: 'missing-confirmed-family-link-and-timing-evidence',
    })
    expect(logs.join('')).toMatch(/published snapshot/)
  })

  it('lists project in usage', () => {
    expect(usage()).toMatch(/project/)
    expect(usage()).toMatch(/--delivery-index-dir/)
    expect(parseArgs(['project', '--delivery-index-dir', '/tmp/cqt']).deliveryIndexDir).toBe('/tmp/cqt')
  })

  it('refresh then project writes manager.json for the fixture population', async () => {
    const outputRoot = tempRoot()
    const logs = []
    const io = { stdout: (text) => logs.push(text) }
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      io,
    )).toBe(0)
    expect(await main(['project', '--output-dir', outputRoot], io)).toBe(0)
    const current = currentOf(outputRoot)
    const publishedRoot = snapshotDir(outputRoot, current.snapshotId)
    const path = join(publishedRoot, 'projections', 'manager.json')
    expect(existsSync(path)).toBe(true)
    const projection = JSON.parse(readFileSync(path, 'utf8'))
    expect(projection.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    expect(projection.snapshotId).toBe(current.snapshotId)
    expect(projection.health.snapshotId).toBe(current.snapshotId)
    expect(projection.health.refreshStatus).toBe(current.refreshStatus)
    expect(projection.health.refreshStatus).toBe('published')
    expect(projection.health.fullRefreshComplete).toBe(true)
    expect(projection.health.lastSuccessfulRefreshAt).toBe(current.publishedAt)
    const recordCount = jsonNames(join(publishedRoot, 'records')).length
    expect(recordCount).toBe(8)
    expect(projection.strip.population).toBe(recordCount)
    expect(projection.releases.calendar.buckets.length).toBeGreaterThan(0)
    expect(projection.releases.calendar.buckets.every((bucket) => bucket.featuresReleased === 0)).toBe(true)
    expect(logs.join('')).toContain(`wrote ${path} (8 records)`)
  })

  it('project --analytics-input writes cohort metrics onto the published snapshot without a new snapshot', async () => {
    expect(usage()).toMatch(/project --analytics-input/)
    const skillMd = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../SKILL.md'), 'utf8')
    expect(skillMd).toMatch(/project --analytics-input/)
    const outputRoot = tempRoot()
    const analyticsPath = join(tempRoot(), 'cqt-source.json')
    writeFileSync(analyticsPath, `${JSON.stringify({
      features: [{ featureKey: 'FEAT-1' }, { featureKey: 'FEAT-2' }],
      testDefects: [{ key: 'T-1' }, { key: 'T-2' }, { key: 'T-3' }],
      customerDefects: [{ key: 'C-1' }, { key: 'C-2' }],
      asOf: '2026-09-10T00:00:00.000Z',
      windowDays: 90,
      cutoffAt: '2025-12-31T00:00:00.000Z',
    }, null, 2)}\n`)
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    const current = currentOf(outputRoot)
    const snapshotRoot = snapshotDir(outputRoot, current.snapshotId)
    const absent = JSON.parse(readFileSync(analyticsMetricsPath(snapshotRoot), 'utf8'))
    expect(absent.find((metric) => metric.metricId === 'released-change-volume').reason)
      .toBe('analytics-input-absent')
    const logs = []
    const code = await main(
      ['project', '--output-dir', outputRoot, '--analytics-input', analyticsPath],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    expect(currentOf(outputRoot).snapshotId).toBe(current.snapshotId)
    const metrics = JSON.parse(readFileSync(analyticsMetricsPath(snapshotRoot), 'utf8'))
    const volume = metrics.find((metric) => metric.metricId === 'released-change-volume')
    expect(volume.status).toBe('computed')
    expect(volume.value).toBe(2)
    const ratio = metrics.find((metric) => metric.metricId === 'test-customer-defect-ratio')
    expect(ratio).toMatchObject({
      status: 'withheld', value: null,
      reason: 'missing-confirmed-family-link-and-timing-evidence',
    })
    const projection = JSON.parse(readFileSync(join(snapshotRoot, 'projections', 'manager.json'), 'utf8'))
    const projectedVolume = projection.analytics.metrics.find((row) => row.metricId === 'released-change-volume')
    expect(projectedVolume.status).toBe('computed')
    expect(projectedVolume.value).toBe(2)
    const projectedRatio = projection.analytics.metrics.find((row) => row.metricId === 'test-customer-defect-ratio')
    expect(projectedRatio).toMatchObject({
      status: 'withheld', value: null,
      reason: 'missing-confirmed-family-link-and-timing-evidence',
    })
    expect(projection.health.refreshStatus).toBe('published')
    expect(projection.health.fullRefreshComplete).toBe(true)
    expect(projection.health.snapshotId).toBe(current.snapshotId)
    expect(logs.join('')).toContain(`wrote ${join(snapshotRoot, 'projections', 'manager.json')}`)
  })

  it('project --delivery-index-dir overlays CQT feature counts onto matching calendar buckets', async () => {
    expect(usage()).toMatch(/--delivery-index-dir/)
    expect(parseArgs(['project', '--delivery-index-dir', '/tmp/cqt']).deliveryIndexDir).toBe('/tmp/cqt')
    const skillMd = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../SKILL.md'), 'utf8')
    expect(skillMd).toMatch(/--delivery-index-dir DIR/)
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    const deliveryIndexDir = join(outputRoot, 'cqt')
    mkdirSync(deliveryIndexDir, { recursive: true })
    writeFileSync(
      join(deliveryIndexDir, 'index-26.07.json'),
      `${JSON.stringify({ features: [{ featureKey: 'FEAT-1' }, { featureKey: 'FEAT-2' }] }, null, 2)}\n`,
    )
    expect(await main(
      ['project', '--output-dir', outputRoot, '--delivery-index-dir', deliveryIndexDir],
      { stdout: () => {} },
    )).toBe(0)
    const publishedRoot = snapshotDir(outputRoot, currentOf(outputRoot).snapshotId)
    const projection = JSON.parse(readFileSync(join(publishedRoot, 'projections', 'manager.json'), 'utf8'))
    const bucket = projection.releases.calendar.buckets.find((row) => row.name === '26.07')
    expect(bucket).toMatchObject({ name: '26.07', featuresReleased: 2, churnLoc: null })
  })

  it('lists ingest-cohort and --release in usage', () => {
    expect(usage()).toMatch(/ingest-cohort/)
    expect(usage()).toMatch(/--release/)
    expect(parseArgs(['ingest-cohort', '--release', '25.12'])).toEqual({
      verb: 'ingest-cohort',
      outputDir: null,
      jiraFixture: null,
      analyticsInput: null,
      deliveryIndexDir: null,
      host: null,
      port: null,
      help: false,
      resume: false,
      key: null,
      overlay: null,
      baselineDir: null,
      from: null,
      to: null,
      release: '25.12',
      feature: null,
      gist: null,
      sourceKind: null,
      sourceId: null,
      sourceRelease: null,
      regressionOnly: false,
    })
    const skillMd = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../SKILL.md'), 'utf8')
    expect(skillMd).toMatch(/ingest-cohort/)
    expect(skillMd).toMatch(/--release YY\.MM/)
    expect(skillMd).toMatch(/Automatic acceptance is not enabled/)
  })

  it('ingest-cohort --release 25.12 publishes a coherent release bundle without replacing snapshot analytics', async () => {
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    const current = currentOf(outputRoot)
    const recordsDir = publishedRecordsDir(outputRoot)
    for (const name of jsonNames(recordsDir).slice(0, 2)) {
      const path = join(recordsDir, name)
      const record = JSON.parse(readFileSync(path, 'utf8'))
      writeFileSync(path, `${JSON.stringify({
        ...record,
        reportBuild: 'MicroStrategy ONE December 2025',
      }, null, 2)}\n`)
    }
    const logs = []
    const code = await main(
      [
        'ingest-cohort',
        '--release',
        '25.12',
        '--output-dir',
        outputRoot,
        '--jira-fixture',
        RELEASE_COHORT_FIXTURE,
      ],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    expect(currentOf(outputRoot).snapshotId).toBe(current.snapshotId)
    const snapshotRoot = snapshotDir(outputRoot, current.snapshotId)
    const retained = JSON.parse(readFileSync(analyticsMetricsPath(snapshotRoot), 'utf8'))
    expect(retained.find((metric) => metric.metricId === 'released-change-volume').reason)
      .toBe('analytics-input-absent')
    const bundle = await readReleaseBundle(snapshotRoot, '25.12')
    expect(bundle.availability).toBe('partial')
    expect(bundle.cohort.reportBuildScope).toBeNull()
    const metrics = bundle.artifacts['analytics.json'].metrics
    const volume = metrics.find((metric) => metric.metricId === 'released-change-volume')
    expect(volume.status).toBe('computed')
    expect(volume.value).toBe(2)
    const ratio = metrics.find((metric) => metric.metricId === 'test-customer-defect-ratio')
    expect(ratio).toMatchObject({
      status: 'withheld', value: null,
      reason: 'missing-confirmed-family-link-and-timing-evidence',
    })
    const sidecar = bundle.artifacts['features.json']
    expect(sidecar.release).toBe('25.12')
    expect(sidecar.cohortId).toBe('jira-release-25.12')
    expect(sidecar.features.map((row) => row.key)).toEqual(['FEAT-1', 'FEAT-2'])
    expect(sidecar.features.every((row) => row.outcome === 'unresolved')).toBe(true)
    const prs = bundle.artifacts['prs.json']
    expect(prs.features.map((row) => row.key)).toEqual(['FEAT-1', 'FEAT-2'])
    expect(prs.features.some((row) => Array.isArray(row.prs) && row.prs.length === 0)).toBe(true)
    const feat1Prs = prs.features.find((row) => row.key === 'FEAT-1').prs
    expect(feat1Prs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
        owner: 'mstr-kiai',
        repo: 'web-dossier',
        number: 42,
      }),
    ]))
    expect(feat1Prs.map((row) => row.number)).not.toContain(9)
    expect(bundle.artifacts['pr-evidence.json']).toEqual(expect.arrayContaining([
      expect.objectContaining({
        pr: expect.objectContaining({ number: 42 }),
        revisions: expect.objectContaining({ status: 'unknown' }),
        role: expect.objectContaining({ role: 'unknown' }),
        artifact: expect.objectContaining({ status: 'unknown' }),
        predecessor: expect.objectContaining({ status: 'unknown' }),
      }),
    ]))
    expect(bundle.artifacts['metric-reconciliation.json']).toMatchObject({
      release: '25.12',
      capturedPrChurn: expect.objectContaining({ receiptCount: 0, churn: 0 }),
      metrics: expect.arrayContaining([expect.objectContaining({ metricId: 'delivered-code-churn' })]),
    })
    expect(bundle.artifacts['findings.json']).toEqual({
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: {
        sourceObservations: { status: 'not-collected', reason: 'no-input', sourceDigests: [] },
        associations: { status: 'not-collected', reason: 'no-contrast-input', sourceDigests: [] },
        caseMechanisms: { status: 'not-collected', reason: 'no-classified-mechanisms', sourceDigests: [] },
      },
      sourceObservations: [],
      associations: [],
      caseMechanisms: [],
    })
    expect(JSON.stringify(bundle.artifacts['findings.json'])).not.toContain('DHIN-1638')
    expect(bundle.artifacts['prevention.json']).toEqual({ availability: 'not-collected', digests: [] })
    const projection = JSON.parse(readFileSync(join(snapshotRoot, 'projections', 'manager.json'), 'utf8'))
    expect(projection.health.refreshStatus).toBe('published')
    expect(projection.health.snapshotId).toBe(current.snapshotId)
    expect(projection.features).toBeNull()
    const churn = metrics.find((metric) => metric.metricId === 'delivered-code-churn')
    expect(churn.status).toBe('withheld')
    expect(churn.reason).toBe('missing-delivery-evidence')
    expect(churn.value).toBeNull()
    expect(churn.value).not.toBe(0)
    const stdout = logs.join('')
    expect(stdout).toContain('ingested cohort jira-release-25.12 (2 features, 3 test, 2 customer)\n')
    expect(stdout).toContain(`wrote ${join(snapshotRoot, 'projections', 'manager.json')}`)
  })

  it('refresh publishes a not-collected findings envelope without customer text when no contrast or observation input exists', async () => {
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    const current = currentOf(outputRoot)
    expect(await main(
      [
        'ingest-cohort',
        '--release',
        '25.12',
        '--output-dir',
        outputRoot,
        '--jira-fixture',
        RELEASE_COHORT_FIXTURE,
      ],
      { stdout: () => {} },
    )).toBe(0)
    const bundle = await readReleaseBundle(snapshotDir(outputRoot, current.snapshotId), '25.12')
    const findings = bundle.artifacts['findings.json']

    expect(findings).toEqual({
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: {
        sourceObservations: { status: 'not-collected', reason: 'no-input', sourceDigests: [] },
        associations: { status: 'not-collected', reason: 'no-contrast-input', sourceDigests: [] },
        caseMechanisms: { status: 'not-collected', reason: 'no-classified-mechanisms', sourceDigests: [] },
      },
      sourceObservations: [],
      associations: [],
      caseMechanisms: [],
    })
    expect(JSON.stringify(findings)).not.toContain('DHIN-1638')
    expect(bundle.artifacts['prevention.json']).toEqual({ availability: 'not-collected', digests: [] })
  })

  it('ingest-cohort without --release exits 2', async () => {
    const logs = []
    const code = await main(
      ['ingest-cohort', '--output-dir', tempRoot()],
      { stdout: (text) => logs.push(text), stderr: (text) => logs.push(text) },
    )
    expect(code).toBe(2)
    expect(logs.join('')).toMatch(/ingest-cohort/)
    expect(logs.join('')).toMatch(/--release/)
  })

  it('ingest-cohort with an invalid --release token exits 2', async () => {
    const logs = []
    const code = await main(
      ['ingest-cohort', '--release', 'foo', '--output-dir', tempRoot()],
      { stdout: (text) => logs.push(text), stderr: (text) => logs.push(text) },
    )
    expect(code).toBe(2)
    expect(logs.join('')).toMatch(/Usage:/)
  })

  it('lists serve in usage and binds via serveOnce', async () => {
    expect(usage()).toMatch(/serve/)
    expect(usage()).toMatch(/:4320/)
    expect(parseArgs(['serve', '--host', '127.0.0.1', '--port', '0'])).toEqual({
      verb: 'serve',
      outputDir: null,
      jiraFixture: null,
      analyticsInput: null,
      deliveryIndexDir: null,
      host: '127.0.0.1',
      port: '0',
      help: false,
      resume: false,
      key: null,
      overlay: null,
      baselineDir: null,
      from: null,
      to: null,
      release: null,
      feature: null,
      gist: null,
      sourceKind: null,
      sourceId: null,
      sourceRelease: null,
      regressionOnly: false,
    })
    const logs = []
    const code = await main(
      ['serve', '--host', '127.0.0.1', '--port', '0'],
      {
        stdout: (text) => logs.push(text),
        runtime: { serveOnce: true },
      },
    )
    expect(code).toBe(0)
    expect(logs.join('')).toMatch(/Listening on 127\.0\.0\.1:\d+/)
  })

  it('lists draft-overlays and accept-overlay in usage', () => {
    expect(usage()).toMatch(/draft-overlays/)
    expect(usage()).toMatch(/accept-overlay/)
    expect(parseArgs([
      'accept-overlay',
      '--output-dir',
      '/tmp/out',
      '--key',
      'BCFR-T001',
      '--overlay',
      '{"deliverySurface":["Library-Prompt"]}',
    ])).toEqual({
      verb: 'accept-overlay',
      outputDir: '/tmp/out',
      jiraFixture: null,
      analyticsInput: null,
      deliveryIndexDir: null,
      host: null,
      port: null,
      help: false,
      resume: false,
      key: 'BCFR-T001',
      overlay: '{"deliverySurface":["Library-Prompt"]}',
      baselineDir: null,
      from: null,
      to: null,
      release: null,
      feature: null,
      gist: null,
      sourceKind: null,
      sourceId: null,
      sourceRelease: null,
      regressionOnly: false,
    })
    expect(parseArgs(['draft-overlays', '--resume'])).toMatchObject({
      verb: 'draft-overlays',
      resume: true,
    })
  })

  it('lists tag-introductions and accept-introduction in usage', () => {
    expect(usage()).toMatch(/tag-introductions/)
    expect(usage()).toMatch(/accept-introduction/)
    expect(parseArgs(['tag-introductions', '--release', '25.12', '--resume'])).toMatchObject({
      verb: 'tag-introductions',
      release: '25.12',
      resume: true,
      regressionOnly: false,
    })
    expect(parseArgs([
      'tag-introductions',
      '--release',
      '25.12',
      '--regression-only',
    ])).toMatchObject({
      verb: 'tag-introductions',
      release: '25.12',
      regressionOnly: true,
    })
    expect(parseArgs([
      'accept-introduction',
      '--release',
      '25.12',
      '--key',
      'BCFR-C001',
      '--feature',
      'FEAT-1',
    ])).toMatchObject({
      verb: 'accept-introduction',
      release: '25.12',
      key: 'BCFR-C001',
      feature: 'FEAT-1',
      sourceKind: null,
      sourceId: null,
      sourceRelease: null,
    })
    expect(parseArgs([
      'accept-introduction',
      '--key',
      'BCFR-C001',
      '--feature',
      'none',
      '--gist',
      'Coverage missed the export filter.',
      '--source-kind',
      'feature',
      '--source-id',
      'BCIN-9122',
      '--source-release',
      '25.11',
    ])).toMatchObject({
      verb: 'accept-introduction',
      key: 'BCFR-C001',
      feature: 'none',
      gist: 'Coverage missed the export filter.',
      sourceKind: 'feature',
      sourceId: 'BCIN-9122',
      sourceRelease: '25.11',
    })
    expect(usage()).toMatch(/--source-kind/)
    expect(usage()).toMatch(/--source-id/)
    expect(usage()).toMatch(/--source-release/)
    expect(usage()).toMatch(/--regression-only/)
    const skillMd = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../SKILL.md'), 'utf8')
    expect(skillMd).toMatch(/tag-introductions/)
    expect(skillMd).toMatch(/accept-introduction/)
    expect(skillMd).toMatch(/--source-id/)
    expect(skillMd).toMatch(/--regression-only/)
    expect(skillMd).toMatch(/Automatic acceptance is not enabled/)
  })

  it('accept-overlay persists a partial bundle via CLI', async () => {
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    const logs = []
    const code = await main(
      [
        'accept-overlay',
        '--output-dir',
        outputRoot,
        '--key',
        'BCFR-S002',
        '--overlay',
        '{"deliverySurface":["Library-Prompt"]}',
        '--jira-fixture',
        FIXTURE,
      ],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    expect(logs.join('')).toContain('accepted overlay for BCFR-S002')
    const record = JSON.parse(readFileSync(
      join(publishedRecordsDir(outputRoot), 'BCFR-S002.json'),
      'utf8',
    ))
    expect(record.deliverySurface).toEqual(['Library-Prompt'])
    expect(record.rcaClass).toBeNull()
  })

  it('lists export-test-planning in usage and writes a clean export', async () => {
    expect(usage()).toMatch(/export-test-planning/)
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    await writeCustomerIndex(outputRoot, [
      { key: 'BCFR-S001', customers: ['Acme Fixture Co'], hasServiceNowCase: true },
    ])
    const logs = []
    const code = await main(
      ['export-test-planning', '--output-dir', outputRoot],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    const path = join(
      snapshotDir(outputRoot, currentOf(outputRoot).snapshotId),
      'exports',
      'test-planning.json',
    )
    expect(existsSync(path)).toBe(true)
    const text = readFileSync(path, 'utf8')
    expect(text).not.toContain('Acme Fixture Co')
    expect(text).not.toMatch(/INC\d+/)
    expect(text).not.toContain('customfield_10355')
    expect(text).not.toContain('hasServiceNowCase')
    expect(JSON.parse(text).snapshotId).toBe(currentOf(outputRoot).snapshotId)
    expect(logs.join('')).toContain(`wrote ${path}`)
  })

  it('lists shadow-migrate, cutover, and rollback in usage', () => {
    expect(usage()).toMatch(/shadow-migrate/)
    expect(usage()).toMatch(/cutover/)
    expect(usage()).toMatch(/rollback/)
    expect(parseArgs([
      'shadow-migrate',
      '--baseline-dir',
      '/tmp/a',
      '--output-dir',
      '/tmp/b',
    ])).toEqual({
      verb: 'shadow-migrate',
      outputDir: '/tmp/b',
      jiraFixture: null,
      analyticsInput: null,
      deliveryIndexDir: null,
      host: null,
      port: null,
      help: false,
      resume: false,
      key: null,
      overlay: null,
      baselineDir: '/tmp/a',
      from: null,
      to: null,
      release: null,
      feature: null,
      gist: null,
      sourceKind: null,
      sourceId: null,
      sourceRelease: null,
      regressionOnly: false,
    })
    expect(parseArgs(['cutover', '--output-dir', '/tmp/out', '--from', 'snap-a', '--to', 'snap-b'])).toMatchObject({
      verb: 'cutover',
      outputDir: '/tmp/out',
      from: 'snap-a',
      to: 'snap-b',
    })
    expect(parseArgs(['rollback', '--output-dir', '/tmp/out', '--to', 'snap-a'])).toMatchObject({
      verb: 'rollback',
      outputDir: '/tmp/out',
      to: 'snap-a',
    })
  })

  it('shadow-migrate --baseline-dir A --output-dir B writes a report without touching production', async () => {
    const baselineRoot = tempRoot()
    const shadowRoot = tempRoot()
    await plantSnapshotTree(baselineRoot, baselineBundle())
    await plantSnapshotTree(shadowRoot, shadowBundle())
    const logs = []
    const code = await main(
      ['shadow-migrate', '--baseline-dir', baselineRoot, '--output-dir', shadowRoot],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    const path = shadowReportPath(shadowRoot)
    expect(existsSync(path)).toBe(true)
    expect(logs.join('')).toContain(`wrote ${path}`)
    expect(JSON.parse(readFileSync(path, 'utf8')).canAutoAccept).toBe(false)
  })

  it('CLI lists and dispatches release-bundle-rollback without rewriting CURRENT.json', async () => {
    expect(usage()).toMatch(/release-bundle-rollback/)
    expect(usage()).toMatch(/--version/)
    expect(parseArgs([
      'release-bundle-rollback', '--output-dir', '/tmp/out', '--release', '25.12', '--version', 'r1',
    ])).toMatchObject({
      verb: 'release-bundle-rollback', outputDir: '/tmp/out', release: '25.12', version: 'r1',
    })
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    const currentPath = join(outputRoot, 'CURRENT.json')
    const currentBytes = readFileSync(currentPath)
    const snapshotRoot = snapshotDir(outputRoot, currentOf(outputRoot).snapshotId)
    const first = publicationInput(snapshotRoot, '25.12', 'r1', 12)
    await publishReleaseBundle(first)
    await publishReleaseBundle({
      ...first, version: 'r2',
      artifacts: { ...first.artifacts, 'analytics.json': { metrics: [{ metricId: 'volume', value: 99 }] } },
    })
    const logs = []
    const code = await main(
      ['release-bundle-rollback', '--output-dir', outputRoot, '--release', '25.12', '--version', 'r1'],
      { stdout: (text) => logs.push(text), stderr: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    expect(readFileSync(currentPath).equals(currentBytes)).toBe(true)
    await expect(readReleaseBundle(snapshotRoot, '25.12')).resolves.toMatchObject({
      version: 'r1', artifacts: { 'analytics.json': { metrics: [{ value: 12 }] } },
    })
    expect(logs.join('')).toMatch(/r1/)
  })
})
