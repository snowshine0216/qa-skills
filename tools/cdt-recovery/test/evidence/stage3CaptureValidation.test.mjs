import { rm } from 'node:fs/promises'
import { describe, expect, onTestFinished, test } from 'vitest'
import { buildCasePacket, caseSemanticDigest } from '../../../../skills/customer-defect-trends/scripts/lib/investigation/casePacket.mjs'
import { projectCasePacket } from '../../../../skills/customer-defect-trends/scripts/lib/investigation/caseProjection.mjs'
import { executeProductionCapture } from '../../scripts/capture.mjs'
import { orderAssetSet, validatePacketPin } from '../../scripts/lib/evidence/stage3Evidence.mjs'
import { sameIdentityValue } from '../../scripts/lib/evidence/stage2Capture.mjs'
import {
  CASE_PINS, ISOLATED_URL, LIVE_URL, processAdapter, QUEUE_CONTEXT, SERVED_HTML, tempPrimary,
} from './fixtures/stage3CaptureFixture.mjs'

const codes = result => (result.issues ?? []).map(({ code }) => code)
const sha = value => `${value}${'0'.repeat(64)}`.slice(0, 64)

async function prepared(mode, url) {
  const files = await tempPrimary()
  onTestFinished(() => rm(files.mainRoot, { recursive: true, force: true }))
  return { files, url, mode }
}

describe('stage 3 capture validation', () => {
  test('stage 3 capture rejects case response fulfillment in live mode', async () => {
    const { files } = await prepared('live', LIVE_URL)
    const result = await executeProductionCapture({
      stage: '3', url: LIVE_URL, mode: 'live',
      outputRoot: files.outputRoot, identityPath: files.identityPath,
    }, {
      env: { ...process.env, QA_SKILLS_MAIN_ROOT: files.mainRoot },
      probeLive: async () => ({ listening: true }),
      inspect: async () => ({
        routes: [{ url: '/api/cases?reportBuild=25.12', action: 'fulfill' }],
        projectionSource: 'persisted-reader', actions: [],
        expectedIdentity: files.identity, observedIdentity: files.identity,
      }),
      runJourneys: async () => ({ journeys: [] }),
      fetchResource: async () => Buffer.from(SERVED_HTML),
    })
    expect(result.valid).toBe(false)
    expect(codes(result)).toContain('LIVE_MANAGER_INTERCEPTION_FORBIDDEN')
    expect(result.receipt?.realInstanceAcceptance ?? false).toBe(false)
  })

  test('stage 3 capture rejects mixed case revisions and missing acquisition ledgers', async () => {
    const mixedFiles = await tempPrimary()
    const missingFiles = await tempPrimary()
    onTestFinished(() => Promise.all([mixedFiles.mainRoot, missingFiles.mainRoot]
      .map(root => rm(root, { recursive: true, force: true }))))
    const mixedCalls = []; const missingCalls = []
    const mixed = await executeProductionCapture({
      stage: '3', url: ISOLATED_URL, mode: 'candidate-isolated',
      outputRoot: mixedFiles.outputRoot, identityPath: mixedFiles.identityPath,
    }, {
      env: { ...process.env, QA_SKILLS_MAIN_ROOT: mixedFiles.mainRoot },
      execFile: processAdapter(mixedCalls, {
        outputRoot: mixedFiles.outputRoot, url: ISOLATED_URL,
        mutate: value => ({
          ...value,
          casePins: { ...value.casePins, 'BCIN-6936': { ...CASE_PINS['BCIN-6936'], caseRevision: sha('f') } },
        }),
      }),
      fetchResource: async () => Buffer.from(SERVED_HTML),
    })
    const missing = await executeProductionCapture({
      stage: '3', url: ISOLATED_URL, mode: 'candidate-isolated',
      outputRoot: missingFiles.outputRoot, identityPath: missingFiles.identityPath,
    }, {
      env: { ...process.env, QA_SKILLS_MAIN_ROOT: missingFiles.mainRoot },
      execFile: processAdapter(missingCalls, {
        outputRoot: missingFiles.outputRoot, url: ISOLATED_URL,
        mutate: value => {
          const { 'BCFR-4871': _omitted, ...rest } = value.pilotAcquisition
          return { ...value, pilotAcquisition: rest }
        },
      }),
      fetchResource: async () => Buffer.from(SERVED_HTML),
    })
    expect(mixed.valid).toBe(false)
    expect(codes(mixed)).toContain('CASE_REVISION_MISMATCH')
    expect(missing.valid).toBe(false)
    expect(codes(missing)).toContain('MISSING_ACQUISITION_LEDGER')
  })

  test('stage 3 unavailable live server never becomes real instance acceptance', async () => {
    const { files } = await prepared('live', LIVE_URL)
    const calls = []
    const result = await executeProductionCapture({
      stage: '3', url: LIVE_URL, mode: 'live',
      outputRoot: files.outputRoot, identityPath: files.identityPath,
    }, {
      env: { ...process.env, QA_SKILLS_MAIN_ROOT: files.mainRoot },
      execFile: processAdapter(calls, { outputRoot: files.outputRoot, url: LIVE_URL }),
      probeLive: async () => ({ listening: false }),
      fetchResource: async () => Buffer.from(SERVED_HTML),
    })
    expect(calls).toEqual([])
    expect(result.valid).toBe(false)
    expect(codes(result)).toContain('LIVE_INSTANCE_UNAVAILABLE')
    expect(codes(result)).not.toContain('FIXTURE_AS_LIVE')
    expect(codes(result)).not.toContain('UNDECLARED_BROWSER_STAGE')
    expect(result.receipt).toMatchObject({
      schema: 'cdt-browser-capture/v1', stageId: '3', evidenceId: 'E3.1', mode: 'live',
      sourceMode: 'live', realInstanceAcceptance: false, liveInstance: { status: 'unavailable' },
    })
    expect(result.receipt.unresolvedLimits).toEqual(expect.arrayContaining(['real-instance-acceptance-open']))
  })

  test('does not hash a projected case DTO as the packet revision', () => {
    const pin = CASE_PINS['BCDA-9507']
    const packet = buildCasePacket({
      caseKey: 'BCDA-9507',
      context: { ...QUEUE_CONTEXT, caseRevision: pin.caseRevision },
      availability: 'captured',
      complaint: { summary: 'iframe never paints', reportBuild: '25.12' },
      evidence: [{ id: 'e1', kind: 'jira-issue' }],
    })
    const projected = projectCasePacket(packet, { jiraBrowseBase: '' })
    expect(caseSemanticDigest(projected)).not.toBe(pin.caseRevision)
    expect(projected.context.caseRevision).toBe(pin.caseRevision)
    expect(() => validatePacketPin({ packet: projected, pin })).not.toThrow()
    expect(() => validatePacketPin({
      packet: projected, pin: { ...pin, caseRevision: 'f'.repeat(64) },
    })).toThrow(/semantic revision/)
  })

  test('treats served asset identity as an unordered path set', () => {
    const index = { path: '/', sha256: 'a'.repeat(64) }
    const left = {
      index,
      scripts: [{ path: '/b.js', sha256: 'b'.repeat(64) }, { path: '/a.js', sha256: 'c'.repeat(64) }],
      styles: [{ path: '/z.css', sha256: 'd'.repeat(64) }, { path: '/a.css', sha256: 'e'.repeat(64) }],
    }
    const right = {
      index,
      scripts: [...left.scripts].reverse(),
      styles: [...left.styles].reverse(),
    }
    expect(sameIdentityValue('assetSet', left, right)).toBe(false)
    expect(sameIdentityValue('assetSet', orderAssetSet(left), orderAssetSet(right))).toBe(true)
  })
})
