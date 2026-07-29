// Batch-8: focused coverage for workflowState/requestFulfillmentTracking.mjs
// (extracted from runPhase.mjs) — none of these had a direct unit test
// before this extraction; they were only exercised indirectly through
// runPhase0/runPhase7/postValidatePhase1/postValidatePhase3 integration tests.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  renderRequestFulfillmentMarkdown,
  loadRequestFulfillment,
  collectUnsatisfiedBlockingRequirements,
  updateRequestFulfillmentForPhase,
  mergeExecutionLog,
  mergeRequestFulfillment,
  assertRequestFulfillmentReady,
  isResolvedRequestStatus,
  buildFinalizationLineage,
} from '../../lib/workflowState/requestFulfillmentTracking.mjs'

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-reqfulfill-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  return dir
}

describe('isResolvedRequestStatus', () => {
  it('treats satisfied / blocked_with_reason / explicitly_waived_by_user as resolved', () => {
    expect(isResolvedRequestStatus('satisfied')).toBe(true)
    expect(isResolvedRequestStatus('blocked_with_reason')).toBe(true)
    expect(isResolvedRequestStatus('explicitly_waived_by_user')).toBe(true)
    expect(isResolvedRequestStatus('SATISFIED')).toBe(true)
  })
  it('treats anything else (including missing) as unresolved', () => {
    expect(isResolvedRequestStatus('pending')).toBe(false)
    expect(isResolvedRequestStatus(undefined)).toBe(false)
  })
})

describe('collectUnsatisfiedBlockingRequirements', () => {
  it('returns ids of blocking requirements not yet resolved', () => {
    const doc = {
      requirements: [
        { requirement_id: 'R1', blocking_on_missing: true, status: 'pending' },
        { requirement_id: 'R2', blocking_on_missing: true, status: 'satisfied' },
        { requirement_id: 'R3', blocking_on_missing: false, status: 'pending' },
      ],
    }
    expect(collectUnsatisfiedBlockingRequirements(doc)).toEqual(['R1'])
  })
  it('degrades to [] for a null/malformed document', () => {
    expect(collectUnsatisfiedBlockingRequirements(null)).toEqual([])
    expect(collectUnsatisfiedBlockingRequirements({})).toEqual([])
  })
})

describe('mergeExecutionLog', () => {
  it('appends new entries and dedupes by exact JSON fingerprint', () => {
    const existing = [{ phase: 'phase1', tool: 'jira' }]
    const merged = mergeExecutionLog(existing, [{ phase: 'phase1', tool: 'jira' }, { phase: 'phase3', tool: 'tavily' }])
    expect(merged).toEqual([{ phase: 'phase1', tool: 'jira' }, { phase: 'phase3', tool: 'tavily' }])
  })
  it('treats a missing existing log as empty', () => {
    expect(mergeExecutionLog(undefined, [{ a: 1 }])).toEqual([{ a: 1 }])
  })
})

describe('mergeRequestFulfillment', () => {
  it('preserves prior status/evidence/waiver for matching requirement ids', () => {
    const next = { requirements: [{ requirement_id: 'R1', status: 'pending' }] }
    const existing = { requirements: [{ requirement_id: 'R1', status: 'satisfied', evidence_artifacts: ['a.md'], blocker_or_waiver_reason: 'waived' }] }
    const merged = mergeRequestFulfillment(next, existing)
    expect(merged.requirements[0]).toMatchObject({ status: 'satisfied', evidence_artifacts: ['a.md'], blocker_or_waiver_reason: 'waived' })
  })
  it('passes nextDocument through unchanged when there is no existing document', () => {
    const next = { requirements: [{ requirement_id: 'R1', status: 'pending' }] }
    expect(mergeRequestFulfillment(next, null)).toBe(next)
  })
})

describe('renderRequestFulfillmentMarkdown', () => {
  it('renders one table row per requirement', () => {
    const md = renderRequestFulfillmentMarkdown({
      feature_id: 'BCED-1',
      requirements: [{ requirement_id: 'R1', required_phase: 'phase1', status: 'pending', required_artifacts: ['a.md'], evidence_artifacts: [], blocker_or_waiver_reason: '' }],
    })
    expect(md).toContain('# Request Fulfillment — BCED-1')
    expect(md).toContain('| R1 | phase1 | pending | `a.md` | `` | — |')
  })
})

describe('loadRequestFulfillment / updateRequestFulfillmentForPhase', () => {
  it('loads null when the artifact is absent, and updates status once required artifacts exist', async () => {
    const runDir = makeRunDir()
    try {
      await expect(loadRequestFulfillment('BCED-1', runDir)).resolves.toBeNull()

      writeFileSync(join(runDir, 'context', 'evidence.md'), 'x')
      const jsonPath = join(runDir, 'context', 'request_fulfillment_BCED-1.json')
      writeFileSync(jsonPath, JSON.stringify({
        feature_id: 'BCED-1',
        requirements: [{ requirement_id: 'R1', required_phase: 'phase1', status: 'pending', required_artifacts: ['context/evidence.md'], blocking_on_missing: true }],
      }))
      const state = { taskPath: join(runDir, 'task.json'), task: { feature_id: 'BCED-1' }, run: {} }
      await updateRequestFulfillmentForPhase(state, 'phase1', [{ phase: 'phase1', tool: 'jira' }])

      const updated = await loadRequestFulfillment('BCED-1', runDir)
      expect(updated.requirements[0].status).toBe('satisfied')
      expect(state.run.request_execution_log).toEqual([{ phase: 'phase1', tool: 'jira' }])
      expect(state.run.unsatisfied_request_requirements).toEqual([])
      expect(existsSync(join(runDir, 'context', 'request_fulfillment_BCED-1.md'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('assertRequestFulfillmentReady', () => {
  it('throws when the artifact is missing', async () => {
    const runDir = makeRunDir()
    try {
      await expect(assertRequestFulfillmentReady('BCED-1', runDir, {})).rejects.toThrow('Missing request fulfillment artifact')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // The phase-7 resume's SECOND call, and the halt BCIN-8194's pilot died on:
  // `SyntaxError: Unexpected end of JSON input`, 23 ms after the stage
  // re-opened, naming no file. `fileExists` covers ABSENCE and says so; a
  // present-but-empty or present-but-truncated artifact fell through it into a
  // bare JSON.parse. Every other halt in that run named a path.
  for (const [label, body, expected] of [
    ['empty', '', /empty/i],
    ['truncated', '{"feature_id": "BCED-1", "requirements": [{"requirement_id"', /\d+ bytes/],
  ]) {
    it(`names the artifact and carries a code when it is ${label}`, async () => {
      const runDir = makeRunDir()
      const jsonPath = join(runDir, 'context', 'request_fulfillment_BCED-1.json')
      try {
        writeFileSync(jsonPath, body)
        const failure = await assertRequestFulfillmentReady('BCED-1', runDir, {}).catch((error) => error)

        expect(failure.code).toBe('JSON_PARSE_FAILED')
        expect(failure.message).toContain(jsonPath)
        expect(failure.message).toMatch(expected)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  }

  it('throws when a satisfied requirement lost its evidence artifact', async () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'context', 'request_fulfillment_BCED-1.json'), JSON.stringify({
        feature_id: 'BCED-1',
        requirements: [{ requirement_id: 'R1', status: 'satisfied', evidence_artifacts: ['context/gone.md'] }],
      }))
      await expect(assertRequestFulfillmentReady('BCED-1', runDir, {})).rejects.toThrow('Required artifact no longer exists')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('throws when a blocking requirement is still unsatisfied', async () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'context', 'request_fulfillment_BCED-1.json'), JSON.stringify({
        feature_id: 'BCED-1',
        requirements: [{ requirement_id: 'R1', status: 'pending', blocking_on_missing: true }],
      }))
      await expect(assertRequestFulfillmentReady('BCED-1', runDir, {})).rejects.toThrow('unsatisfied blocking request requirements')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('resolves when every requirement is satisfied with intact evidence', async () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'context', 'evidence.md'), 'x')
      writeFileSync(join(runDir, 'context', 'request_fulfillment_BCED-1.json'), JSON.stringify({
        feature_id: 'BCED-1',
        requirements: [{ requirement_id: 'R1', status: 'satisfied', evidence_artifacts: ['context/evidence.md'], blocking_on_missing: false }],
      }))
      await expect(assertRequestFulfillmentReady('BCED-1', runDir, {})).resolves.toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('buildFinalizationLineage', () => {
  it('reports which supporting/research artifacts exist', async () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'context', 'supporting_issue_summary_BCED-1.md'), 'x')
      const lineage = await buildFinalizationLineage('BCED-1', runDir)
      expect(lineage.supporting).toContain('supporting_issue_summary_BCED-1.md')
      expect(lineage.research).toBe('- none')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
