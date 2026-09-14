import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { sourceBundleDigest } from '../../lib/classification/digest.mjs'
import { humanOverlayFromRecord } from '../../lib/refresh/assess.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { assessmentPath, snapshotDir } from '../../lib/refresh/store.mjs'
import { lookupFixture, sourceIdentity } from '../classification/fixtures/lookup.mjs'
import { baseRefresh, incrementingNow } from './harness.mjs'
import {
  KEY, expectRef01Conflict, expectRef10Conflict, lookupsFor, withAssessmentHarness,
} from './fixtures/assessment.mjs'

describe('runRefresh assessment integration', () => {
  it('REF-01 Previously classified issue gains new RCA evidence keeps human class conflicted', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const { firstAssessment, second, assessment, record } = await expectRef01Conflict(outputRoot(), incrementingNow())
      expect(firstAssessment.proposed.rca.value).toBe('missed-test')
      expect(assessment.snapshotId).toBe(second.snapshotId)
      expect(assessment.sourceBundleDigest).not.toBe(firstAssessment.sourceBundleDigest)
      expect(assessment.proposed.rca.value).toBe('process-gap')
      expect(record.rcaClass).toBe('missed-test')
      expect(record.overlay.rcaAcceptedAt).toBe('2026-08-01T00:00:00.000Z')
      expect(second.decisions[KEY].rca.state).toBe('conflicted')
      expect(second.decisions[KEY].rca.effectiveValue).toBe('missed-test')
      expect(second.decisions[KEY].rca.currentlyVerified).toBe(false)
      expect(second.decisions[KEY].currentlyVerifiedFields).not.toContain('rca')
    })
  })

  it('REF-07 Shared plan digest changes while Jira issue does not refresh the assessment', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const now = incrementingNow()
      const firstLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'a'.repeat(64) }) })
      const secondLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'b'.repeat(64) }) })
      expect(sourceBundleDigest(secondLookup)).not.toBe(sourceBundleDigest(firstLookup))
      const first = await runRefresh(baseRefresh(root, { now, lookupEvidence: lookupsFor({ [KEY]: firstLookup }) }))
      const firstAssessment = await readJson(assessmentPath(snapshotDir(root, first.snapshotId), KEY))
      const second = await runRefresh(baseRefresh(root, { now, lookupEvidence: lookupsFor({ [KEY]: secondLookup }) }))
      const assessment = await readJson(assessmentPath(snapshotDir(root, second.snapshotId), KEY))
      expect(second.snapshotId).not.toBe(first.snapshotId)
      expect(assessment.sourceBundleDigest).toBe(sourceBundleDigest(secondLookup))
      expect(assessment.sourceBundleDigest).not.toBe(firstAssessment.sourceBundleDigest)
      expect(existsSync(assessmentPath(snapshotDir(root, second.snapshotId), KEY))).toBe(true)
    })
  })

  it('REF-10 Human-accepted class conflicts with fresh evidence without a stale verified label', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const { second, record } = await expectRef10Conflict(outputRoot(), incrementingNow())
      const decision = second.decisions[KEY].rca
      expect(decision.state).toBe('conflicted')
      expect(decision.state).not.toBe('human_accepted')
      expect(decision.currentlyVerified).toBe(false)
      expect(decision.conflict).toEqual({
        prior: 'missed-test', candidate: 'process-gap', evidenceChanged: true,
      })
      expect(humanOverlayFromRecord(record)).toEqual({
        rca: { value: 'missed-test', acceptedAt: '2026-08-01T00:00:00.000Z' },
      })
    })
  })
})
