import { execFile } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { EXPECTED_STAGE0_JOURNEY_IDS, EXPECTED_STAGE7_JOURNEY_IDS, validateDiscovery } from './discovery.mjs'
import { buildJourneyUrl, collectStage7JourneyEvidence } from './stage7-journey-evidence.mjs'
import { historicalCaseLimits, journeySourceState } from './stage7-live-readiness.mjs'

const execFileAsync = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(here, '../../../../../..')
const configPath = resolve(here, 'playwright.config.mjs')
const vitestPath = resolve(repositoryRoot, 'vitest.config.js')

const validInput = () => ({
  playwrightConfigText: "testDir: here, testMatch: '*.spec.mjs'",
  vitestConfigText: "'**/scripts/test/browser/recovery/*.spec.mjs'",
  specSources: [{ path: 'stage0.spec.mjs', text: EXPECTED_STAGE0_JOURNEY_IDS.join('\n') }],
  listExitCode: 0,
  listOutput: EXPECTED_STAGE0_JOURNEY_IDS.map(id => `[recovery-desktop] › stage0.spec.mjs › ${id}`).join('\n'),
})

describe('validateDiscovery', () => {
  test.each([
    ['recovery spec is absent from dedicated config', { playwrightConfigText: "testDir: elsewhere, testMatch: '*.spec.mjs'" }, 'RECOVERY_SPEC_NOT_REGISTERED'],
    ['an expected journey ID is absent', { specSources: [{ path: 'stage0.spec.mjs', text: EXPECTED_STAGE0_JOURNEY_IDS[0] }] }, 'EXPECTED_JOURNEY_MISSING'],
    ['Playwright list discovers zero tests', { listOutput: 'Total: 0 tests' }, 'ZERO_BROWSER_TESTS_DISCOVERED'],
    ['Vitest excludes recovery discovery broadly', { vitestConfigText: "'**/scripts/test/browser/recovery/**'" }, 'VITEST_DISCOVERY_EXCLUDED'],
  ])('rejects when %s', (_label, overrides, code) => {
    const result = validateDiscovery({ ...validInput(), ...overrides })
    expect(result.valid).toBe(false)
    expect(result.issues.map(row => row.code)).toContain(code)
  })

  test('registers both viewports and lists every exact Stage 0 journey', async () => {
    const specNames = (await readdir(here)).filter(name => name.endsWith('.spec.mjs'))
    const [playwrightConfigText, vitestConfigText, specTexts, listed] = await Promise.all([
      readFile(configPath, 'utf8'),
      readFile(vitestPath, 'utf8'),
      Promise.all(specNames.map(async path => ({ path, text: await readFile(resolve(here, path), 'utf8') }))),
      execFileAsync('npx', ['playwright', 'test', '--config', configPath, '--list'], {
        cwd: repositoryRoot, timeout: NODE_TIMEOUT_MS,
      }),
    ])
    const result = validateDiscovery({
      playwrightConfigText, vitestConfigText,
      specSources: specTexts,
      listExitCode: 0, listOutput: listed.stdout,
    })
    expect(result).toEqual({ valid: true, issues: [] })
    const config = (await import('./playwright.config.mjs')).default
    expect(config.projects).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'recovery-desktop', use: expect.objectContaining({ viewport: { width: 1440, height: 1000 } }) }),
      expect.objectContaining({ name: 'recovery-mobile', use: expect.objectContaining({ viewport: { width: 390, height: 844 } }) }),
    ]))
  })

  test('discovery lists EXPECTED_STAGE7_JOURNEY_IDS', async () => {
    expect(EXPECTED_STAGE7_JOURNEY_IDS).toEqual([
      'J-END-01', 'J-END-02', 'J-END-03', 'J-END-04',
      'J-END-05', 'J-END-06', 'J-END-07', 'J-END-08',
    ])
    const specText = await readFile(resolve(here, 'end-to-end.spec.mjs'), 'utf8')
    const result = validateDiscovery({
      ...validInput(),
      specSources: [{ path: 'end-to-end.spec.mjs', text: specText }],
      listOutput: EXPECTED_STAGE7_JOURNEY_IDS
        .map((id) => `[recovery-desktop] › end-to-end.spec.mjs › ${id}`).join('\n'),
      expectedJourneyIds: EXPECTED_STAGE7_JOURNEY_IDS,
    })
    expect(result).toEqual({ valid: true, issues: [] })
  })

  test('builds a journey destination from a query-bearing live URL', () => {
    const destination = new URL(buildJourneyUrl(
      'http://127.0.0.1:4320/?view=statistics',
      { view: 'investigation', reportBuild: '25.12', release: '25.12', case: 'BCDA-9507' },
    ))
    expect(destination.pathname).toBe('/')
    expect(Object.fromEntries(destination.searchParams)).toEqual({
      view: 'investigation', reportBuild: '25.12', release: '25.12', case: 'BCDA-9507',
    })
  })

  test('captures fixture API population and readiness through the read boundary', async () => {
    const responses = new Map([
      ['/api/manager?release=25.12', { snapshotId: 'fixture', bundleVersion: 'bundle-1', reviewRevision: 2, candidateRevision: 'candidate-1', analytics: { prevention: { status: 'captured', actions: [{ actionId: 'A-1' }] } } }],
      ['/api/origins?reportBuild=25.12', { readiness: { status: 'captured' }, counts: { population: 8 }, context: { snapshotId: 'fixture' } }],
      ['/api/origins/members?reportBuild=25.12&bucket=earlier-release&context=%7B%22snapshotId%22%3A%22fixture%22%7D', { status: 'captured', memberIds: ['BCIN-6936'] }],
      ['/api/metrics/behavioral-plan-coverage?release=25.12&bundleVersion=bundle-1', { readiness: { status: 'captured' }, numerator: { ids: ['A-1'] }, denominator: { ids: ['A-1', 'G-1', 'U-1'] }, missingness: { ids: ['U-1'] } }],
      ['/api/investigation?release=25.12&bundleVersion=bundle-1', { readiness: { sourceObservations: { status: 'captured' }, associations: { status: 'captured' }, caseMechanisms: { status: 'captured' } }, sourceObservations: [{ findingId: 'O-1' }], findings: [], caseMechanisms: [] }],
    ])
    const evidence = await collectStage7JourneyEvidence({
      journeyId: 'J-END-01', captureMode: 'persisted-fixture', targetUrl: 'http://127.0.0.1:4000/',
      readJson: async path => structuredClone(responses.get(path)), readText: async () => '<html>fixture</html>',
    })
    expect(evidence.api.origins.counts.population).toBe(8)
    expect(evidence.api.earlierReleaseMembers.memberIds).toEqual(['BCIN-6936'])
    expect(evidence.observations).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'origins', status: 'captured' }),
      expect.objectContaining({ source: 'findings.sourceObservations', status: 'captured' }),
    ]))
    expect(evidence.identityObservation).toMatchObject({ candidateRevision: 'candidate-1', status: 'captured' })
  })

  test('retains not-collected readiness without treating empty collections as zero', async () => {
    const manager = { snapshotId: 'live', bundleVersion: 'bundle-live', reviewRevision: 4, analytics: { prevention: { status: 'not-collected', actions: [] } } }
    const responses = new Map([
      ['/api/manager?release=25.12', manager],
      ['/api/origins?reportBuild=25.12', { status: 'not-collected' }],
      ['/api/metrics/behavioral-plan-coverage?release=25.12&bundleVersion=bundle-live', { status: 'not-collected' }],
      ['/api/investigation?release=25.12&bundleVersion=bundle-live', { readiness: { sourceObservations: { status: 'not-collected' }, associations: { status: 'not-collected' }, caseMechanisms: { status: 'not-collected' } }, sourceObservations: [], findings: [], caseMechanisms: [] }],
    ])
    const evidence = await collectStage7JourneyEvidence({
      journeyId: 'J-END-06', captureMode: 'live', targetUrl: 'http://127.0.0.1:4320/?view=statistics',
      readJson: async path => structuredClone(responses.get(path)), readText: async () => '<html>live</html>',
    })
    expect(evidence.api.investigation.sourceObservations).toEqual([])
    expect(evidence.observations.filter(row => row.status === 'not-collected').map(row => row.source)).toEqual([
      'origins', 'origins.earlier-release-members', 'cases', 'metrics.behavioral-plan-coverage', 'findings.sourceObservations',
      'findings.associations', 'findings.caseMechanisms', 'prevention',
    ])
    expect(evidence.identityObservation).toMatchObject({ candidateRevision: null, status: 'not-collected' })
  })

  test('records absent optional live APIs as typed source limits', async () => {
    const responses = new Map([
      ['/api/manager?release=25.12', { snapshotId: 'live', bundleVersion: 'bundle-live', reviewRevision: 4 }],
      ['/api/origins?reportBuild=25.12', { readiness: { status: 'captured' }, counts: { population: 3 }, context: { snapshotId: 'live' } }],
    ])
    const unavailable = async path => ({
      status: 'not-collected', reason: 'endpoint-not-found', httpStatus: 404, path,
    })
    const evidence = await collectStage7JourneyEvidence({
      journeyId: 'J-END-05', captureMode: 'live', targetUrl: 'http://127.0.0.1:4320/?view=statistics',
      readJson: async path => structuredClone(responses.get(path)),
      readOptionalJson: unavailable,
      readText: async () => '<html>live</html>',
    })
    expect(evidence.api.coverageMetric).toMatchObject({ status: 'not-collected', httpStatus: 404 })
    expect(evidence.observations).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'origins.earlier-release-members', status: 'not-collected' }),
      expect.objectContaining({ source: 'metrics.behavioral-plan-coverage', status: 'not-collected' }),
      expect.objectContaining({ source: 'findings.sourceObservations', status: 'not-collected' }),
    ]))
  })

  test('distinguishes an absent metric from captured empty observations and actual action state', () => {
    const evidence = {
      observations: [
        { source: 'metrics.behavioral-plan-coverage', status: 'not-collected' },
        { source: 'findings.sourceObservations', status: 'captured' },
        { source: 'prevention', status: 'captured' },
      ],
      api: {
        coverageMetric: { status: 'not-collected', httpStatus: 404 },
        investigation: { sourceObservations: [] },
        prevention: { actions: [{ actionId: 'live-action', caseKey: 'LIVE-1', state: 'implemented' }] },
      },
    }
    expect(journeySourceState(evidence)).toEqual({
      metric: { status: 'not-collected', available: false },
      sourceObservations: { status: 'captured', count: 0 },
      prevention: { status: 'captured', actions: [{ actionId: 'live-action', caseKey: 'LIVE-1', state: 'implemented' }] },
    })
  })

  test('types missing historical cases from the captured case inventory', () => {
    const evidence = {
      observations: [{ source: 'cases', status: 'captured' }],
      api: { cases: { rows: [{ caseKey: 'BCIN-6936' }] } },
    }
    expect(historicalCaseLimits(evidence, ['BCIN-6936', 'BCDA-9507'])).toEqual([{
      source: 'cases.historical-case.BCDA-9507',
      status: 'not-collected',
      reason: 'expected historical case absent from captured live source',
    }])
  })
})
