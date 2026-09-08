import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertPublicationClosure } from '../../lib/clarification/publication.mjs'
import { CLOSURE_FILENAME, clarificationDigest } from '../../lib/clarification/closure.mjs'
import { EXECUTABLE_CORE } from '../../lib/clarification/closedClaims.mjs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { EXTRA_PROPERTIES } from '../../lib/clarification/schema.mjs'
import { closedCoreProposals, COMPOSE, CONSUME, proposal } from './fixtures.mjs'
import { planSha256 } from '../../lib/automationRequirements/schema.mjs'
import { outstandingPath } from '../../lib/clarification/roundPaths.mjs'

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

  it('re-opens missing executable cores when extras were accepted and keepAskedItems is empty', async () => {
    const proposals = [COMPOSE, CONSUME].flatMap((coord) => EXTRA_PROPERTIES.map((property) => proposal({
      implicated_property: property,
      coverage_coordinates: [{ ...coord }],
      implication_citation: true,
      proposed_closing_values: [],
      question_text: `Clarify ${property}?`,
      claim_statement: `${property} is implicated.`,
    })))
    const built = buildClarificationPacket({ featureId: FEATURE, proposals })
    expect(built.packet.items).toHaveLength(16)
    const extraIds = new Set(built.packet.items.map((item) => item.question_id))
    const decisions = Object.fromEntries(built.packet.items.map((item) => [item.question_id, {
      question_id: item.question_id,
      claim_statement: item.claim_statement,
      evidence_refs: (item.evidence_refs || []).map((ref) => ({ ...ref })),
      implicated_property: item.implicated_property,
      status: 'accepted',
      selected_choice_id: 'other',
      other_payload: { statement: 'accepted extra' },
      coverage_coordinates: (item.coverage_coordinates || []).map((entry) => ({ ...entry })),
    }]))
    const { runDir, plan } = seedRun({
      proposals,
      task: { current_phase: 'phase_7_finalization', generator: 'simplified' },
    })
    writeFileSync(join(runDir, 'clarification', 'decisions.json'), JSON.stringify(decisions))
    try {
      await assertPublicationClosure({
        featureId: FEATURE,
        planText: plan,
        runDir,
        task: { current_phase: 'phase_7_finalization', generator: 'simplified' },
        now: NOW,
      })
      throw new Error('expected halt')
    } catch (error) {
      expect(error.name).toBe('ClarificationUnresolvedHalt')
      expect(error.code).toBe(9)
      expect(error.message).not.toMatch(/phase-7 refuses promotion: clarification is unresolved/)
    }
    const outstanding = JSON.parse(readFileSync(outstandingPath(runDir), 'utf8'))
    const packet = JSON.parse(readFileSync(outstanding.packet_path, 'utf8'))
    expect(packet.items.length).toBeGreaterThan(0)
    expect(packet.items.every((item) => EXECUTABLE_CORE.includes(item.implicated_property))).toBe(true)
    expect(packet.items.some((item) => extraIds.has(item.question_id))).toBe(false)
    expect(new Set(packet.items.map((item) => item.implicated_property))).toEqual(new Set(EXECUTABLE_CORE))
  })
})
