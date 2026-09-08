import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../../lib/analytics/summarize.mjs'
import { writeAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { summarizeLeadTimes } from '../../lib/clock/leadTime.mjs'
import { writeCustomerIndex } from '../../lib/customer/index.mjs'
import {
  assertExportClean,
  exportTestPlanning,
  writeTestPlanningExport,
} from '../../lib/export/testPlanning.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { freezeEvaluation } from '../../lib/prevention/evaluate.mjs'
import { verifyDetection } from '../../lib/prevention/verify.mjs'
import { evaluationSpec, freeze, occurrence } from '../prevention/fixtures/evaluation.mjs'
import { approvalInput, trendsProposal } from '../prevention/fixtures/proposal.mjs'
import { detectionReplay } from '../prevention/fixtures/replay.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { listRecords, writeRecord } from '../../lib/record/persist.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-export-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('exportTestPlanning', () => {
  it('projects records without names, INC, customfield_10355, or hasServiceNowCase', async () => {
    const outputRoot = tempRoot()
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report'],
        rcaClass: 'missed-test',
        rcaGist: 'coverage note',
      }),
    ]
    await writeRecord(outputRoot, records[0])
    await writeCustomerIndex(outputRoot, [
      { key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true },
    ])
    const payload = exportTestPlanning(await listRecords(outputRoot))
    expect(payload.records.map((row) => row.key)).toEqual(['BCFR-T001'])
    expect(payload.records[0]).toMatchObject({
      key: 'BCFR-T001',
      project: 'BCFR',
      defectRelease: 'Never',
      deliverySurface: ['Library-Report'],
      rcaClass: 'missed-test',
      rcaGist: 'coverage note',
      statusCategory: 'done',
    })
    expect(payload.records[0]).not.toHaveProperty('customers')
    expect(payload.records[0]).not.toHaveProperty('hasServiceNowCase')
    expect(payload.records[0]).not.toHaveProperty('affectedCustomersText')
    expect(payload.records[0]).not.toHaveProperty('summary')
    expect(() => assertExportClean(payload)).not.toThrow()
    expect(payload).not.toHaveProperty('prevention')
    expect(payload).not.toHaveProperty('investigation')
    expect(JSON.stringify(payload)).not.toMatch(
      /Acme Fixture Co|INC\d+|customfield_10355|hasServiceNowCase/,
    )
  })

  it('pins snapshotId, reviewRevision, and leadTimeSummary without customer names or INC', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        statusCategory: 'done',
        created: '2026-01-01T00:00:00.000Z',
        firstToDoneAt: '2026-01-11T00:00:00.000Z',
      }),
      trendsRecord({
        key: 'BCFR-T002',
        statusCategory: 'done',
        firstToDoneAt: null,
      }),
      trendsRecord({
        key: 'BCFR-T003',
        statusCategory: 'new',
        firstToDoneAt: null,
      }),
    ]
    const payload = exportTestPlanning(records, { snapshotId: 'snap-a', reviewRevision: 2 })
    expect(payload.snapshotId).toBe('snap-a')
    expect(payload.reviewRevision).toBe(2)
    expect(payload.leadTimeSummary).toEqual(summarizeLeadTimes(records))
    expect(payload.leadTimeSummary).toEqual({
      nDone: 2,
      nLeadTimeMeasured: 1,
      nMissingDuration: 1,
      nInvalidDuration: 0,
      medianDays: 10,
      p75Days: 10,
    })
    expect(payload.records.map((row) => row.key)).toEqual(['BCFR-T001', 'BCFR-T002', 'BCFR-T003'])
    expect(JSON.stringify(payload)).not.toMatch(/Acme|INC/)
    expect(payload).not.toHaveProperty('prevention')
    expect(payload).not.toHaveProperty('investigation')
    expect(() => assertExportClean(payload)).not.toThrow()
  })

  it('includes same-snapshot analytics summaries and overlap counts with no customer names', () => {
    const analytics = computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId: 'snap-a',
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    })
    const payload = exportTestPlanning(
      [trendsRecord({ key: 'BCFR-T001' })],
      { snapshotId: 'snap-a', reviewRevision: 2 },
      {
        metrics: summarizeMetrics(analytics.metrics),
        overlap: analytics.overlap,
      },
    )
    expect(payload.snapshotId).toBe('snap-a')
    expect(payload.analytics.metrics.some((row) => row.metricId === 'test-customer-defect-ratio')).toBe(true)
    expect(payload.analytics.overlap).toEqual(summarizeOverlapForExport(analytics.overlap))
    expect(payload.analytics.overlap).toEqual({ tCount: 20, cCount: 5, oCount: 2, unionCount: 23 })
    expect(payload).not.toHaveProperty('prevention')
    expect(payload).not.toHaveProperty('investigation')
    expect(JSON.stringify(payload)).not.toMatch(
      /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/,
    )
    expect(() => assertExportClean(payload)).not.toThrow()
  })

  it('includes per-record decision states and effective class tokens without customer secrets', () => {
    const records = [
      {
        ...trendsRecord({
          key: 'BCFR-T001',
          rcaClass: 'spec-gap',
          rcaGist: 'coverage note',
        }),
        decision: {
          deliverySurface: { state: 'proposed', effectiveValue: ['Library-Report'] },
          capability: { state: 'human_accepted', effectiveValue: ['export'] },
          rca: { state: 'conflicted', effectiveValue: 'spec-gap' },
        },
        assessment: {
          proposed: { rca: { gist: 'Acme Fixture Co INC0012345' } },
        },
      },
    ]
    const payload = exportTestPlanning(records, { snapshotId: 'snap-a', reviewRevision: 1 })
    expect(payload.records[0].decision).toEqual({
      deliverySurface: { state: 'proposed', effectiveValue: ['Library-Report'] },
      capability: { state: 'human_accepted', effectiveValue: ['export'] },
      rca: { state: 'conflicted', effectiveValue: 'spec-gap' },
    })
    expect(payload.records[0]).not.toHaveProperty('assessment')
    expect(payload.records[0]).not.toHaveProperty('customers')
    expect(JSON.stringify(payload)).not.toMatch(
      /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/,
    )
    expect(() => assertExportClean(payload)).not.toThrow()
  })

  it('QNT-16 adds an optional prevention key only when a prevention payload exists', () => {
    const proposal = trendsProposal()
    const action = approveAction({
      proposal,
      approval: approvalInput(proposal),
    }).action
    const prevention = {
      actions: [{
        ...action,
        verification: { status: 'verified', kind: 'detection-replay' },
        effectiveness: { label: 'inconclusive' },
      }],
      trials: { active: null, backlog: [action] },
      metrics: [{
        metricId: 'control-adoption',
        status: 'computed',
        value: 0.4,
        reason: null,
        numerator: { count: 2 },
        denominator: { count: 5, ids: ['a1', 'a2', 'a3', 'a4', 'a5'] },
      }],
    }
    const payload = exportTestPlanning(
      [trendsRecord({ key: 'BCFR-T001' })],
      { snapshotId: 'snap-a', reviewRevision: 1 },
      { metrics: [], prevention },
    )
    expect(payload.prevention.actions[0]).toMatchObject({
      actionId: action.actionId,
      actionType: 'detection',
      state: 'approved',
      verificationStatus: 'verified',
      effectiveness: 'inconclusive',
    })
    expect(payload.prevention.trial).toEqual({
      activeId: null,
      backlogIds: [action.actionId],
    })
    expect(payload.prevention.metrics[0]).toMatchObject({
      metricId: 'control-adoption',
      value: 0.4,
      denominatorCount: 5,
    })
    expect(payload.prevention).not.toHaveProperty('causalSavings')
    expect(payload).not.toHaveProperty('investigation')
    expect(() => assertExportClean(payload)).not.toThrow()
  })

  it('adds an optional investigation key only when an investigation payload exists', () => {
    const payload = exportTestPlanning(
      [trendsRecord({ key: 'BCFR-T001' })],
      { snapshotId: 'snap-a', reviewRevision: 1 },
      {
        metrics: [],
        investigation: {
          batch: {
            selected: [{ familyId: 'fam-width' }],
            cases: [
              { familyId: 'fam-width', status: 'proven' },
              { familyId: 'fam-other', status: 'inconclusive' },
            ],
          },
          findings: [{
            familyId: 'fam-width',
            claimKind: 'association',
            proofStatus: 'absent',
          }],
        },
      },
    )
    expect(payload.investigation.batch).toEqual({
      selected: 1,
      completed: 2,
      proven: 1,
      contradicted: 0,
      inconclusive: 1,
      blocked: 0,
    })
    expect(payload.investigation.findings).toEqual([
      { familyId: 'fam-width', claimKind: 'association', proofStatus: 'absent' },
    ])
    expect(payload.investigation).not.toHaveProperty('causalSavings')
    expect(payload).not.toHaveProperty('prevention')
    expect(() => assertExportClean(payload)).not.toThrow()
  })

  it('assertExportClean throws on leftover ids, field names, and fixture customer text', () => {
    expect(() => assertExportClean({ note: 'INC999' })).toThrow(/INC/)
    expect(() => assertExportClean({ note: 'SN8888888' })).toThrow(/SN/)
    expect(() => assertExportClean({ customfield_10355: 'x' })).toThrow(/customfield_10355/)
    expect(() => assertExportClean({ hasServiceNowCase: true })).toThrow(/hasServiceNowCase/)
    expect(() => assertExportClean({ name: 'Acme Fixture Co' })).toThrow(/Acme Fixture Co/)
  })
})

describe('writeTestPlanningExport', () => {
  it('writes under the published snapshot when CURRENT exists', async () => {
    const outputRoot = tempRoot()
    const snapshotId = '2026-09-07T12-00-00-000Z'
    const publishedRoot = snapshotDir(outputRoot, snapshotId)
    const record = trendsRecord({ key: 'BCFR-T001' })
    await writeRecord(publishedRoot, record)
    await writeCurrent(outputRoot, { snapshotId, reviewRevision: 2 })
    const path = await writeTestPlanningExport(outputRoot)
    expect(path).toBe(join(publishedRoot, 'exports', 'test-planning.json'))
    expect(existsSync(join(outputRoot, 'exports', 'test-planning.json'))).toBe(false)
    const payload = JSON.parse(readFileSync(path, 'utf8'))
    expect(payload.snapshotId).toBe(snapshotId)
    expect(payload.reviewRevision).toBe(2)
    expect(payload.leadTimeSummary).toEqual(summarizeLeadTimes([record]))
    expect(payload.records.map((row) => row.key)).toEqual(['BCFR-T001'])
    expect(payload).not.toHaveProperty('prevention')
    expect(JSON.stringify(payload)).not.toMatch(/Acme Fixture Co|INC\d+/)
  })

  it('writes into a staging dir that has records/ and no CURRENT', async () => {
    const staging = tempRoot()
    await writeRecord(staging, trendsRecord({ key: 'BCFR-T001' }))
    const path = await writeTestPlanningExport(staging)
    expect(path).toBe(join(staging, 'exports', 'test-planning.json'))
    const payload = JSON.parse(readFileSync(path, 'utf8'))
    expect(payload.snapshotId).toBeNull()
    expect(payload.reviewRevision).toBe(0)
    expect(payload.records.map((row) => row.key)).toEqual(['BCFR-T001'])
    expect(payload).not.toHaveProperty('prevention')
  })

  it('reads analytics from the published snapshot and stays export-clean with family ids only', async () => {
    const outputRoot = tempRoot()
    const snapshotId = '2026-09-07T12-00-00-000Z'
    const publishedRoot = snapshotDir(outputRoot, snapshotId)
    await writeRecord(publishedRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeCurrent(outputRoot, { snapshotId, reviewRevision: 2 })
    await writeAnalyticsSnapshot(publishedRoot, computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    }))
    const path = await writeTestPlanningExport(outputRoot)
    const payload = JSON.parse(readFileSync(path, 'utf8'))
    expect(payload.snapshotId).toBe(snapshotId)
    expect(payload.analytics.overlap).toEqual({ tCount: 20, cCount: 5, oCount: 2, unionCount: 23 })
    expect(payload.analytics.metrics.some((row) => row.metricId === 'FAM-1')).toBe(false)
    expect(payload.analytics.metrics.some((row) => row.metricId === 'test-customer-defect-ratio')).toBe(true)
    expect(payload).not.toHaveProperty('prevention')
    expect(JSON.stringify(payload)).not.toMatch(
      /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/,
    )
    expect(() => assertExportClean(payload)).not.toThrow()
  })

  it('QNT-16 export JSON includes prevention without a causal savings value and stays assertExportClean', async () => {
    const outputRoot = tempRoot()
    const snapshotId = '2026-09-07T12-00-00-000Z'
    const publishedRoot = snapshotDir(outputRoot, snapshotId)
    await writeRecord(publishedRoot, trendsRecord({ key: 'BCFR-T001' }))
    await writeCurrent(outputRoot, { snapshotId, reviewRevision: 2 })
    const proposal = trendsProposal()
    const action = approveAction({
      proposal,
      approval: approvalInput(proposal),
    }).action
    const verification = verifyDetection({ action, replay: detectionReplay() })
    const rows = goldenTwoByTwoRows()
    const frozen = freezeEvaluation(evaluationSpec())
    const prevention = freeze({
      actions: [{ ...action, verification }],
      asOf: '2026-04-01T00:00:00.000Z',
      names: ['Acme Fixture Co'],
      eligibleSubsequent: [
        { artifactId: 'a1' },
        { artifactId: 'a2' },
        { artifactId: 'a3' },
        { artifactId: 'a4' },
        { artifactId: 'a5' },
      ],
      applied: [{ artifactId: 'a1' }, { artifactId: 'a2' }],
      unknownIds: ['a5'],
      evaluation: frozen.evaluation,
      occurrences: [occurrence()],
      exposure: { quantity: 20, unit: 'change' },
      adoptedRows: rows.filter((row) => row.factor === true),
      comparisonRows: rows.filter((row) => row.factor === false),
    })
    await writeAnalyticsSnapshot(publishedRoot, computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
      prevention,
    }))
    const path = await writeTestPlanningExport(outputRoot)
    const payload = JSON.parse(readFileSync(path, 'utf8'))
    expect(payload.prevention).toMatchObject({
      trial: {
        activeId: null,
        backlogIds: [action.actionId],
      },
    })
    expect(payload.prevention.actions).toEqual([
      expect.objectContaining({
        actionId: action.actionId,
        actionType: 'detection',
        state: 'approved',
        verificationStatus: 'verified',
      }),
    ])
    expect(payload.prevention.metrics.some((row) => row.metricId === 'control-adoption')).toBe(true)
    expect(payload.prevention.metrics.some((row) => row.metricId === 'observed-outcome-comparison')).toBe(true)
    expect(JSON.stringify(payload.prevention)).not.toMatch(/causal-savings":\s*[0-9]/)
    expect(payload.prevention).not.toHaveProperty('causalSavings')
    expect(JSON.stringify(payload)).not.toMatch(
      /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/,
    )
    expect(() => assertExportClean(payload)).not.toThrow()
  })
})
