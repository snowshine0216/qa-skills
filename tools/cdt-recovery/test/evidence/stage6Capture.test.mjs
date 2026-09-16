import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, onTestFinished, test } from 'vitest'
import { executeProductionCapture } from '../../scripts/capture.mjs'
import { parseCaptureArgv } from '../../scripts/lib/evidence/stage2Capture.mjs'

const LIVE_URL = 'http://127.0.0.1:4320/?view=origins'
const ISOLATED_URL = 'http://127.0.0.1:54326/?view=investigation'
const HASH = 'a'.repeat(64)
const LIVE_IDS = [
  'S6-FINDINGS-ACTIONS-LIVE@recovery-desktop',
  'S6-FINDINGS-ACTIONS-LIVE@recovery-mobile',
]
const ISOLATED_IDS = [
  'S6-FINDINGS-ACTIONS-LIVE@recovery-desktop',
  'S6-SYNTHETIC-LIFECYCLE@recovery-desktop',
  'S6-FINDINGS-ACTIONS-LIVE@recovery-mobile',
  'S6-SYNTHETIC-LIFECYCLE@recovery-mobile',
]

function identity() {
  return {
    schema: 'cdt-stage6-capture-identity/v1',
    candidateRevision: 'candidate-s6',
    staticSha: HASH,
    snapshotId: 'snapshot-s6',
    bundleVersion: 'bundle-s6',
    reviewRevision: 6,
    originContext: { snapshotId: 'snapshot-s6', reviewRevision: 6 },
    proofSearchDigest: HASH,
    fulfillmentDigest: HASH,
  }
}

function journeyRows({ ids, url, outputRoot, mode, servedIdentity }) {
  return ids.map((id) => ({
    id,
    synthetic: id.startsWith('S6-SYNTHETIC'),
    mode,
    navigatedUrl: url,
    identity: structuredClone(servedIdentity),
    viewport: id.endsWith('desktop') ? { width: 1440, height: 1000 } : { width: 390, height: 844 },
    actions: ['open-findings'],
    observations: [{ claimId: id, matched: true }],
    artifacts: [],
    reportPath: resolve(outputRoot, `${id}.json`),
    tracePath: resolve(outputRoot, `${id}.zip`),
  }))
}

async function prepared() {
  const mainRoot = await mkdtemp(`${tmpdir()}/cdt-s6-capture-`)
  onTestFinished(() => rm(mainRoot, { recursive: true, force: true }))
  const outputRoot = resolve(mainRoot, 'output/customer-defect-trends/recovery/s6')
  const identityPath = resolve(outputRoot, 'capture-identity.json')
  await mkdir(outputRoot, { recursive: true })
  await writeFile(identityPath, `${JSON.stringify(identity(), null, 2)}\n`)
  return { mainRoot, outputRoot, identityPath }
}

async function capture({
  mode = 'candidate-isolated', url = ISOLATED_URL, inspect, ids, probeLive,
  isInspectOmitted = false, servedIdentity = identity(),
} = {}) {
  const files = await prepared()
  const expected = identity()
  const journeyIds = ids ?? (mode === 'live' ? LIVE_IDS : ISOLATED_IDS)
  const defaultInspect = async () => ({
    routes: [],
    projectionSource: 'persisted-reader',
    actions: [],
    sourceMode: mode === 'live' ? 'live' : 'persisted-fixture',
    expectedIdentity: expected,
    observedIdentity: structuredClone(expected),
  })
  const runtime = {
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: files.mainRoot },
    readIdentity: () => expected,
    probeLive,
    ...(!isInspectOmitted && { inspect: inspect ?? defaultInspect }),
    runJourneys: async () => ({
      journeys: journeyRows({
        ids: journeyIds, url, outputRoot: files.outputRoot, mode, servedIdentity,
      }),
    }),
    digestArtifact: async () => ({ sha256: HASH, bytes: 12 }),
  }
  const result = await executeProductionCapture({
    stage: '6', url, mode, outputRoot: files.outputRoot, identityPath: files.identityPath,
  }, runtime)
  return { files, result, expected }
}

const codes = (result) => (result.issues ?? []).map((row) => row.code)

test('Stage6 capture rejects expected identity as observation synthetic journey as live and fixture as live', async () => {
  expect(parseCaptureArgv([
    '--stage', '6', '--url', LIVE_URL, '--mode', 'live',
    '--output-root', '/tmp/output', '--identity', '/tmp/identity.json',
  ])).toMatchObject({ stage: '6', mode: 'live', url: LIVE_URL })

  const valid = await capture()
  expect(valid.result).toMatchObject({
    valid: true,
    receipt: { mode: 'candidate-isolated', sourceMode: 'persisted-fixture', realInstanceAcceptance: false },
  })

  const freshServedIdentity = {
    ...identity(),
    staticSha: 'b'.repeat(64),
    snapshotId: 'fresh-snapshot-s6',
    bundleVersion: 'fresh-bundle-s6',
    originContext: { snapshotId: 'fresh-snapshot-s6', reviewRevision: 6 },
  }
  const defaultInspect = await capture({
    isInspectOmitted: true,
    servedIdentity: freshServedIdentity,
  })
  expect(defaultInspect.result).toMatchObject({
    valid: true,
    receipt: {
      mode: 'candidate-isolated',
      sourceMode: 'persisted-fixture',
      realInstanceAcceptance: false,
    },
  })

  const copied = await capture({
    inspect: async () => {
      const same = identity()
      return {
        routes: [], projectionSource: 'persisted-reader', actions: [],
        sourceMode: 'persisted-fixture', expectedIdentity: same, observedIdentity: same,
      }
    },
  })
  expect(codes(copied.result)).toContain('EXPECTED_IDENTITY_NOT_OBSERVED')

  const syntheticLive = await capture({
    mode: 'live', url: LIVE_URL, ids: ISOLATED_IDS,
    probeLive: async () => ({ listening: true }),
  })
  expect(codes(syntheticLive.result)).toContain('SYNTHETIC_JOURNEY_CLAIMED_LIVE')

  const fixtureLive = await capture({
    mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: true }),
    inspect: async () => ({
      routes: [], projectionSource: 'persisted-reader', actions: [],
      sourceMode: 'persisted-fixture',
      expectedIdentity: identity(),
      observedIdentity: identity(),
    }),
  })
  expect(codes(fixtureLive.result)).toContain('FIXTURE_AS_LIVE')

  const unavailable = await capture({
    mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: false }),
  })
  expect(unavailable.result.receipt).toMatchObject({
    schema: 'cdt-browser-capture/v1',
    realInstanceAcceptance: false,
    unresolvedLimits: ['live-instance-unavailable'],
  })
  expect(existsSync(resolve(unavailable.files.outputRoot, 'browser-capture.json'))).toBe(true)
})
