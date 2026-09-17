import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, onTestFinished, test } from 'vitest'
import { executeProductionCapture } from '../../scripts/capture.mjs'
import {
  ISOLATED_URL, LIVE_URL, PILOT_KEYS, processAdapter, RELEASE_BUNDLE_PINS, SERVED_HTML,
  STAGE4_JOURNEYS, tempPrimary,
} from './fixtures/stage4CaptureFixture.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const STAGE4_SPEC = resolve(repositoryRoot, 'skills/customer-defect-trends/scripts/test/browser/recovery/applicability-capture.spec.mjs')
const codes = result => (result.issues ?? []).map(({ code }) => code)
const mutateAssets = fn => value => ({ ...value, servedAssets: fn(value.servedAssets) })
function assertRejectedCapture({ result, files }, code) {
  expect(result.valid).toBe(false)
  expect(result.receipt).toBeNull()
  expect(codes(result)).toContain(code)
  expect(existsSync(resolve(files.outputRoot, 'browser-capture.json'))).toBe(false)
}

async function runCapture({
  mode = 'candidate-isolated', url = ISOLATED_URL, mutate, mutateIdentity, probeLive, inspect,
} = {}) {
  const files = await tempPrimary({ mutateIdentity })
  onTestFinished(() => rm(files.mainRoot, { recursive: true, force: true }))
  const playwrightCalls = []
  const result = await executeProductionCapture({
    stage: '4', url, mode, outputRoot: files.outputRoot, identityPath: files.identityPath,
  }, {
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: files.mainRoot },
    execFile: processAdapter(playwrightCalls, { outputRoot: files.outputRoot, url, mutate }),
    fetchResource: async () => Buffer.from(SERVED_HTML),
    probeLive, inspect,
  })
  return { result, playwrightCalls, files }
}

describe('stage 4 capture', () => {
  test('Stage4 capture rejects forged historical members and incomplete pilot receipts', async () => {
    const missingFlags = await executeProductionCapture({ stage: '4', url: LIVE_URL })
    expect(codes(missingFlags)).toContain('MISSING_STAGE4_CAPTURE_FLAGS')
    expect(codes(missingFlags)).not.toContain('UNDECLARED_BROWSER_STAGE')

    const complete = await runCapture()
    expect(codes(complete.result)).not.toContain('UNDECLARED_BROWSER_STAGE')
    expect(complete.result.valid).toBe(true)
    expect(complete.playwrightCalls).toHaveLength(1)
    expect(complete.playwrightCalls[0].args).toContain(STAGE4_SPEC)
    expect(complete.playwrightCalls[0].env.CDT_RECOVERY_CAPTURE_MODE).toBe('candidate-isolated')
    expect(complete.playwrightCalls[0].env.CDT_RECOVERY_TARGET_URL).toBe(ISOLATED_URL)
    expect(complete.playwrightCalls[0].env.CDT_RECOVERY_BROWSER_OUTPUT).toBe(resolve(complete.files.outputRoot, 'playwright'))
    expect(complete.result.receipt.testIds).toEqual(STAGE4_JOURNEYS)
    expect(LIVE_URL).toBe('http://127.0.0.1:4320/')

    const omitPilot = value => {
      const { 'BCED-4942': _omitted, ...rest } = value.acquisitionEvidence
      return { ...value, acquisitionEvidence: rest }
    }
    const omitFamily = value => {
      const families = { ...value.acquisitionEvidence['BCIN-6936'].families }
      const { 'xmind-attachment': _omitted, ...rest } = families
      return {
        ...value,
        acquisitionEvidence: {
          ...value.acquisitionEvidence,
          'BCIN-6936': { ...value.acquisitionEvidence['BCIN-6936'], families: rest },
        },
      }
    }
    const mutations = [
      ['FORGED_HISTORICAL_MEMBER', value => ({
        ...value,
        historicalDispositions: value.historicalDispositions.map(row => row.kind === 'unrelated'
          ? { ...row, kind: 'applicable' } : row),
      })],
      ['MISSING_PILOT_RECEIPT', omitPilot],
      ['MISSING_FAMILY_RECEIPT', omitFamily],
      ['DIGEST_MISMATCH', value => ({
        ...value,
        testEvidencePins: {
          ...value.testEvidencePins,
          'BCIN-6936': { ...value.testEvidencePins['BCIN-6936'], lookupDigest: 'a'.repeat(64) },
        },
      })],
      ['MISSING_MATRIX_ENTRY', value => {
        const { 'release-entry': _omitted, ...rest } = value.matrixPins
        return { ...value, matrixPins: rest }
      }],
      ['SYNTHETIC_NEGATIVE_AS_LIVE', value => ({
        ...value, originalNegative: { ...value.originalNegative, synthetic: true, liveOriginal: true },
      })],
      ['ZERO_RUNS_CERTIFIED', value => ({
        ...value,
        acquisitionEvidence: Object.fromEntries(PILOT_KEYS.map(key => [key, {
          ...value.acquisitionEvidence[key], attemptsCount: 0, certifiedNoTesting: true, outcome: 'no-testing',
        }])),
        historicalDispositions: value.historicalDispositions.map(row => row.kind === 'unavailable'
          ? { ...row, displayedText: 'not tested' } : row),
      })],
      ['SKIPPED_REQUIRED_FAMILY', value => ({
        ...value,
        acquisitionEvidence: {
          ...value.acquisitionEvidence,
          'BCIN-6936': {
            ...value.acquisitionEvidence['BCIN-6936'],
            families: {
              ...value.acquisitionEvidence['BCIN-6936'].families,
              'planner-plan': { family: 'planner-plan', status: 'skipped' },
            },
          },
        },
      })],
    ]
    for (const [code, mutate] of mutations) {
      const row = await runCapture({ mutate })
      expect(row.result.valid, code).toBe(false)
      expect(codes(row.result), code).toContain(code)
    }
    const collapsed = await runCapture({
      mutateIdentity: value => ({
        ...value,
        casePins: Object.fromEntries(PILOT_KEYS.map(key => [key, {
          ...value.casePins[key], caseRevision: RELEASE_BUNDLE_PINS.digest,
        }])),
      }),
    })
    expect(collapsed.result.valid).toBe(false)
    expect(codes(collapsed.result)).toContain('CASE_BUNDLE_REVISION_COLLAPSE')
    const isolatedAsLive = await runCapture({
      mutateIdentity: value => ({ ...value, realInstanceAcceptance: true }),
    })
    expect(isolatedAsLive.result.valid).toBe(false)
    expect(codes(isolatedAsLive.result)).toContain('ISOLATED_MARKED_LIVE')
  })

  test('Stage4 capture preserves isolated limitation and validates original negative evidence', async () => {
    const isolated = await runCapture({ mode: 'candidate-isolated', url: ISOLATED_URL })
    expect(isolated.result.valid).toBe(true)
    expect(isolated.result.receipt).toMatchObject({
      schema: 'cdt-browser-capture/v1', stageId: '4', evidenceId: 'E4.1',
      mode: 'candidate-isolated', sourceMode: 'persisted-fixture', realInstanceAcceptance: false,
      url: ISOLATED_URL,
    })
    expect(isolated.result.receipt.unresolvedLimits).toEqual(expect.arrayContaining(['real-instance-acceptance-open']))
    expect(isolated.result.receipt.realInstanceAcceptance).toBe(false)

    const liveRoot = isolated.files.outputRoot
    const unavailable = await runCapture({
      mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: false }),
    })
    expect(unavailable.playwrightCalls).toEqual([])
    expect(unavailable.result.valid).toBe(false)
    expect(codes(unavailable.result)).toContain('LIVE_INSTANCE_UNAVAILABLE')
    expect(unavailable.result.receipt).toMatchObject({
      schema: 'cdt-browser-capture/v1', stageId: '4', evidenceId: 'E4.1', mode: 'live',
      sourceMode: 'live', realInstanceAcceptance: false, liveInstance: { status: 'unavailable' },
    })
    expect(unavailable.result.receipt.unresolvedLimits).toEqual(expect.arrayContaining(['real-instance-acceptance-open']))
    expect(unavailable.files.outputRoot).not.toBe(liveRoot)

    const synthetic = await runCapture({
      mutate: value => ({ ...value, originalNegative: { ...value.originalNegative, synthetic: true, liveOriginal: true } }),
    })
    expect(synthetic.result.valid).toBe(false)
    expect(codes(synthetic.result)).toContain('SYNTHETIC_NEGATIVE_AS_LIVE')

    const missingNegative = await runCapture({
      mode: 'live', url: LIVE_URL, probeLive: async () => ({ listening: true }),
      mutate: value => {
        const { originalNegative: _omitted, ...rest } = value
        return { ...rest, liveAcceptanceClaim: true }
      },
    })
    expect(missingNegative.result.valid).toBe(false)
    expect(codes(missingNegative.result)).toContain('ORIGINAL_NEGATIVE_EVIDENCE_MISSING')
  })

  test.each([
    ['Stage4 production capture rejects a missing observed asset despite a complete expected identity',
      assets => ({ ...assets, scripts: assets.scripts.filter(row => row.path !== '/investigation/render.mjs') }),
      'SERVED_ASSET_SET_MISMATCH'],
    ['Stage4 production capture rejects conflicting observed hashes for one required asset',
      assets => ({ ...assets, scripts: [{ path: '/investigation/events.mjs', sha256: 'c'.repeat(64) }, ...assets.scripts] }),
      'SERVED_ASSET_HASH_CONFLICT'],
    ['Stage4 production capture retains unexpected observed assets and rejects exact-set mismatch',
      assets => ({ ...assets, scripts: [...assets.scripts, { path: '/unrelated-extra.js', sha256: 'e'.repeat(64) }] }),
      'SERVED_ASSET_SET_MISMATCH'],
  ])('%s', async (_title, mutate, code) => {
    assertRejectedCapture(await runCapture({ mutate: mutateAssets(mutate) }), code)
  })
})
