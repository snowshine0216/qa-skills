import { describe, expect, test } from 'vitest'
import { isAbsolute, resolve } from 'node:path'

const loadCapture = () => import('../../scripts/capture.mjs')
const identity = overrides => ({
  staticSha: 'static-sha', snapshotId: 'snapshot-1', bundleVersion: 'bundle-1',
  reviewRevision: 3, ...overrides,
})
const input = overrides => ({
  stage: '0', declaredUrl: 'http://127.0.0.1:4320/', requestedUrl: 'http://127.0.0.1:4320/',
  mode: 'live', routes: [], projectionSource: 'persisted-reader',
  expectedIdentity: identity(), observedIdentity: identity(), actions: [], ...overrides,
})
const codes = result => result.issues.map(({ code }) => code)

describe('validateBrowserMode', () => {
  test.each([
    ['unknown evidence mode', { mode: 'fixture-live-ish' }, 'INVALID_BROWSER_MODE'],
    ['live manager interception', { routes: [{ url: '/api/manager', action: 'fulfill' }] }, 'LIVE_MANAGER_INTERCEPTION_FORBIDDEN'],
    ['live manager observation installed as a route', { routes: [{ url: '/api/manager?release=25.12', action: 'continue' }] }, 'LIVE_MANAGER_INTERCEPTION_FORBIDDEN'],
    ['injected prebuilt projection', { projectionSource: 'injected-prebuilt' }, 'PREBUILT_PROJECTION_FORBIDDEN'],
    ['served static mismatch', { observedIdentity: identity({ staticSha: 'other' }) }, 'SERVED_STATIC_SHA_MISMATCH'],
    ['API snapshot mismatch', { observedIdentity: identity({ snapshotId: 'other' }) }, 'API_SNAPSHOT_MISMATCH'],
    ['API bundle mismatch', { observedIdentity: identity({ bundleVersion: 'other' }) }, 'API_BUNDLE_MISMATCH'],
    ['API review mismatch', { observedIdentity: identity({ reviewRevision: 4 }) }, 'API_REVIEW_REVISION_MISMATCH'],
    ['production CURRENT write', { actions: [{ type: 'write', path: '/production/CURRENT.json' }] }, 'PRODUCTION_MUTATION_FORBIDDEN'],
    ['production restart', { actions: [{ type: 'restart', target: '127.0.0.1:4320' }] }, 'PRODUCTION_MUTATION_FORBIDDEN'],
  ])('rejects %s', async (_label, overrides, code) => {
    const { validateBrowserMode } = await loadCapture()
    const result = validateBrowserMode(input(overrides))
    expect(result.valid).toBe(false)
    expect(codes(result)).toContain(code)
  })

  test('capture runs only declared journeys and records actual artifact paths and hashes', async () => {
    const calls = []
    const digested = []
    const { captureEvidence } = await loadCapture()
    const result = await captureEvidence({
      request: {
        stage: '0', evidenceId: 'E0.3', url: 'http://candidate/', mode: 'candidate-isolated',
        liveStatus: 'unavailable', outputRoot: '/tmp/cdt-capture',
      },
      registry: { 0: { evidenceId: 'E0.3', declaredUrls: ['http://candidate/'], journeyIds: ['S0-PERSISTED-SOURCE'] } },
      inspect: async () => ({
        routes: [], projectionSource: 'persisted-reader', actions: [],
        expectedIdentity: identity(), observedIdentity: identity(),
      }),
      runJourneys: async value => {
        calls.push(value)
        return { journeys: [{
          id: 'S0-PERSISTED-SOURCE', navigatedUrl: 'http://candidate/', viewport: { width: 1440, height: 1000 },
          actions: ['open persisted candidate'], observations: [{ claimId: 'persisted-identity', matched: true }],
          artifacts: [{ kind: 'png', path: '/tmp/cdt-capture/s0.png' }],
          reportPath: '/tmp/cdt-capture/report.json', tracePath: '/tmp/cdt-capture/trace.zip',
        }] }
      },
      digestArtifact: async path => {
        digested.push(path)
        return { sha256: 'a'.repeat(64), bytes: 42 }
      },
      writeReceipt: async receipt => { calls.push({ receipt }) },
    })
    expect(result.valid).toBe(true)
    expect(result.receipt).toMatchObject({
      schema: 'cdt-browser-capture/v1', stageId: '0', evidenceId: 'E0.3',
      mode: 'candidate-isolated', sourceMode: 'persisted-fixture',
      url: 'http://candidate/', realInstanceAcceptance: false,
      liveInstance: { status: 'unavailable' }, unresolvedLimits: ['real-instance-acceptance-open'],
      testIds: ['S0-PERSISTED-SOURCE'],
      servedIdentity: { staticSha: 'static-sha', snapshotId: 'snapshot-1', bundleVersion: 'bundle-1', reviewRevision: 3 },
      artifacts: expect.arrayContaining([
        { kind: 'png', path: 's0.png', sha256: 'a'.repeat(64), bytes: 42 },
        { kind: 'report', path: 'report.json', sha256: 'a'.repeat(64), bytes: 42 },
        { kind: 'trace', path: 'trace.zip', sha256: 'a'.repeat(64), bytes: 42 },
      ]),
      observations: [{ claimId: 'persisted-identity', matched: true }],
      journeys: [expect.objectContaining({
        journeyId: 'S0-PERSISTED-SOURCE', navigatedUrl: 'http://candidate/', viewport: { width: 1440, height: 1000 },
        actions: ['open persisted candidate'], reportPath: 'report.json', tracePath: 'trace.zip',
      })],
    })
    const portablePaths = [
      ...result.receipt.artifacts.map(({ path }) => path),
      ...result.receipt.journeys.flatMap(({ reportPath, tracePath }) => [reportPath, tracePath]),
    ]
    expect(portablePaths.every(path => !isAbsolute(path) && !path.split('/').includes('..'))).toBe(true)
    expect(result.receipt.artifacts.map(({ path }) => resolve('/approved/evidence', path))).toEqual([
      '/approved/evidence/s0.png', '/approved/evidence/report.json', '/approved/evidence/trace.zip',
    ])
    expect(digested).toEqual([
      '/tmp/cdt-capture/s0.png', '/tmp/cdt-capture/report.json', '/tmp/cdt-capture/trace.zip',
    ])
    expect(calls[0]).toEqual({ stageId: '0', url: 'http://candidate/', journeyIds: ['S0-PERSISTED-SOURCE'] })
    expect(calls).toHaveLength(2)
    expect(result.receipt).not.toHaveProperty('valid')
    expect(result.receipt).not.toHaveProperty('validated')
    expect(result.receipt).not.toHaveProperty('outputRoot')
  })

  test('rejects duplicate journey IDs and unsafe artifact paths without writing a receipt', async () => {
    const { captureEvidence } = await loadCapture()
    let writes = 0
    const duplicate = await captureEvidence({
      request: { stage: '0', evidenceId: 'E0.3', url: 'http://candidate/', mode: 'candidate-isolated', outputRoot: '/tmp/cdt-capture' },
      registry: { 0: { evidenceId: 'E0.3', declaredUrls: ['http://candidate/'], journeyIds: ['same', 'same'] } },
      inspect: async () => ({}), runJourneys: async () => ({}), writeReceipt: async () => { writes += 1 },
    })
    expect(codes(duplicate)).toContain('DUPLICATE_JOURNEY_ID')

    const unsafe = await captureEvidence({
      request: { stage: '0', evidenceId: 'E0.3', url: 'http://candidate/', mode: 'candidate-isolated', outputRoot: '/tmp/cdt-capture' },
      registry: { 0: { evidenceId: 'E0.3', declaredUrls: ['http://candidate/'], journeyIds: ['journey'] } },
      inspect: async () => ({
        routes: [], projectionSource: 'persisted-reader', actions: [],
        expectedIdentity: identity(), observedIdentity: identity(),
      }),
      runJourneys: async () => ({ journeys: [{
        id: 'journey', viewport: { width: 390, height: 844 }, actions: [], observations: [],
        artifacts: [{ kind: 'png', path: '/tmp/outside.png' }],
        reportPath: '/tmp/cdt-capture/report.json', tracePath: '/tmp/cdt-capture/trace.zip',
      }] }),
      digestArtifact: async () => ({ sha256: 'a'.repeat(64), bytes: 1 }),
      writeReceipt: async () => { writes += 1 },
    })
    expect(codes(unsafe)).toContain('UNSAFE_CAPTURE_PATH')
    expect(writes).toBe(0)
  })

  test('rejects a primary journey that navigated to a different requested origin', async () => {
    const { captureEvidence } = await loadCapture()
    let writes = 0
    const result = await captureEvidence({
      request: { stage: '0', evidenceId: 'E0.2', url: 'http://127.0.0.1:45101/', mode: 'candidate-isolated', outputRoot: '/tmp/cdt-capture' },
      registry: { 0: { evidenceId: 'E0.2', declaredUrls: ['http://127.0.0.1:45101/'], journeyIds: ['primary'], primaryJourneyId: 'primary' } },
      inspect: async () => ({ routes: [], projectionSource: 'persisted-reader', actions: [], expectedIdentity: {}, observedIdentity: {} }),
      runJourneys: async () => ({ journeys: [{
        id: 'primary', navigatedUrl: 'http://127.0.0.1:45102/', viewport: { width: 1440, height: 1000 },
        actions: ['open'], observations: [{ claimId: 'served', matched: true }],
        artifacts: [{ kind: 'png', path: '/tmp/cdt-capture/screen.png' }],
        reportPath: '/tmp/cdt-capture/report.json', tracePath: '/tmp/cdt-capture/trace.zip',
      }] }),
      digestArtifact: async () => ({ sha256: 'a'.repeat(64), bytes: 1 }),
      writeReceipt: async () => { writes += 1 },
    })
    expect(result.valid).toBe(false)
    expect(codes(result)).toContain('PRIMARY_NAVIGATION_URL_MISMATCH')
    expect(writes).toBe(0)
  })

  test('rejects incomplete journey evidence instead of self-attesting a capture', async () => {
    const { captureEvidence } = await loadCapture()
    const result = await captureEvidence({
      request: { stage: '0', evidenceId: 'E0.3', url: 'http://candidate/', mode: 'candidate-isolated', outputRoot: '/tmp/cdt-capture' },
      registry: { 0: { evidenceId: 'E0.3', declaredUrls: ['http://candidate/'], journeyIds: ['journey'] } },
      inspect: async () => ({
        routes: [], projectionSource: 'persisted-reader', actions: [],
        expectedIdentity: identity(), observedIdentity: identity(),
      }),
      runJourneys: async () => ({ journeys: [{
        id: 'journey', actions: [], observations: [], artifacts: [],
        reportPath: '/tmp/cdt-capture/report.json', tracePath: '/tmp/cdt-capture/trace.zip',
      }] }),
      digestArtifact: async () => ({ sha256: 'a'.repeat(64), bytes: 1 }),
    })
    expect(result.valid).toBe(false)
    expect(codes(result)).toContain('INCOMPLETE_JOURNEY_EVIDENCE')
    expect(result.receipt).toBeNull()
  })

  test('does not run journeys for an undeclared stage or URL', async () => {
    let ran = false
    const { captureEvidence } = await loadCapture()
    const result = await captureEvidence({
      request: { stage: '1', url: 'http://production/', mode: 'live' }, registry: {},
      inspect: async () => ({}), runJourneys: async () => { ran = true },
    })
    expect(result.valid).toBe(false)
    expect(codes(result)).toContain('UNDECLARED_BROWSER_STAGE')
    expect(ran).toBe(false)
  })
})
