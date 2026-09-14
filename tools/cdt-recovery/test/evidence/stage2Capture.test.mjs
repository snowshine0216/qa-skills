import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, onTestFinished, test } from 'vitest'
import { executeProductionCapture, validateBrowserMode } from '../../scripts/capture.mjs'
import {
  expectedIdentity, ISOLATED_URL, LIVE_URL, ORIGIN_CONTEXT, processAdapter,
  SERVED_HTML, SERVED_SHA, STAGE2_JOURNEYS, tempPrimary,
} from './fixtures/stage2CaptureFixture.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const localIndex = resolve(repositoryRoot, 'skills/customer-defect-trends/static/index.html')
const localIndexSha = createHash('sha256').update(readFileSync(localIndex)).digest('hex')
const STAGE2_SPEC = resolve(repositoryRoot, 'skills/customer-defect-trends/scripts/test/browser/recovery/navigation-capture.spec.mjs')
const STAGE0_SPEC = resolve(repositoryRoot, 'skills/customer-defect-trends/scripts/test/browser/recovery/stage0.spec.mjs')
const codes = result => (result.issues ?? []).map(({ code }) => code)
async function executePair() {
  const isolated = await tempPrimary(); const live = await tempPrimary()
  onTestFinished(async () => Promise.all([isolated.mainRoot, live.mainRoot]
    .map(root => rm(root, { recursive: true, force: true }))))
  const playwrightCalls = []; const liveCalls = []
  const isolatedResult = await executeProductionCapture({
    stage: '2', url: ISOLATED_URL, mode: 'candidate-isolated',
    outputRoot: isolated.outputRoot, identityPath: isolated.identityPath,
  }, {
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: isolated.mainRoot },
    execFile: processAdapter(playwrightCalls, { outputRoot: isolated.outputRoot, url: ISOLATED_URL }),
    fetchResource: async () => Buffer.from(SERVED_HTML),
  })
  const liveResult = await executeProductionCapture({
    stage: '2', url: LIVE_URL, mode: 'live', outputRoot: live.outputRoot,
    identityPath: live.identityPath,
  }, {
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: live.mainRoot },
    execFile: processAdapter(liveCalls, { outputRoot: live.outputRoot, url: LIVE_URL }),
    probeLive: async () => ({ listening: false }), fetchResource: async () => Buffer.from(SERVED_HTML),
  })
  return { isolated, isolatedResult, playwrightCalls, liveResult, liveCalls }
}

function assertIsolated({ isolated, isolatedResult, playwrightCalls }) {
  expect(codes(isolatedResult)).not.toContain('UNDECLARED_BROWSER_STAGE')
  expect(isolatedResult.valid).toBe(true); expect(playwrightCalls).toHaveLength(1)
  expect(playwrightCalls[0].args).toContain(STAGE2_SPEC); expect(playwrightCalls[0].args).not.toContain(STAGE0_SPEC)
  expect(playwrightCalls[0].env.CDT_RECOVERY_CAPTURE_MODE).toBe('candidate-isolated')
  expect(playwrightCalls[0].env.CDT_RECOVERY_TARGET_URL).toBe(ISOLATED_URL)
  expect(playwrightCalls[0].env.CDT_RECOVERY_BROWSER_OUTPUT).toBe(resolve(isolated.outputRoot, 'playwright'))
  expect(isolatedResult.receipt).toMatchObject({
    schema: 'cdt-browser-capture/v1', stageId: '2', evidenceId: 'E2.1',
    mode: 'candidate-isolated', sourceMode: 'persisted-fixture', realInstanceAcceptance: false,
    url: ISOLATED_URL, testIds: STAGE2_JOURNEYS, servedIdentity: expectedIdentity(),
  })
  expect(isolatedResult.receipt.servedIdentity.staticSha).not.toBe(localIndexSha)
  expect(isolatedResult.receipt.servedIdentity.staticSha).toBe(SERVED_SHA)
  expect(isolatedResult.receipt.observations.some(row =>
    row.futureLayout?.source === 'frozen-reference' && row.futureLayout.currentProductionC === false)).toBe(true)
  expect(isolatedResult.receipt.observations.some(row =>
    row.dossier?.opened === true && row.dossier.chainStepCount === 0)).toBe(true)
  expect(isolatedResult.receipt.testIds).toEqual(STAGE2_JOURNEYS)
}

function assertUnavailable({ liveResult, liveCalls }) {
  expect(liveCalls).toEqual([]); expect(liveResult.valid).toBe(false)
  expect(codes(liveResult)).toContain('LIVE_INSTANCE_UNAVAILABLE')
  expect(codes(liveResult)).not.toContain('FIXTURE_AS_LIVE')
  expect(codes(liveResult)).not.toContain('UNDECLARED_BROWSER_STAGE')
  expect(liveResult.receipt).toMatchObject({
    schema: 'cdt-browser-capture/v1', stageId: '2', evidenceId: 'E2.1', mode: 'live',
    sourceMode: 'live', realInstanceAcceptance: false, liveInstance: { status: 'unavailable' },
  })
  expect(liveResult.receipt.unresolvedLimits).toEqual(expect.arrayContaining(['real-instance-acceptance-open']))
}

describe('stage 2 capture', () => {
  test('stage 2 capture dispatches declared navigation journeys without stage 0 fallback', async () => {
    const result = await executePair(); assertIsolated(result); assertUnavailable(result)
  })

  test('treats origin context as a deep value not an object reference', () => {
    const context = { ...ORIGIN_CONTEXT }
    const base = {
      stage: '2', mode: 'live', declaredUrl: LIVE_URL, requestedUrl: LIVE_URL,
      routes: [], projectionSource: 'persisted-reader', actions: [],
      expectedIdentity: { staticSha: 'a', snapshotId: 's', bundleVersion: 'b', reviewRevision: 3, originContext: context },
    }
    const matching = validateBrowserMode({ ...base, observedIdentity: { ...base.expectedIdentity, originContext: { ...context } } })
    const mismatch = validateBrowserMode({ ...base, observedIdentity: {
      ...base.expectedIdentity, originContext: { ...context, lineageRevision: 'other' },
    } })
    expect(matching.valid).toBe(true); expect(mismatch.valid).toBe(false)
    expect(codes(mismatch)).toContain('API_ORIGIN_CONTEXT_MISMATCH')
  })

  test('rejects live manager or origins fulfillment and fixture-as-live', () => {
    const base = {
      stage: '2', mode: 'live', declaredUrl: LIVE_URL, requestedUrl: LIVE_URL,
      projectionSource: 'persisted-reader', actions: [], expectedIdentity: expectedIdentity(),
      observedIdentity: expectedIdentity(),
    }
    const origins = validateBrowserMode({ ...base, routes: [{ url: '/api/origins?reportBuild=25.12', action: 'fulfill' }] })
    const fixture = validateBrowserMode({ ...base, routes: [], sourceMode: 'persisted-fixture' })
    expect(codes(origins)).toContain('LIVE_MANAGER_INTERCEPTION_FORBIDDEN')
    expect(codes(fixture)).toContain('FIXTURE_AS_LIVE')
  })
})
