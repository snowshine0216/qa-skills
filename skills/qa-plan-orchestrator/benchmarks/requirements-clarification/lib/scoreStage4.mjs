import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promoteAndWriteFinalPlan } from '../../../scripts/lib/final/phase7PlanPromotion.mjs'
import { CLOSURE_FILENAME, expectedSha256 } from '../../../scripts/lib/clarification/closure.mjs'
import { renderExpected } from '../../../scripts/lib/clarification/expectedProjection.mjs'
import { closingProperties } from '../../../scripts/lib/clarification/closedClaims.mjs'

const PUBLICATION = Object.freeze([
  'qa_plan_final.md',
  'qa_automation_requirements.json',
  'qa_execution_contract.json',
  CLOSURE_FILENAME,
])

function publicationArtifacts(runDir) {
  return PUBLICATION.filter((name) => existsSync(join(runDir, name)))
}

function seedRun(kase) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-clarification-s4-'))
  const publication = kase.input.publication || {}
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), publication.plan || `${kase.input.feature_id} empty\n`)
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), JSON.stringify(kase.input.proposals || []))
  if (publication.decisions) {
    writeFileSync(join(runDir, 'clarification', 'decisions.json'), JSON.stringify(publication.decisions))
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: kase.input.feature_id,
    generator: publication.generator || 'simplified',
    current_phase: publication.current_phase || 'phase_7_finalization',
  }))
  writeFileSync(join(runDir, 'run.json'), '{}\n')
  return runDir
}

function closureExtras(runDir) {
  const path = join(runDir, CLOSURE_FILENAME)
  if (!existsSync(path)) {
    return {
      closure_written: false,
      closure_kind_source_evidence: false,
      covering_ids_req_only: false,
      expected_matches_renderer: false,
      question_ids_null: false,
    }
  }
  const closure = JSON.parse(readFileSync(path, 'utf8'))
  const properties = closure.claims.flatMap((claim) => claim.properties || [])
  const coveringIds = closure.claims.flatMap((claim) => claim.covering_ids || [])
  const sidecar = existsSync(join(runDir, 'qa_automation_requirements.json'))
    ? JSON.parse(readFileSync(join(runDir, 'qa_automation_requirements.json'), 'utf8'))
    : null
  return {
    closure_written: true,
    closure_kind_source_evidence: properties.length > 0 && properties.every((row) => (
      row.closure_kind === 'source_evidence' || row.closure_kind === 'vacated'
    )),
    covering_ids_req_only: coveringIds.length > 0 && coveringIds.every((id) => String(id).startsWith('req_')),
    expected_matches_renderer: closure.claims.every((claim) => {
      if (claim.covering_kind !== 'executable') return true
      return claim.expected_sha256 === expectedSha256(renderExpected(closingProperties(claim)))
    }),
    question_ids_null: properties.every((row) => row.question_id == null),
    sidecar_digest_matches: Boolean(sidecar && sidecar.clarification_sha256 === closure.clarification_sha256),
  }
}

export async function scoreStage4(kase) {
  const runDir = seedRun(kase)
  const publication = kase.input.publication || {}
  let inFlightHalt = false
  try {
    await promoteAndWriteFinalPlan({
      featureId: kase.input.feature_id,
      runDir,
      state: {
        task: {
          generator: publication.generator || 'simplified',
          current_phase: publication.current_phase || 'phase_7_finalization',
          latest_draft_path: 'drafts/qa_plan_phase6_r1.md',
        },
        run: {},
      },
      pendingReview: null,
    })
  } catch (error) {
    inFlightHalt = error?.name === 'ClarificationUnresolvedHalt' || error?.code === 9
    if (!inFlightHalt && !String(error?.message || '').includes('phase-7 refuses promotion')) throw error
  }
  try {
    return {
      publication_artifacts: publicationArtifacts(runDir),
      in_flight_halt: inFlightHalt,
      ...closureExtras(runDir),
    }
  } finally {
    rmSync(runDir, { recursive: true, force: true })
  }
}
