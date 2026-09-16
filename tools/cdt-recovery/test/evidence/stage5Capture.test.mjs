import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, onTestFinished, test } from 'vitest'
import { executeProductionCapture } from '../../scripts/capture.mjs'
import { parseCaptureArgv } from '../../scripts/lib/evidence/stage2Capture.mjs'

const LIVE_URL = 'http://127.0.0.1:4320/statistics'
const ISOLATED_URL = 'http://127.0.0.1:59993/'
const SERVED_SHA = 'ab'.repeat(32)
const STAGE5_JOURNEYS = Object.freeze([
  'S5-METRIC-FULFILLMENT@recovery-desktop', 'S5-COMPARISON-POPULATIONS@recovery-desktop',
  'S5-METRIC-FULFILLMENT@recovery-mobile', 'S5-COMPARISON-POPULATIONS@recovery-mobile',
])
const STAGE5_SPEC = resolve(dirname(fileURLToPath(import.meta.url)),
  '../../../../skills/customer-defect-trends/scripts/test/browser/recovery/metrics-capture.spec.mjs')
const HASH = 'cd'.repeat(32)
const codes = (result) => (result.issues ?? []).map(({ code }) => code)
const ASSET_SET = Object.freeze({
  index: { path: '/', sha256: SERVED_SHA },
  scripts: [{ path: '/app.js', sha256: HASH }],
  styles: [{ path: '/metrics.css', sha256: HASH }],
})

function identityOf() {
  return {
    candidateRevision: 'candidate-s5', staticSha: SERVED_SHA, snapshotId: 'snap-1',
    bundleVersion: 'bundle-1', reviewRevision: 3,
    originContext: { snapshotId: 'snap-1', reviewRevision: 3, featureRelease: '25.12' },
    assetSet: { ...ASSET_SET, scripts: [...ASSET_SET.scripts], styles: [...ASSET_SET.styles] },
    fulfillmentDigest: HASH, metricReleasePins: { '25.12': HASH, '25.11': HASH, '25.08': HASH },
  }
}

function journeys(url) {
  return STAGE5_JOURNEYS.map((id) => ({
    id, navigatedUrl: url,
    viewport: id.endsWith('desktop') ? { width: 1440, height: 1000 } : { width: 390, height: 844 },
    actions: ['open-statistics'], observations: [{ claimId: id.split('@')[0], matched: true }],
    artifacts: [], reportPath: `${url}report.json`, tracePath: `${url}trace.zip`,
  }))
}

async function tempOutput() {
  const mainRoot = await mkdtemp(`${tmpdir()}/cdt-s55-cap-`)
  onTestFinished(() => rm(mainRoot, { recursive: true, force: true }))
  const outputRoot = resolve(mainRoot, 'output/customer-defect-trends/recovery/s5')
  await mkdir(outputRoot, { recursive: true })
  const identity = identityOf()
  const identityPath = resolve(outputRoot, 'capture-identity.json')
  await writeFile(identityPath, `${JSON.stringify(identity, null, 2)}\n`)
  return { mainRoot, outputRoot, identityPath, identity }
}

function observedOf(identity) {
  return {
    candidateRevision: identity.candidateRevision,
    staticSha: identity.staticSha, snapshotId: identity.snapshotId, bundleVersion: identity.bundleVersion,
    reviewRevision: identity.reviewRevision, originContext: { ...identity.originContext },
    assetSet: { index: { ...identity.assetSet.index }, scripts: identity.assetSet.scripts.map((row) => ({ ...row })),
      styles: identity.assetSet.styles.map((row) => ({ ...row })) },
  }
}

async function runCapture({ mode = 'candidate-isolated', url = ISOLATED_URL, inspect, probeLive, mutateObserved } = {}) {
  const files = await tempOutput()
  const identity = files.identity
  const result = await executeProductionCapture({
    stage: '5', url, mode, outputRoot: files.outputRoot, identityPath: files.identityPath,
  }, {
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: files.mainRoot },
    readIdentity: () => identity,
    probeLive,
    inspect: inspect ?? (async () => ({
      routes: [], projectionSource: 'persisted-reader', actions: [],
      sourceMode: mode === 'live' ? 'live' : 'persisted-fixture',
      expectedIdentity: identity,
      observedIdentity: mutateObserved ? mutateObserved(observedOf(identity)) : observedOf(identity),
    })),
    runJourneys: async () => ({
      journeys: journeys(url).map((row) => ({
        ...row, reportPath: resolve(files.outputRoot, `${row.id}.json`),
        tracePath: resolve(files.outputRoot, `${row.id}.zip`),
      })),
    }),
    digestArtifact: async () => ({ sha256: HASH, bytes: 12 }),
  })
  return { result, files }
}

describe('stage 5 capture', () => {
  test('Stage5 capture rejects expected identity as observation and fixture as live', async () => {
    const parsed = parseCaptureArgv([
      '--stage', '5', '--url', LIVE_URL, '--mode', 'live',
      '--output-root', '/tmp/out', '--identity', '/tmp/identity.json',
    ])
    expect(parsed).toMatchObject({ stage: '5', url: LIVE_URL, mode: 'live' })

    const missing = await executeProductionCapture({ stage: '5', url: LIVE_URL })
    expect(codes(missing)).toContain('MISSING_STAGE5_CAPTURE_FLAGS')
    expect(codes(missing)).not.toContain('UNDECLARED_BROWSER_STAGE')

    const isolated = await runCapture()
    expect(isolated.result.valid).toBe(true)
    expect(isolated.result.receipt.mode).toBe('candidate-isolated')
    expect(isolated.result.receipt.sourceMode).toBe('persisted-fixture')
    expect(isolated.result.receipt.unresolvedLimits).toEqual(expect.arrayContaining(['real-instance-acceptance-open']))
    expect(isolated.result.receipt.testIds).toEqual(STAGE5_JOURNEYS)

    const copied = await runCapture({
      inspect: async () => {
        const expected = identityOf()
        return {
          routes: [], projectionSource: 'persisted-reader', actions: [], sourceMode: 'persisted-fixture',
          expectedIdentity: expected, observedIdentity: expected,
        }
      },
    })
    expect(copied.result.valid).toBe(false)
    expect(codes(copied.result)).toContain('EXPECTED_IDENTITY_AS_OBSERVATION')
    expect(copied.result.receipt).toBeNull()

    const fixtureLive = await runCapture({
      mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: true }),
      inspect: async () => ({
        routes: [], projectionSource: 'persisted-reader', actions: [], sourceMode: 'persisted-fixture',
        expectedIdentity: identityOf(), observedIdentity: observedOf(identityOf()),
      }),
    })
    expect(codes(fixtureLive.result)).toContain('FIXTURE_AS_LIVE')

    const missingAsset = await runCapture({
      mutateObserved: (observed) => ({ ...observed, assetSet: { ...observed.assetSet, scripts: [] } }),
    })
    expect(codes(missingAsset.result)).toContain('SERVED_ASSET_SET_MISMATCH')

    const unavailable = await runCapture({
      mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: false }),
    })
    expect(unavailable.result.valid).toBe(false)
    expect(codes(unavailable.result)).toContain('LIVE_INSTANCE_UNAVAILABLE')
    expect(unavailable.result.receipt).toMatchObject({
      mode: 'live', sourceMode: 'live', realInstanceAcceptance: false, liveInstance: { status: 'unavailable' },
    })
    expect(existsSync(resolve(unavailable.files.outputRoot, 'browser-capture.json'))).toBe(true)

    const intercepted = await runCapture({
      mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: true }),
      inspect: async () => ({
        routes: [{ url: '/api/manager?release=25.12', action: 'fulfill' }],
        projectionSource: 'persisted-reader', actions: [], sourceMode: 'live',
        expectedIdentity: identityOf(), observedIdentity: observedOf(identityOf()),
      }),
    })
    expect(codes(intercepted.result)).toContain('LIVE_MANAGER_INTERCEPTION_FORBIDDEN')

    const mutated = await runCapture({
      inspect: async () => ({
        routes: [], projectionSource: 'persisted-reader',
        actions: [{ type: 'write', path: '/tmp/CURRENT.json' }], sourceMode: 'persisted-fixture',
        expectedIdentity: identityOf(), observedIdentity: observedOf(identityOf()),
      }),
    })
    expect(codes(mutated.result)).toContain('PRODUCTION_MUTATION_FORBIDDEN')
    expect(STAGE5_SPEC.endsWith('metrics-capture.spec.mjs')).toBe(true)
  })
})
