import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { executeProductionCapture } from '../../scripts/capture.mjs'
import { parseCaptureArgv } from '../../scripts/lib/evidence/stage2Capture.mjs'
import { readStage7CaptureEvidence } from '../../scripts/lib/evidence/stage7Journeys.mjs'

const LIVE_URL = 'http://127.0.0.1:4320/?view=statistics'; const ISOLATED_URL = 'http://127.0.0.1:4327/?view=statistics'
const HASH = 'a'.repeat(64)
const LIVE_TITLES = ['J-END-01', 'J-END-02', 'J-END-03', 'J-END-04', 'J-END-05', 'J-END-06', 'J-END-08']
const ALL_TITLES = [...LIVE_TITLES.slice(0, 6), 'J-END-07', 'J-END-08']
const idsFor = (titles) => ['recovery-desktop', 'recovery-mobile'].flatMap((p) => titles.map((id) => `${id}@${p}`))
const LIVE_IDS = idsFor(LIVE_TITLES); const ISOLATED_IDS = idsFor(ALL_TITLES)
const codes = (result) => (result.issues ?? []).map((row) => row.code)
function identity(overrides = {}) {
  return {
    schema: 'cdt-stage7-capture-identity/v1', candidateRevision: 'candidate-s7', staticSha: HASH,
    snapshotId: 'snapshot-s7', bundleVersion: 'bundle-s7', reviewRevision: 7, ...overrides,
  }
}

function journeyRows({ ids, url, outputRoot, mode, servedIdentity, observations }) {
  return ids.map((id) => ({
    id, mode, navigatedUrl: url, identity: structuredClone(servedIdentity),
    viewport: id.endsWith('desktop') ? { width: 1440, height: 1000 } : { width: 390, height: 844 },
    actions: ['open-statistics'], observations: observations ?? [{ claimId: id, matched: true }],
    artifacts: [], reportPath: resolve(outputRoot, `${id}.json`), tracePath: resolve(outputRoot, `${id}.zip`),
  }))
}

async function prepared() {
  const mainRoot = await mkdtemp(`${tmpdir()}/cdt-s7-capture-`)
  onTestFinished(() => rm(mainRoot, { recursive: true, force: true }))
  const outputRoot = resolve(mainRoot, 'output/customer-defect-trends/recovery/s7')
  const identityPath = resolve(outputRoot, 'capture-identity.json')
  await mkdir(outputRoot, { recursive: true })
  await writeFile(identityPath, `${JSON.stringify(identity(), null, 2)}\n`)
  return { mainRoot, outputRoot, identityPath }
}

async function capture({
  mode = 'candidate-isolated', url = ISOLATED_URL, inspect, ids, probeLive,
  servedIdentity = identity(), observations,
} = {}) {
  const files = await prepared()
  const expected = identity()
  const journeyIds = ids ?? (mode === 'live' ? LIVE_IDS : ISOLATED_IDS)
  const runtime = {
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: files.mainRoot },
    readIdentity: () => expected,
    probeLive,
    inspect: inspect ?? (async () => ({
      routes: [], projectionSource: 'persisted-reader', actions: [], sourceMode: mode,
      expectedIdentity: expected, observedIdentity: structuredClone(servedIdentity),
    })),
    runJourneys: async () => ({
      journeys: journeyRows({ ids: journeyIds, url, outputRoot: files.outputRoot, mode, servedIdentity, observations }),
    }),
    digestArtifact: async () => ({ sha256: HASH, bytes: 12 }),
  }
  const result = await executeProductionCapture({
    stage: '7', url, mode, outputRoot: files.outputRoot, identityPath: files.identityPath,
  }, runtime)
  return { files, result, expected }
}

test('Stage7 capture rejects fixture-as-live stale identity and undeclared URLs', async () => {
  expect(parseCaptureArgv([
    '--stage', '7', '--url', LIVE_URL, '--mode', 'live',
    '--output-root', '/tmp/output', '--identity', '/tmp/identity.json',
  ])).toMatchObject({ stage: '7', mode: 'live', url: LIVE_URL })

  const isolated = await capture()
  expect(isolated.result).toMatchObject({
    valid: true,
    receipt: {
      mode: 'candidate-isolated',
      sourceMode: 'candidate-isolated',
      realInstanceAcceptance: false,
    },
  })
  expect(isolated.result.receipt.realInstanceAcceptance).toBe(false)

  const copied = await capture({
    inspect: async () => {
      const same = identity()
      return {
        routes: [], projectionSource: 'persisted-reader', actions: [],
        sourceMode: 'candidate-isolated', expectedIdentity: same, observedIdentity: same,
      }
    },
  })
  expect(codes(copied.result)).toContain('EXPECTED_IDENTITY_NOT_OBSERVED')

  const fixtureLive = await capture({
    mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: true }),
    inspect: async () => ({
      routes: [], projectionSource: 'persisted-reader', actions: [],
      sourceMode: 'persisted-fixture',
      expectedIdentity: identity(),
      observedIdentity: structuredClone(identity()),
    }),
  })
  expect(codes(fixtureLive.result)).toContain('FIXTURE_AS_LIVE')

  const undeclaredHost = await capture({
    mode: 'live', url: 'http://example.invalid/?view=statistics',
  })
  expect(codes(undeclaredHost.result)).toContain('UNDECLARED_BROWSER_URL')

  const undeclaredQuery = await capture({
    mode: 'live', url: 'http://127.0.0.1:4320/?view=statistics&featureRelease=25.12',
  })
  expect(codes(undeclaredQuery.result)).toContain('UNDECLARED_BROWSER_URL')

  const isolatedOnLivePort = await capture({
    mode: 'candidate-isolated', url: LIVE_URL,
  })
  expect(codes(isolatedOnLivePort.result)).toContain('UNDECLARED_BROWSER_URL')

  const unavailable = await capture({
    mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: false }),
  })
  expect(codes(unavailable.result)).toContain('LIVE_INSTANCE_UNAVAILABLE')
  expect(unavailable.result.receipt).toMatchObject({
    schema: 'cdt-browser-capture/v1',
    evidenceId: 'E7.1',
    sourceMode: 'live',
    realInstanceAcceptance: false,
    liveInstance: { status: 'unavailable' },
    unresolvedLimits: expect.arrayContaining(['live-instance-unavailable']),
    servedIdentity: null,
  })
  expect(unavailable.result.receipt.e71Accepted).not.toBe(true)
  expect(existsSync(resolve(unavailable.files.outputRoot, 'browser-capture.json'))).toBe(true)

  const notCollected = await capture({
    mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: true }),
    observations: [{ claimId: 'prevention', collection: 'not-collected' }],
  })
  expect(notCollected.result.receipt.unresolvedLimits).toEqual(
    expect.arrayContaining(['live-snapshot-not-collected']),
  )
  expect(notCollected.result.receipt.realInstanceAcceptance).toBe(true)
  expect(notCollected.result.receipt.e71Accepted).toBe(false)
})

test('isolated capture rejects stale persist-fixture identity and staticSha mismatch', async () => {
  const persist = identity({
    snapshotId: '2026-09-07T12-00-02-000Z', bundleVersion: 's6-findings-complete',
    reviewRevision: 0, candidateRevision: 's6-findings-complete',
  })
  const stale = await capture({ servedIdentity: persist })
  expect(codes(stale.result)).toEqual(expect.arrayContaining([
    'API_SNAPSHOT_MISMATCH', 'API_BUNDLE_MISMATCH', 'API_REVIEW_REVISION_MISMATCH', 'CANDIDATE_REVISION_MISMATCH',
  ]))
  const mismatch = await capture({ servedIdentity: { ...persist, staticSha: 'b'.repeat(64) } })
  expect(codes(mismatch.result)).toContain('SERVED_STATIC_SHA_MISMATCH')
})

test.each([
  ['candidateRevision', 'wrong-candidate', 'CANDIDATE_REVISION_MISMATCH'],
  ['snapshotId', 'wrong-snapshot', 'API_SNAPSHOT_MISMATCH'],
  ['bundleVersion', 'wrong-bundle', 'API_BUNDLE_MISMATCH'],
  ['reviewRevision', 999, 'API_REVIEW_REVISION_MISMATCH'],
])('isolated capture rejects wrong %s independently', async (field, value, code) => {
  const captured = await capture({ servedIdentity: identity({ [field]: value }) })
  expect(codes(captured.result)).toContain(code)
})

test('readStage7CaptureEvidence rejects a passed result with only trace.zip', async () => {
  const dir = await mkdtemp(`${tmpdir()}/cdt-s7-evidence-`)
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const tracePath = resolve(dir, 'trace.zip')
  const pngPath = resolve(dir, 'J-END-01.png')
  const served = Object.fromEntries(Object.entries(identity()).filter(([key]) => key !== 'schema'))
  await writeFile(tracePath, 'trace')
  const read = (attachments) => readStage7CaptureEvidence({
    title: 'J-END-01', projectName: 'recovery-desktop',
    testResult: { status: 'passed', attachments }, readFile: readFileSync,
  })
  expect(() => read([{ name: 'trace', path: tracePath }]))
    .toThrow('Incomplete Playwright result: J-END-01@recovery-desktop')
  await writeFile(pngPath, 'png')
  const body = Buffer.from(`${JSON.stringify(served)}\n`).toString('base64')
  const stage7Body = Buffer.from(JSON.stringify({ schema: 'cdt-stage7-journey-evidence/v1', journeyId: 'J-END-01', captureMode: 'candidate-isolated', targetUrl: ISOLATED_URL, api: { manager: served }, observations: [], identityObservation: { staticSha: served.staticSha, snapshotId: served.snapshotId, bundleVersion: served.bundleVersion, reviewRevision: served.reviewRevision, candidateRevision: served.candidateRevision, status: 'captured' } })).toString('base64')
  expect(read([
    { name: 'trace', path: tracePath },
    { name: 'served-identity', contentType: 'application/json', body },
    { name: 'stage7-journey-evidence', contentType: 'application/json', body: stage7Body },
  ])).toMatchObject({
    status: 'passed', identity: served,
    artifacts: [
      { kind: 'png-desktop', path: pngPath },
      { kind: 'api-json', path: resolve(dir, 'stage7-journey-evidence.json') },
    ],
  })
})
