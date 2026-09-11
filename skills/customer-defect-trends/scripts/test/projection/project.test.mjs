import { describe, expect, it } from 'vitest'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { summarizeMetrics } from '../../lib/analytics/summarize.mjs'
import { CALENDAR_POLICY_CAPTION } from '../../lib/projection/health.mjs'
import { LEAD_TIME_CAPTION } from '../../lib/projection/release.mjs'
import { MANAGER_SCHEMA_VERSION, projectRecords } from '../../lib/projection/project.mjs'
import { CURRENT_CALENDAR_POLICY } from '../../lib/series/calendarPolicy.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { censusRecords } from './fixtures/census.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/

describe('projectRecords', () => {
  it('projects overlay-empty records with schema, strip, empty rankings, and seven RCA rows', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    const result = projectRecords(records)
    expect(result.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    expect(result.calendarPolicyVersion).toBe(CURRENT_CALENDAR_POLICY)
    expect(result.calendarPolicyVersion).toBe('customer-defect-trends-calendar/same-month-v1')
    expect(result.strip.population).toBe(2)
    expect(result.rankings.deliverySurface.bars).toEqual([])
    expect(result.rankings.capability.bars).toEqual([])
    expect(result.rankings.customer.bars).toEqual([])
    expect(result.rankings.customer.reason).toBe('index-missing')
    expect(result.rankings.deliverySurface.caption).toBe('0 labeled; unlabeled 100%')
    expect(result.rankings.capability.caption).toBe('0 labeled; unlabeled 100%')
    expect(result.rankings.customer.caption).toBe('0 labeled; unlabeled 100%')
    expect(result.rca.rows).toHaveLength(7)
    expect(result.rca.rows.every((row) => row.rcaClass !== 'Unknown')).toBe(true)
  })

  it('lets multi-label ranking bar totals exceed labeled', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report', 'Library-Dashboard'],
      }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    const ranking = projectRecords(records).rankings.deliverySurface
    const barSum = ranking.bars.reduce((sum, bar) => sum + bar.count, 0)
    expect(ranking.labeled).toBe(1)
    expect(barSum).toBeGreaterThan(ranking.labeled)
  })

  it('does not create ranking bars for starter tokens that never appear', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', deliverySurface: ['Library-Prompt'] }),
    ]
    const result = projectRecords(records, {
      deliverySurface: ['Library-Report', 'Library-Dashboard', 'Library-Prompt'],
      capability: ['Starter-Cap'],
    })
    expect(result.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Prompt'])
    expect(result.rankings.capability.bars).toEqual([])
  })

  it('includes the lead-time caption on the page and the release series', () => {
    const result = projectRecords([trendsRecord({ key: 'BCFR-T001' })])
    expect(result.captions.leadTime).toBe(LEAD_TIME_CAPTION)
    expect(result.captions.leadTime).toBe('Done only; every resolution; waiting not subtracted')
    expect(result.releases.caption).toBe(LEAD_TIME_CAPTION)
    expect(result.captions.ranking).toBe('bar totals may exceed ticket count')
    expect(result.rankings.deliverySurface.caption).toBe('0 labeled; unlabeled 100%')
  })

  it('keeps census standing names Never-first and empty-last', () => {
    const result = projectRecords(censusRecords())
    expect(result.strip.population).toBe(936)
    expect(result.releases.standing.names[0]).toBe('Never')
    expect(result.releases.standing.names.at(-1)).toBe('')
  })

  it('copies an optional snapshot pointer onto the manager payload', () => {
    const result = projectRecords(
      [trendsRecord({ key: 'BCFR-T001' })],
      undefined,
      null,
      { snapshotId: 'snap-1', reviewRevision: 4 },
    )
    expect(result).toMatchObject({ snapshotId: 'snap-1', reviewRevision: 4 })
  })

  it('defaults the snapshot pointer when it is omitted', () => {
    expect(projectRecords([trendsRecord({ key: 'BCFR-T001' })])).toMatchObject({
      snapshotId: null,
      reviewRevision: 0,
      analytics: { snapshotId: null, metrics: [] },
    })
  })

  it('pins analytics summaries to the same snapshotId with no customer names or membership PII', () => {
    const snapshotId = 'snap-1'
    const analytics = computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    })
    const result = projectRecords(
      [trendsRecord({ key: 'BCFR-T001' })],
      undefined,
      { entries: [{ key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true }] },
      { snapshotId, reviewRevision: 1 },
      analytics,
    )
    expect(result.analytics.snapshotId).toBe(snapshotId)
    expect(result.analytics.metrics).toEqual(summarizeMetrics(analytics.metrics))
    expect(result.analytics.metrics.some((row) => row.metricId === 'test-customer-defect-ratio')).toBe(true)
    expect(result.analytics.metrics.every((row) => row.snapshotId == null)).toBe(true)
    expect(JSON.stringify(result.analytics)).not.toMatch(LEAKAGE)
    expect(JSON.stringify(result.analytics)).not.toMatch(/FAM-|T-0|C-0|OT-/)
    expect(result.health.calendarPolicyCaption).toBe(CALENDAR_POLICY_CAPTION)
    expect(result.health.calendarPolicyVersion).toBe(CURRENT_CALENDAR_POLICY)
    expect(result.analytics.metrics).toEqual(summarizeMetrics(analytics.metrics))
  })

  it('keeps calendar featuresReleased at 0 when delivery is omitted', () => {
    const result = projectRecords([
      trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' }),
    ])
    expect(result.releases.calendar.buckets[0]).toMatchObject({
      name: '25.12',
      featuresReleased: 0,
      churnLoc: null,
    })
  })

  it('attaches CQT feature counts from an optional delivery overlay', () => {
    const result = projectRecords(
      [trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' })],
      { deliverySurface: [], capability: [] },
      null,
      {},
      undefined,
      { featuresByCalendar: { '25.12': 18 } },
    )
    expect(result.releases.calendar.buckets[0]).toMatchObject({
      name: '25.12',
      featuresReleased: 18,
      churnLoc: null,
    })
  })

  it('lets a 31-row Feature sidecar win over CQT 18', () => {
    const sidecar = {
      release: '25.12',
      cohortId: 'jira-release-25.12',
      features: Array.from({ length: 31 }, (_, i) => ({
        key: `FEAT-${i + 1}`,
        summary: `Feature ${i + 1}`,
        release: '25.12',
        defectKeys: [],
        outcome: 'unresolved',
        prs: [],
      })),
    }
    const result = projectRecords(
      [trendsRecord({ key: 'BCFR-T001', defectRelease: '25.12' })],
      { deliverySurface: [], capability: [] },
      null,
      {},
      undefined,
      { featuresByCalendar: { '25.12': 18 } },
      [sidecar],
    )
    expect(result.releases.calendar.buckets[0]).toMatchObject({
      name: '25.12',
      featuresReleased: 31,
      churnLoc: null,
    })
    expect(result.features.rows).toHaveLength(31)
  })

  it('attaches health and quantitative findings without upgrading association to causal wording', () => {
    const result = projectRecords(
      [trendsRecord({ key: 'BCFR-T001' })],
      undefined,
      null,
      { snapshotId: 'snap-health', reviewRevision: 2 },
      {
        findings: {
          twoByTwo: {
            familyId: 'fam-width',
            claimKind: 'association',
            proofStatus: 'absent',
            nEligible: 100,
            table: { riskDifference: 25, riskRatio: 6 },
          },
        },
      },
    )
    expect(result.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    expect(result.health.calendarPolicyCaption).toBe(CALENDAR_POLICY_CAPTION)
    expect(result.health.calendarPolicyVersion).toBe(CURRENT_CALENDAR_POLICY)
    expect(result.health.snapshotId).toBe('snap-health')
    expect(result.analytics.findings[0].claimKind).toBe('association')
    expect(JSON.stringify(result.analytics.findings)).not.toMatch(/caused|causal/i)
  })

  it('omits Feature details when no cohort sidecar is passed', () => {
    const result = projectRecords([trendsRecord({ key: 'BCFR-T001' })])
    expect(result.features).toBeNull()
  })

  it('attaches Feature details from a 25.12 sidecar of two rows', () => {
    const sidecar = {
      release: '25.12',
      cohortId: 'jira-release-25.12',
      features: [
        {
          key: 'FEAT-1',
          summary: 'One',
          release: '25.12',
          defectKeys: ['T-1', 'T-2'],
          outcome: 'unresolved',
        },
        {
          key: 'FEAT-2',
          summary: 'Two',
          release: '25.12',
          defectKeys: ['T-3'],
          outcome: 'unresolved',
        },
      ],
    }
    const result = projectRecords(
      [trendsRecord({ key: 'BCFR-T001' })],
      undefined,
      null,
      {},
      undefined,
      undefined,
      [sidecar],
    )
    expect(result.features.release).toBe('25.12')
    expect(result.features.cohortId).toBe('jira-release-25.12')
    expect(result.features.rows).toHaveLength(2)
    expect(result.features.rows.map((row) => row.key)).toEqual(['FEAT-1', 'FEAT-2'])
    expect(result.features.releases).toEqual(['25.12'])
    expect(result.features.caption).toMatch(/Jira Release 25\.12/)
    expect(result.features.caption).toMatch(/2\/2 features/)
    expect(result.features.caption).toMatch(/churn from 0\/2 with diffs \(majority no\)/)
    expect(result.features.caption).toMatch(/unresolved means no Feature↔customer link yet/)
    expect(result.features.caption).toMatch(/not no-known-escape/)
    expect(result.features.capturedDiffs).toBe(0)
    expect(result.features.majority).toBe(false)
    expect(result.features.rows.every((row) => row.churnLoc === null)).toBe(true)
  })

  it('derives churnLoc from captured PR diffs and majority from shown rows', () => {
    const sidecar = {
      release: '25.12',
      cohortId: 'jira-release-25.12',
      features: [
        {
          key: 'FEAT-1',
          summary: 'One',
          release: '25.12',
          defectKeys: [],
          outcome: 'unresolved',
          prs: [{ owner: 'mstr-kiai', repo: 'web-dossier', number: 1, loc: 1000 }, { number: 2, loc: 234 }],
        },
        {
          key: 'FEAT-2',
          summary: 'Two',
          release: '25.12',
          defectKeys: [],
          outcome: 'unresolved',
          prs: [],
        },
      ],
    }
    const result = projectRecords(
      [trendsRecord({ key: 'BCFR-T001' })],
      undefined,
      null,
      {},
      undefined,
      undefined,
      [sidecar],
    )
    expect(result.features.rows.find((row) => row.key === 'FEAT-1').churnLoc).toBe(1234)
    expect(result.features.rows.find((row) => row.key === 'FEAT-2').churnLoc).toBeNull()
    expect(result.features.capturedDiffs).toBe(1)
    expect(result.features.majority).toBe(false)
    expect(result.features.caption).toMatch(/churn from 1\/2 with diffs \(majority no\)/)
  })
})
