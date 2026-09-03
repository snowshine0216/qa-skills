import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertPublicationClosure } from '../../lib/clarification/publication.mjs'
import { CLOSURE_FILENAME, clarificationDigest } from '../../lib/clarification/closure.mjs'
import { closedCoreProposals } from './fixtures.mjs'
import { planSha256 } from '../../lib/automationRequirements/schema.mjs'

const FEATURE = 'WIDGET-1'
const CORE_EXPECTED = 'Clock label: appear Clock label'
const NOW = '2026-09-03T12:00:00Z'
const dirs = []

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function coveringPlan(expected = CORE_EXPECTED) {
  return [
    `${FEATURE} Clock`,
    '- Widget',
    '    - Compose',
    '        * <P1> Clock label appears',
    '            - Applies to: Overlay-Canvas/compose',
    '            - Widget is open',
    '            - Open the widget',
    `                - ${expected}`,
    '',
  ].join('\n')
}

function seedRun({ proposals = null, plan = coveringPlan(), task = {} } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-clarification-pub-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  if (proposals) {
    writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), JSON.stringify(proposals))
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE, ...task }))
  return { runDir, plan }
}

describe('assertPublicationClosure', () => {
  it('succeeds vacuously with empty claims when clarification artifacts are absent', async () => {
    const { runDir, plan } = seedRun({ proposals: null })
    const result = await assertPublicationClosure({
      featureId: FEATURE, planText: plan, runDir, task: {}, now: NOW,
    })
    expect(result.coverings).toEqual([])
    expect(result.closure.claims).toEqual([])
    expect(result.clarification_sha256).toBe(clarificationDigest([]))
    expect(result.closure.plan_sha256).toBe(planSha256(plan))
    expect(result.closure.closed_at).toBe(NOW)
    expect(existsSync(join(runDir, CLOSURE_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
  })

  it('returns coverings and a closed proof when expected bytes match the renderer', async () => {
    const { runDir, plan } = seedRun({ proposals: closedCoreProposals() })
    const result = await assertPublicationClosure({
      featureId: FEATURE, planText: plan, runDir, task: { generator: 'simplified' }, now: NOW,
    })
    expect(result.closure.status).toBe('closed')
    expect(result.coverings[0].expected).toBe(CORE_EXPECTED)
    expect(result.coverings[0].covering_ids.every((id) => id.startsWith('req_'))).toBe(true)
    expect(result.closure.claims[0].properties.every((row) => row.question_id === null)).toBe(true)
    expect(result.closure.claims[0].properties.every((row) => (
      row.closure_kind === 'source_evidence' || row.closure_kind === 'vacated'
    ))).toBe(true)
    expect(existsSync(join(runDir, CLOSURE_FILENAME))).toBe(false)
  })

  it('throws and writes no publication artifacts when the covering is swapped', async () => {
    const { runDir, plan } = seedRun({
      proposals: closedCoreProposals(),
      plan: coveringPlan('Clock label: hide Clock label'),
    })
    await expect(assertPublicationClosure({
      featureId: FEATURE, planText: plan, runDir, task: { generator: 'simplified' }, now: NOW,
    })).rejects.toThrow(/expected/)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(runDir, CLOSURE_FILENAME))).toBe(false)
  })

  it('re-opens ClarificationUnresolvedHalt when in-flight past the gate with unclosed claims', async () => {
    const { runDir, plan } = seedRun({
      proposals: closedCoreProposals().map((row) => (
        row.implicated_property === 'expected_transition'
          ? { ...row, proposed_closing_values: [] }
          : row
      )),
      task: { current_phase: 'phase_7_finalization', generator: 'simplified' },
    })
    await expect(assertPublicationClosure({
      featureId: FEATURE,
      planText: plan,
      runDir,
      task: { current_phase: 'phase_7_finalization', generator: 'simplified' },
      now: NOW,
    })).rejects.toMatchObject({ name: 'ClarificationUnresolvedHalt', code: 9 })
    expect(existsSync(join(runDir, CLOSURE_FILENAME))).toBe(false)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(readFileSync(join(runDir, 'clarification', 'outstanding.json'), 'utf8')).toMatch(/packet_sha256/)
  })
})
