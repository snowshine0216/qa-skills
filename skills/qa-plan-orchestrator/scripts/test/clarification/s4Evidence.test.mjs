import { repoRoot } from '../../../../../test-support/testRoots.mjs'
import { withCanonicalLayers } from '../fixtures/planTree/withCanonicalLayers.mjs'
import { captureClosedPublication, captureUnresolvedArtifacts } from './s4EvidenceCapture.mjs'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { promoteAndWriteFinalPlan } from '../../lib/final/phase7PlanPromotion.mjs'

import { closedCoreProposals, proposal } from './fixtures.mjs'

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

describe('Stage 4 eyeball evidence', () => {
  it('captures closed publication artifacts and an unresolved run dir', async () => {
    const EVIDENCE_DIR = mkdtempSync(join(tmpdir(), 'qpo-clarification-evidence-'))
    dirs.push(EVIDENCE_DIR)
    const closedDir = seedRun({ proposals: closedCoreProposals(), plan: coveringPlan() })
    await captureClosedPublication(closedDir, EVIDENCE_DIR, FEATURE)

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

    captureUnresolvedArtifacts(unresolvedDir, EVIDENCE_DIR)
  })
})
