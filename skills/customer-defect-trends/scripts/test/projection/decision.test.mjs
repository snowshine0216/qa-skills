import { describe, expect, it } from 'vitest'
import { decorateRecord } from '../../lib/classification/readerState.mjs'
import { projectRanking } from '../../lib/projection/rank.mjs'
import { projectRca } from '../../lib/projection/rca.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { projectStrip } from '../../lib/projection/strip.mjs'
import { applyDrafts } from '../../lib/projection/withDrafts.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const ACCEPTED_AT = '2026-08-01T00:00:00.000Z'

const fieldDecision = (overrides = {}) => ({
  state: 'proposed',
  effectiveValue: null,
  currentlyVerified: false,
  ...overrides,
})

const decisionFor = (overrides = {}) => ({
  deliverySurface: fieldDecision({ effectiveValue: [] }),
  capability: fieldDecision({ effectiveValue: [] }),
  rca: fieldDecision({ effectiveValue: null }),
  ...overrides,
})

const conflictedRecord = () => decorateRecord({
  record: trendsRecord({
    key: 'BCFR-T001',
    rcaClass: 'spec-gap',
    rcaGist: 'Prompt locale decimal behavior is unspecified.',
    overlay: { rcaAcceptedAt: ACCEPTED_AT },
  }),
  decision: decisionFor({
    rca: fieldDecision({
      state: 'conflicted',
      effectiveValue: 'spec-gap',
      currentlyVerified: false,
      conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
    }),
  }),
  draft: {
    schemaVersion: 'customer-defect-trends-draft/v1',
    key: 'BCFR-T001',
    deliverySurface: [],
    capability: [],
    rcaClass: 'missed-test',
    rcaGist: 'Coverage missed the export filter.',
  },
})

describe('projection decisions', () => {
  it('excludes conflicted RCA from verified rca row count and keeps the human value', () => {
    const record = conflictedRecord()
    expect(record.rcaClass).toBe('spec-gap')
    expect(record.decision.rca.conflict.candidate).toBe('missed-test')
    const rca = projectRca([record])
    expect(rca.labeled).toBe(1)
    expect(rca.unlabeled).toBe(0)
    expect(rca.rows.find((row) => row.rcaClass === 'spec-gap').count).toBe(0)
    expect(rca.rows.find((row) => row.rcaClass === 'missed-test').count).toBe(0)
  })

  it('excludes conflicted tokens from verified ranking bars while strip stays labeled', () => {
    const record = decorateRecord({
      record: trendsRecord({
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report'],
        overlay: { deliverySurfaceAcceptedAt: ACCEPTED_AT },
      }),
      decision: decisionFor({
        deliverySurface: fieldDecision({
          state: 'conflicted',
          effectiveValue: ['Library-Report'],
          currentlyVerified: false,
          conflict: {
            prior: ['Library-Report'],
            candidate: ['Library-Prompt'],
            evidenceChanged: true,
          },
        }),
      }),
    })
    const ranking = projectRanking([record], 'deliverySurface')
    expect(ranking.labeled).toBe(1)
    expect(ranking.bars).toEqual([])
    expect(projectStrip([record]).unlabeled.deliverySurface).toEqual({
      labeled: 1,
      unlabeled: 0,
      unlabeledRate: 0,
    })
  })

  it('lets proposed draft tokens fill ranking bars and excludes a conflicted sibling', () => {
    const proposed = decorateRecord({
      record: trendsRecord({ key: 'BCFR-T001' }),
      decision: decisionFor({
        deliverySurface: fieldDecision({
          state: 'proposed',
          effectiveValue: ['Library-Report'],
          currentlyVerified: false,
        }),
      }),
      draft: {
        schemaVersion: 'customer-defect-trends-draft/v1',
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report'],
        capability: [],
        rcaClass: null,
        rcaGist: null,
      },
    })
    const conflicted = decorateRecord({
      record: trendsRecord({
        key: 'BCFR-T002',
        deliverySurface: ['Library-Dashboard'],
        overlay: { deliverySurfaceAcceptedAt: ACCEPTED_AT },
      }),
      decision: decisionFor({
        deliverySurface: fieldDecision({
          state: 'conflicted',
          effectiveValue: ['Library-Dashboard'],
          currentlyVerified: false,
          conflict: {
            prior: ['Library-Dashboard'],
            candidate: ['Library-Prompt'],
            evidenceChanged: true,
          },
        }),
      }),
    })
    expect(proposed.deliverySurface).toEqual(['Library-Report'])
    expect(proposed.decision.deliverySurface.state).toBe('proposed')
    const ranking = projectRanking([proposed, conflicted], 'deliverySurface')
    expect(ranking.bars.map((bar) => bar.slug)).toEqual(['Library-Report'])
    expect(ranking.bars).toHaveLength(1)
  })

  it('lets proposed drafts fill manager charts via applyDrafts as today', () => {
    const records = [trendsRecord({ key: 'BCFR-T001' })]
    const drafts = [{
      schemaVersion: 'customer-defect-trends-draft/v1',
      key: 'BCFR-T001',
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    }]
    const result = projectRecords(applyDrafts(records, drafts))
    expect(result.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Prompt'])
    expect(result.strip.unlabeled.rcaClass.unlabeledRate).toBe(0)
    expect(result.rca.rows.find((row) => row.rcaClass === 'missed-test').count).toBe(1)
    expect(result.rca.rows.find((row) => row.rcaClass === 'missed-test').count).toBe(1)
  })

  it('pins snapshotId and reviewRevision and summarizes decision states', () => {
    const record = conflictedRecord()
    const result = projectRecords(
      [record, trendsRecord({ key: 'BCFR-T002' })],
      undefined,
      null,
      { snapshotId: 'snap-1', reviewRevision: 4 },
    )
    expect(result.snapshotId).toBe('snap-1')
    expect(result.reviewRevision).toBe(4)
    expect(result.decisions.population).toBe(2)
    expect(result.decisions.rca.conflicted).toEqual({ count: 1, denominator: 2 })
    expect(result.decisions.rca.currentlyVerified).toEqual({ count: 0, denominator: 2 })
  })

  it('keeps unlabeled strip semantics for empty overlays', () => {
    const result = projectStrip([trendsRecord({ key: 'BCFR-T001' })])
    expect(result.unlabeled.deliverySurface.unlabeled).toBe(1)
    expect(result.unlabeled.rcaClass.unlabeled).toBe(1)
  })
})
