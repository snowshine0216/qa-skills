import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { promoteAndWriteFinalPlan } from '../../lib/final/phase7PlanPromotion.mjs'
import { CLOSURE_FILENAME } from '../../lib/clarification/closure.mjs'
import { AUTOMATION_REQUIREMENTS_FILENAME, planSha256 } from '../../lib/automationRequirements/schema.mjs'
import { closedCoreProposals, proposal } from './fixtures.mjs'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'
import { withCanonicalLayers } from '../fixtures/planTree/withCanonicalLayers.mjs'

const FEATURE = 'WIDGET-1'
const CORE_EXPECTED = 'Clock label: appear Clock label'
const dirs = []

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function coveringPlan() {
  return [
    `${FEATURE} Clock`,
    '- Core Functional Flows', // ADR 0037: was the non-canonical 'Widget'
    '    - Compose',
    '        * <P1> Clock label appears',
    '            - Applies to: Overlay-Canvas/compose',
    '            - Widget is open',
    '                - The widget canvas and its controls are visible.',
    '            - Open the widget',
    `                - ${CORE_EXPECTED}`,
    '',
    '## Pre-Requisites',
    '',
    'No additional fixtures required.',
    '',
  ].join('\n')
}

function seedRun({ proposals, plan, currentPhase = 'phase_7_finalization' }) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-clarification-s4-ev-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), withCanonicalLayers(plan))
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), JSON.stringify(proposals, null, 2))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: FEATURE,
    generator: 'simplified',
    current_phase: currentPhase,
  }))
  writeFileSync(join(runDir, 'run.json'), '{}\n')
  return runDir
}

function rewriteTmpPaths(text, runDir) {
  return text.split(runDir).join('.')
}

function copySanitized(from, to, runDir) {
  mkdirSync(dirname(to), { recursive: true })
  if (from.endsWith('.json') || from.endsWith('.md')) {
    writeFileSync(to, rewriteTmpPaths(readFileSync(from, 'utf8'), runDir))
    return
  }
  cpSync(from, to)
}

describe('Stage 4 eyeball evidence', () => {
  it('captures closed publication artifacts and an unresolved run dir', async () => {
    const EVIDENCE_DIR = mkdtempSync(join(tmpdir(), 'qpo-clarification-evidence-'))
    dirs.push(EVIDENCE_DIR)
    const closedDir = seedRun({ proposals: closedCoreProposals(), plan: coveringPlan() })
    await promoteAndWriteFinalPlan({
      featureId: FEATURE,
      runDir: closedDir,
      state: {
        task: { generator: 'simplified', current_phase: 'phase_7_finalization', latest_draft_path: 'drafts/qa_plan_phase6_r1.md' },
        run: {},
      },
      pendingReview: null,
    })

    const closedOut = join(EVIDENCE_DIR, 'closed')
    mkdirSync(closedOut, { recursive: true })
    for (const name of ['qa_plan_final.md', AUTOMATION_REQUIREMENTS_FILENAME, CLOSURE_FILENAME]) {
      copySanitized(join(closedDir, name), join(closedOut, name), closedDir)
    }
    expect(existsSync(join(closedDir, 'clarification-packet.json'))).toBe(false)
    expect(existsSync(join(closedDir, 'clarification-workbook.xlsx'))).toBe(false)
    const planText = readFileSync(join(closedOut, 'qa_plan_final.md'), 'utf8')
    const sidecar = JSON.parse(readFileSync(join(closedOut, AUTOMATION_REQUIREMENTS_FILENAME), 'utf8'))
    const closure = JSON.parse(readFileSync(join(closedOut, CLOSURE_FILENAME), 'utf8'))
    expect(sidecar.plan_sha256).toBe(planSha256(planText))
    expect(closure.plan_sha256).toBe(planSha256(planText))
    expect(sidecar.clarification_sha256).toBe(closure.clarification_sha256)
    expect(closure.claims[0].properties.every((row) => row.question_id === null)).toBe(true)

    const unresolvedDir = seedRun({
      proposals: [proposal({ proposed_closing_values: [] })],
      plan: coveringPlan(),
      currentPhase: 'phase_7_finalization',
    })
    await expect(promoteAndWriteFinalPlan({
      featureId: FEATURE,
      runDir: unresolvedDir,
      state: {
        task: { generator: 'simplified', current_phase: 'phase_7_finalization', latest_draft_path: 'drafts/qa_plan_phase6_r1.md' },
        run: {},
      },
      pendingReview: null,
    })).rejects.toMatchObject({ name: 'ClarificationUnresolvedHalt', code: 9 })

    const unresolvedOut = join(EVIDENCE_DIR, 'unresolved')
    mkdirSync(unresolvedOut, { recursive: true })
    mkdirSync(join(unresolvedOut, 'clarification'), { recursive: true })
    expect(existsSync(join(unresolvedDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(unresolvedDir, AUTOMATION_REQUIREMENTS_FILENAME))).toBe(false)
    expect(existsSync(join(unresolvedDir, CLOSURE_FILENAME))).toBe(false)
    copySanitized(
      join(unresolvedDir, 'clarification', 'outstanding.json'),
      join(unresolvedOut, 'clarification', 'outstanding.json'),
      unresolvedDir,
    )
    const clarificationRoot = join(unresolvedDir, 'clarification')
    for (const name of readdirSync(clarificationRoot)) {
      if (name === 'outstanding.json' || name === 'candidate_claims.json') continue
      cpSync(join(clarificationRoot, name), join(unresolvedOut, 'clarification', name), { recursive: true })
    }
    expect(existsSync(join(unresolvedOut, 'clarification', 'outstanding.json'))).toBe(true)
  })
})
