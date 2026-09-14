import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { sourceBundleDigest } from '../../lib/classification/digest.mjs'
import { ASSESSMENT_SCHEMA_VERSION } from '../../lib/classification/schema.mjs'
import { emptyOverlay } from '../../lib/record/schema.mjs'
import { readRecord } from '../../lib/record/persist.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { assessmentPath, snapshotDir } from '../../lib/refresh/store.mjs'
import { adjacentCoverageLookup, lookupFixture, sourceIdentity } from '../classification/fixtures/lookup.mjs'
import { DRAFT_SCHEMA_VERSION } from '../../lib/overlay/draftSchema.mjs'
import { managerProjectionPath } from '../../lib/projection/write.mjs'
import { testPlanningPath } from '../../lib/export/testPlanning.mjs'
import { baseRefresh, fixtureIssueKeys, incrementingNow } from './harness.mjs'
import {
  KEY, assessAll, classifiedProposal, finalizeChangedRcaEvidence, lookupsFor,
  sha256File, sidecarKeys, withAssessmentHarness,
} from './fixtures/assessment.mjs'

function writeS14ArtifactHashes({ snapshotId, sourceBundleDigest: digest, artifactHashes }) {
  if (!process.env.CDT_S1_4_ARTIFACT_HASHES) return
  writeFileSync(process.env.CDT_S1_4_ARTIFACT_HASHES, `${JSON.stringify({
    snapshotId, sourceBundleDigest: digest, artifactHashes,
  }, null, 2)}\n`)
}

describe('runRefresh assessment integration', () => {
  it('final published projection and export bind finalized assessment and evidence hashes', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const now = incrementingNow()
      const firstLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'a'.repeat(64) }) })
      const secondLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'b'.repeat(64) }) })
      const final = await finalizeChangedRcaEvidence(root, now, firstLookup, secondLookup)
      const published = snapshotDir(root, final.snapshotId)
      const assessment = await readJson(assessmentPath(published, KEY))
      const projection = await readJson(managerProjectionPath(published))
      const exported = await readJson(testPlanningPath(published))
      const exportRecord = exported.records.find((record) => record.key === KEY)
      expect(assessment.sourceBundleDigest).toBe(sourceBundleDigest(secondLookup))
      expect(assessment.proposed.rca.value).toBe('process-gap')
      expect(final.decisions[KEY].rca).toMatchObject({
        state: 'conflicted', effectiveValue: 'missed-test', currentlyVerified: false,
      })
      expect(projection.decisions.rca.conflicted).toEqual({ count: 1, denominator: 8 })
      expect(projection.decisions.rca.currentlyVerified).toEqual({ count: 0, denominator: 8 })
      expect(exportRecord.decision.rca).toEqual({ state: 'conflicted', effectiveValue: 'missed-test' })
      const artifactHashes = {
        assessment: sha256File(assessmentPath(published, KEY)),
        projection: sha256File(managerProjectionPath(published)),
        export: sha256File(testPlanningPath(published)),
      }
      expect(Object.values(artifactHashes).every((digest) => /^[a-f0-9]{64}$/.test(digest))).toBe(true)
      writeS14ArtifactHashes({
        snapshotId: final.snapshotId, sourceBundleDigest: assessment.sourceBundleDigest, artifactHashes,
      })
    })
  })

  it('does not stamp overlay fields via automatic acceptance', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const lookup = adjacentCoverageLookup({ complaintKey: KEY })
      const result = await runRefresh(baseRefresh(root, {
        lookupEvidence: lookupsFor({ [KEY]: lookup }),
        assessRecords: (args) => assessAll({
          ...args,
          classified: { [KEY]: { proposal: classifiedProposal(lookup, 'missed-test', 'Adjacent export coverage omitted the filter permutation.') } },
        }),
      }))
      const record = await readRecord(snapshotDir(root, result.snapshotId), KEY)
      expect(record.overlay).toEqual(emptyOverlay())
      expect(record.rcaClass).toBeNull()
      expect(result.decisions[KEY].rca.state).not.toBe('auto_accepted')
    })
  })

  it('haltForAssessment writes evidence and does not replace CURRENT', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const halted = await runRefresh(baseRefresh(root, { haltForAssessment: true }))
      expect(halted.fullRefreshComplete).toBe(false)
      expect(halted.assessmentIntegrated).toBe(false)
      expect(existsSync(join(root, 'CURRENT.json'))).toBe(false)
      const staging = snapshotDir(root, halted.snapshotId)
      expect(sidecarKeys(join(staging, 'evidence'))).toEqual([...fixtureIssueKeys()].sort())
      expect(existsSync(join(staging, 'assessments'))).toBe(false)
    })
  })

  it('writes an assessment spawn manifest without overlay draft schema when requested', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      await runRefresh(baseRefresh(root, { dispatchAssessment: true }))
      const manifestPath = join(root, 'spawn', 'assessment-drafter.json')
      expect(existsSync(manifestPath)).toBe(true)
      const text = readFileSync(manifestPath, 'utf8')
      expect(text).toContain(ASSESSMENT_SCHEMA_VERSION)
      expect(text).not.toContain(DRAFT_SCHEMA_VERSION)
      expect(JSON.parse(text).source_kind).toBe('customer-defect-trends-assessment')
    })
  })
})
