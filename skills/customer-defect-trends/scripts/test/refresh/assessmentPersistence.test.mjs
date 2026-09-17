import { describe, expect, it } from 'vitest'
import { readJson } from '../../../../../lib/json-io.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { assessmentPath, historyRoot, snapshotDir } from '../../lib/refresh/store.mjs'
import { loadFixtureAdapter } from '../../lib/source/fixture.mjs'
import { managerProjectionPath } from '../../lib/projection/write.mjs'
import { testPlanningPath } from '../../lib/export/testPlanning.mjs'
import { lookupFixture, sourceIdentity } from '../classification/fixtures/lookup.mjs'
import { baseRefresh, FIXTURE_PATH, incrementingNow, withoutKey } from './harness.mjs'
import {
  KEY, finalizeChangedRcaEvidence, runClassConflictRefresh, withAssessmentHarness,
} from './fixtures/assessment.mjs'

describe('runRefresh assessment integration', () => {
  it('changed evidence with an unchanged accepted class stays conflicted after persisted reload', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const now = incrementingNow()
      const firstLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'a'.repeat(64) }) })
      const secondLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'b'.repeat(64) }) })
      const final = await finalizeChangedRcaEvidence(root, now, firstLookup, secondLookup, 'missed-test')
      const published = snapshotDir(root, final.snapshotId)
      const projection = await readJson(managerProjectionPath(published))
      const exported = await readJson(testPlanningPath(published))
      const exportRecord = exported.records.find((record) => record.key === KEY)
      expect(final.decisions[KEY].rca.state).toBe('conflicted')
      expect(projection.decisions.rca.conflicted).toEqual({ count: 1, denominator: 8 })
      expect(projection.decisions.rca.currentlyVerified).toEqual({ count: 0, denominator: 8 })
      expect(exportRecord.decision.rca.state).toBe('conflicted')
    })
  })

  it('carries an unresolved assessment conflict through unchanged refresh and re-entry', async () => {
    await withAssessmentHarness(async ({ outputRoot }) => {
      const root = outputRoot()
      const now = incrementingNow()
      const adapter = loadFixtureAdapter(FIXTURE_PATH)
      const firstLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'a'.repeat(64) }) })
      const secondLookup = lookupFixture({ complaintKey: KEY, identity: sourceIdentity({ digest: 'b'.repeat(64) }) })
      await finalizeChangedRcaEvidence(root, now, firstLookup, secondLookup, 'missed-test')
      const repeated = await runClassConflictRefresh(
        root, now, secondLookup, 'missed-test', 'The same evidence remains current.',
      )
      expect(repeated.decisions[KEY].rca.state).toBe('conflicted')
      const inactive = await runRefresh(baseRefresh(root, { adapter: withoutKey(adapter, KEY), now }))
      const retained = await readJson(assessmentPath(historyRoot(snapshotDir(root, inactive.snapshotId)), KEY))
      expect(retained.decisionContext.fields.rca.requiresReview).toBe(true)
      const reentered = await runClassConflictRefresh(
        root, now, secondLookup, 'missed-test', 'The same evidence remains current.', { adapter },
      )
      expect(reentered.decisions[KEY].rca.state).toBe('conflicted')
    })
  })
})
