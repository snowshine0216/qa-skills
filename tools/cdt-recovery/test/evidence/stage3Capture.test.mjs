import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, onTestFinished, test } from 'vitest'
import { executeProductionCapture } from '../../scripts/capture.mjs'
import {
  expectedIdentity, ISOLATED_URL, LIVE_URL, processAdapter, SERVED_HTML, SERVED_SHA,
  STAGE3_JOURNEYS, tempPrimary,
} from './fixtures/stage3CaptureFixture.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const localIndex = resolve(repositoryRoot, 'skills/customer-defect-trends/static/index.html')
const localIndexSha = createHash('sha256').update(readFileSync(localIndex)).digest('hex')
const STAGE3_SPEC = resolve(repositoryRoot, 'skills/customer-defect-trends/scripts/test/browser/recovery/investigation-capture.spec.mjs')
const STAGE2_SPEC = resolve(repositoryRoot, 'skills/customer-defect-trends/scripts/test/browser/recovery/navigation-capture.spec.mjs')
const STAGE0_SPEC = resolve(repositoryRoot, 'skills/customer-defect-trends/scripts/test/browser/recovery/stage0.spec.mjs')
const codes = result => (result.issues ?? []).map(({ code }) => code)

describe('stage 3 capture', () => {
  test('stage 3 capture dispatches six-case investigation journeys without stage 0 fallback', async () => {
    const isolated = await tempPrimary()
    onTestFinished(() => rm(isolated.mainRoot, { recursive: true, force: true }))
    const playwrightCalls = []
    const result = await executeProductionCapture({
      stage: '3', url: ISOLATED_URL, mode: 'candidate-isolated',
      outputRoot: isolated.outputRoot, identityPath: isolated.identityPath,
    }, {
      env: { ...process.env, QA_SKILLS_MAIN_ROOT: isolated.mainRoot },
      execFile: processAdapter(playwrightCalls, { outputRoot: isolated.outputRoot, url: ISOLATED_URL }),
      fetchResource: async () => Buffer.from(SERVED_HTML),
    })
    expect(codes(result)).not.toContain('UNDECLARED_BROWSER_STAGE')
    expect(result.valid).toBe(true)
    expect(playwrightCalls).toHaveLength(1)
    expect(playwrightCalls[0].args).toContain(STAGE3_SPEC)
    expect(playwrightCalls[0].args).not.toContain(STAGE0_SPEC)
    expect(playwrightCalls[0].args).not.toContain(STAGE2_SPEC)
    expect(playwrightCalls[0].env.CDT_RECOVERY_CAPTURE_MODE).toBe('candidate-isolated')
    expect(playwrightCalls[0].env.CDT_RECOVERY_TARGET_URL).toBe(ISOLATED_URL)
    expect(playwrightCalls[0].env.CDT_RECOVERY_BROWSER_OUTPUT).toBe(resolve(isolated.outputRoot, 'playwright'))
    expect(result.receipt).toMatchObject({
      schema: 'cdt-browser-capture/v1', stageId: '3', evidenceId: 'E3.1',
      mode: 'candidate-isolated', sourceMode: 'persisted-fixture', realInstanceAcceptance: false,
      url: ISOLATED_URL, testIds: STAGE3_JOURNEYS,
    })
    expect(result.receipt.testIds).toEqual(STAGE3_JOURNEYS)
    expect(result.receipt.servedIdentity.staticSha).toBe(SERVED_SHA)
    expect(result.receipt.servedIdentity.staticSha).not.toBe(localIndexSha)
    expect(result.receipt.servedIdentity.casePins).toEqual(expectedIdentity(isolated.outputRoot).casePins)
    expect(result.receipt.observations.some(row => row.hierarchy?.queue === true
      && row.hierarchy?.topSummary === false && row.primaryDeepLinked === false)).toBe(true)
    expect(result.receipt.observations.some(row => row.pilotLinks?.some(link =>
      link.caseKey === 'BCDA-9507' && link.evidenceUrls.includes('https://github.com/mstr-kiai/web-dossier/pull/20507')))).toBe(true)
    expect(LIVE_URL).toBe('http://127.0.0.1:4320/')
  })
})
