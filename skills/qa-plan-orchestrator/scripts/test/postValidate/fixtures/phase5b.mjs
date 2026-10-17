import { describe, it, expect, afterEach, vi } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  postValidatePhase5b,
  resolveAcceptedPhase5bDraftPath,
} from "../../../lib/postValidate/postValidatePhase5b.mjs"
import { Phase5bReviewReturn } from "../../../lib/postValidate/phase5bCompletionPolicy.mjs"
import { claimsFromProposals } from "../../../lib/clarification/closedClaims.mjs"
import { joinCoverings } from "../../../lib/clarification/coveringJoin.mjs"
import { claimKeyFor } from "../../../lib/clarification/identity.mjs"
import { COMPOSE, HASH, closedCoreProposals } from "../../clarification/fixtures.mjs"
import { loadState } from "../../../lib/workflowState/runStateIO.mjs"
import {
  FOUNDATIONAL_CHECK_IDS,
  evaluateFoundationalReadiness,
} from "../../../lib/reviewContracts/foundationalReadinessContract.mjs"
import { writeFoundationalReadinessCertificate } from "../../../lib/reviewContracts/foundationalReadinessStore.mjs"
import { buildFoundationalEvidenceInputs } from "../../../lib/reviewContracts/foundationalEvidenceInputs.mjs"

const TWO_SCENARIOS = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '        - <P1> scenario beta',
  '            - Applies to: Library-Report/grid',
  '            - step beta',
  '',
].join('\n')

const ONE_SCENARIO_SILENTLY_DROPPED = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> scenario alpha',
  '            - Applies to: Library-Report/grid',
  '            - step alpha',
  '',
].join('\n')

const CHECKPOINT_AUDIT = '# Checkpoint Audit\n\nNothing flagged.\n'

const CHECKPOINT_DELTA_RETURN = '## Final Disposition\n- return phase5b\n'

const ACCEPTING_CHECKPOINT_AUDIT = [
  '## Checkpoint Summary',
  '| group | checkpoint | status | evidence | required_action |',
  '| --- | --- | --- | --- | --- |',
  ...Array.from({ length: 17 }, (_, index) => (
    `| quality | Checkpoint ${index + 1} | pass | 4.5 draft | none |`
  )),
  '| readiness | supporting_context_and_gap_readiness | pass | no supporting issues requested | none |',
  '',
  '## Release Recommendation',
  '',
  '- Ship after the 4.5 draft checkpoint pass.',
  '',
].join('\n')

const ACCEPTING_CHECKPOINT_DELTA = [
  '## Blocking Checkpoint Resolution',
  '- none',
  '## Advisory Checkpoint Resolution',
  '- none',
  '## Final Disposition',
  '- accept',
  '',
].join('\n')

async function buildFixture(featureId, { afterDraft }) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5b-coverage-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), TWO_SCENARIOS)
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.json`)
  writeFileSync(ledgerPath, '{"candidates":[]}\n')
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), CHECKPOINT_AUDIT)
  writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), CHECKPOINT_DELTA_RETURN)
  writeFileSync(join(runDir, 'context', `review_notes_${featureId}.md`), 'review notes\n')
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }, null, 2))
  const input = {
    featureId,
    draftPath: join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'),
    draftContent: TWO_SCENARIOS,
    ledgerPath,
    ledgerContent: '{"candidates":[]}\n',
    evidenceInputs: await buildFoundationalEvidenceInputs({
      runDir, featureId, round: 1,
      beforePath: join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'),
      reviewNotesPath: join(runDir, 'context', `review_notes_${featureId}.md`),
    }),
    results: Object.fromEntries(FOUNDATIONAL_CHECK_IDS.map((id) => [id, { ok: true, failures: [] }])),
  }
  await writeFoundationalReadinessCertificate({
    runDir,
    input,
    readiness: evaluateFoundationalReadiness(input),
  })
  return runDir
}

const RETURNING_CHECKPOINT_DELTA = [
  '## Blocking Checkpoint Resolution',
  '- none',
  '## Advisory Checkpoint Resolution',
  '- none',
  '## Final Disposition',
  '- return phase5b',
  '',
].join('\n')

const COMPOSE_KEY = claimKeyFor({
  coverage_coordinates: [COMPOSE],
  trigger: [HASH.trigger],
  affected_property: 'clock_label',
})

const HUMAN_PRODUCT_DRAFT = [
  '- Sorting',
  '    - Persist',
  '        * <P0> Saved filter remains listed',
  '            - Applies to: Library-Report/grid',
  '            - Save the filter as a standalone filter',
  '                - The saved filter remains listed as a standalone filter',
  '        * <P1> Public Filters folder still lists the saved filter',
  '            - Applies to: Library-Report/grid',
  '            - Open Public Filters after saving',
  '                - The saved filter remains listed as a standalone filter',
  '',
].join('\n')

const COVERING_AFTER_DRAFT = [
  '- Sorting',
  '    - Persist',
  '        * <P0> Saved filter remains listed',
  '            - Applies to: Library-Report/grid',
  '            - Save the filter as a standalone filter',
  '                - The saved filter remains listed as a standalone filter',
  '    - Clarification covering',
  `        * <P3> Covering ${COMPOSE_KEY}`,
  '            - Applies to: Overlay-Canvas/compose',
  '            - Open the widget',
  '                - Clock label: appear Clock label',
  '',
].join('\n')

function seedSimplifiedAcceptRun(featureId, afterDraft) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase5b-covering-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: featureId,
    generator: 'simplified',
  }))
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), afterDraft)
  writeFileSync(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), ACCEPTING_CHECKPOINT_AUDIT)
  writeFileSync(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), ACCEPTING_CHECKPOINT_DELTA)
  writeFileSync(
    join(runDir, 'clarification', 'candidate_claims.json'),
    `${JSON.stringify(closedCoreProposals(), null, 2)}\n`,
  )
  return runDir
}

export { TWO_SCENARIOS, ONE_SCENARIO_SILENTLY_DROPPED, CHECKPOINT_AUDIT, ACCEPTING_CHECKPOINT_AUDIT, ACCEPTING_CHECKPOINT_DELTA, buildFixture, RETURNING_CHECKPOINT_DELTA, HUMAN_PRODUCT_DRAFT, COVERING_AFTER_DRAFT, seedSimplifiedAcceptRun }
