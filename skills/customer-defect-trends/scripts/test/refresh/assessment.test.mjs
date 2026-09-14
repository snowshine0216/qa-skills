import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { assessRecord } from '../../lib/classification/assess.mjs'
import { ASSESSMENT_SCHEMA_VERSION, PERSISTED_ASSESSMENT_SCHEMA_VERSION } from '../../lib/classification/schema.mjs'
import { emptyOverlay } from '../../lib/record/schema.mjs'
import { humanOverlayFromRecord } from '../../lib/refresh/assess.mjs'
import { unknownLookup } from '../../lib/refresh/evidenceWrite.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
import { assessmentPath, evidencePath, snapshotDir } from '../../lib/refresh/store.mjs'
import { baseRefresh, fixtureIssueKeys, incrementingNow } from './harness.mjs'
import { KEY, VERSIONS, sidecarKeys, withAssessmentHarness } from './fixtures/assessment.mjs'

describe('humanOverlayFromRecord', () => {
  it('maps independently accepted overlay fields and ignores unset stamps', () => {
    expect(humanOverlayFromRecord({
      deliverySurface: ['Library-Report'],
      capability: ['export'],
      rcaClass: 'missed-test',
      overlay: {
        deliverySurfaceAcceptedAt: null,
        capabilityAcceptedAt: null,
        rcaAcceptedAt: '2026-08-01T00:00:00.000Z',
      },
    })).toEqual({
      rca: { value: 'missed-test', acceptedAt: '2026-08-01T00:00:00.000Z' },
    })
  })
})

describe('runRefresh assessment integration', () => {
  it('default fixture runRefresh writes one evidence and assessment sidecar per active key and completes', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const result = await runRefresh(baseRefresh(root))
      expect(result.fullRefreshComplete).toBe(true)
      expect(result.assessmentIntegrated).toBe(true)
      expect(result.assessmentStatus).toBe('complete')
      expect(result.refreshStatus).toBe('published')
      const staging = snapshotDir(root, result.snapshotId)
      const keys = [...fixtureIssueKeys()].sort()
      expect(sidecarKeys(join(staging, 'evidence'))).toEqual(keys)
      expect(sidecarKeys(join(staging, 'assessments'))).toEqual(keys)
      const evidence = await readJson(evidencePath(staging, KEY))
      expect(evidence.evidenceStatus).toBe('unknown')
      expect(evidence.unknown.reason).toBe('missing-feature-id')
      const assessment = await readJson(assessmentPath(staging, KEY))
      expect(assessment.schemaVersion).toBe(PERSISTED_ASSESSMENT_SCHEMA_VERSION)
      expect(result.assessments[0].schemaVersion).toBe(ASSESSMENT_SCHEMA_VERSION)
      expect(assessment.outcome).toBe('insufficient_evidence')
      expect(assessment.classifierVersion).toBe(VERSIONS.classifierVersion)
      expect(assessment.promptVersion).toBe(VERSIONS.promptVersion)
      const current = await readCurrent(root)
      expect(current.fullRefreshComplete).toBe(true)
      expect(current.assessmentStatus).toBe('complete')
      expect(current.assessmentIntegrated).toBe(true)
      expect(result.records.every((record) => (
        JSON.stringify(record.overlay) === JSON.stringify(emptyOverlay())
      ))).toBe(true)
    })
  })

  it('empty or missing assessment batch cannot publish CURRENT', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const now = incrementingNow()
      const first = await runRefresh(baseRefresh(root, { now }))
      const before = readFileSync(join(root, 'CURRENT.json'), 'utf8')
      await expect(runRefresh(baseRefresh(root, { now, assessments: [] }))).rejects.toThrow(/missing/)
      expect(readFileSync(join(root, 'CURRENT.json'), 'utf8')).toBe(before)
      expect((await readCurrent(root)).snapshotId).toBe(first.snapshotId)
      await expect(runRefresh(baseRefresh(root, {
        now,
        assessments: [assessRecord({
          key: KEY, snapshotId: 'foreign-snap',
          lookup: unknownLookup({ key: KEY, cutoffAt: '2026-09-07T12:00:00.000Z' }),
          proposal: {}, versions: VERSIONS,
        })],
      }))).rejects.toThrow(/missing|foreign|stale/)
      expect(readFileSync(join(root, 'CURRENT.json'), 'utf8')).toBe(before)
    })
  })
})
