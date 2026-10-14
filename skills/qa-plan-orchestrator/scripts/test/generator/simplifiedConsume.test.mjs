// Stage 3: simplified Phase 7 promotes a v5-aliased 4.5 or 5b draft to a
// headered qa_plan_final.md, moves latest on a managed run dir, and does not
// emit qa_execution_contract.json. Comprehensive still uses Current QPO risk
// fixtures so the sidecar contrast stays intact.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { completePhase7Finalization, promoteAndWriteFinalPlan } from '../../lib/final/phase7PlanPromotion.mjs'
import { riskVectorSemanticId } from '../../lib/risk/semanticId.mjs'
import { validPlan } from '../../../benchmarks/dynamic-template-v5/test/fixtures.mjs'
import { withCanonicalLayers } from '../fixtures/planTree/withCanonicalLayers.mjs'

// ADR 0037: phase 7 refuses a plan whose layer tree fails, so pad fixture drafts.
const writeDraft = (path, body) => writeFileSync(path, withCanonicalLayers(body))

const FEATURE_ID = 'BCIN-9001'
const V5_ALIASED_DRAFT = validPlan('v5-aliased-test-sha')
  .replaceAll('BCIN-8194', FEATURE_ID)
  .replaceAll(
    'Perform the evidence-backed check',
    'Open the named report and complete the documented workflow',
  )

const RISK = {
  kind: 'state-transition',
  priority: 'P0',
  oracle: 'grid rows re-sort by the saved hierarchical definition',
  source_refs: [`jira_issue_${FEATURE_ID}.md#outline`],
  preconditions: ['report-open', 'outline-enabled'],
  transitions: ['sort-definition-saved'],
  boundaries: [],
  coordinates: ['Library-Report/authoring'],
  change_ids: ['CHG-7'],
  evidence_status: 'available',
}
const riskId = riskVectorSemanticId(RISK)
const RISK_PLAN_BODY = [
  `${FEATURE_ID} Advanced Sort QA Plan`,
  '- Core Functional Flows',
  '    - Hierarchical sorting',
  '        - <P0> Toggle hierarchical sort and apply',
  '            - Applies to: Library-Report/authoring; Library-Dashboard/consumption',
  `            - Risk refs: ${riskId}`,
  '            - From Common Setup CS-su-p2-3, toggle the hierarchical checkbox and apply.',
  '                - Grid rows re-sort by the saved definition',
  '',
  '## Pre-Requisites',
  '',
  'No additional fixtures required.',
  '',
].join('\n')

const classifyFormB = async ({ outputPath }) => {
  writeFileSync(outputPath, JSON.stringify({
    standalone_files: [],
    strategy_objects: [],
    environment_prerequisites: [],
    scenario_dependencies: [{
      scenario: 'Toggle hierarchical sort and apply',
      status: 'none_required',
      prerequisites: [],
    }],
  }))
  return { written: true }
}

let sandbox
afterEach(() => {
  if (sandbox) { rmSync(sandbox, { recursive: true, force: true }); sandbox = undefined }
})

function makeManagedRunDir(runId = '20260818T000000Z-s4consume') {
  sandbox = mkdtempSync(join(tmpdir(), 'simplified-consume-'))
  const runDir = join(sandbox, 'output', 'qa-plan-orchestrator', FEATURE_ID, 'runs', runId)
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  return runDir
}

function writeRiskLedger(runDir) {
  writeFileSync(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.json`), JSON.stringify({
    risk_vectors: [{ ...RISK, id: riskId, display_id: 'RISK-1' }],
    coordinate_universe: { supported: ['Library-Report'], evidence_named: ['Library-Report'] },
  }))
}

function simplifiedState() {
  return { task: { generator: 'simplified', latest_draft_path: null }, run: {} }
}

describe('simplified Phase 7 consume', () => {
  it('promotes a 4.5 draft to a headered final, writes latest, and emits no sidecar', async () => {
    const runId = '20260818T000000Z-s4consume'
    const runDir = makeManagedRunDir(runId)
    writeDraft(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), V5_ALIASED_DRAFT)
    writeRiskLedger(runDir)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ generator: 'simplified' }))
    const state = simplifiedState()

    const result = await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state, pendingReview: null, classifyFn: classifyFormB,
    })
    await completePhase7Finalization({ runDir, state })

    const finalPath = result.finalPath
    const written = readFileSync(finalPath, 'utf8')
    const header = written.split('\n').slice(0, 20).join('\n')
    const sidecarExists = existsSync(join(runDir, 'qa_execution_contract.json'))
    console.log(`STAGE4_FINAL_PATH=${finalPath}`)
    console.log(`STAGE4_FINAL_HEADER=${header}`)
    console.log(`STAGE4_SIDECAR_EXISTS=${sidecarExists}`)

    expect(result.sourcePath).toBe(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'))
    expect(written).toContain(`# Feature QA Plan — ${FEATURE_ID}`)
    expect(written).not.toMatch(/Feature QA Plan \(/)
    expect(written).toContain('Coverage Lens Dispositions')
    expect(written).toContain(`| Feature ID | ${FEATURE_ID} |`)
    expect(written).toContain('| Plan Generated |')
    expect(sidecarExists).toBe(false)
    expect(readFileSync(join(sandbox, 'output', 'qa-plan-orchestrator', FEATURE_ID, 'latest'), 'utf8').trim())
      .toBe(runId)
  })

  it('promotes a 5b draft when that is the newest phase on disk', async () => {
    const runDir = makeManagedRunDir('20260818T000000Z-s45b')
    writeDraft(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), V5_ALIASED_DRAFT)
    writeDraft(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), V5_ALIASED_DRAFT)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ generator: 'simplified' }))
    const state = simplifiedState()

    const result = await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state, pendingReview: null,
    })

    expect(result.sourcePath).toBe(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'))
    const written = readFileSync(result.finalPath, 'utf8')
    expect(written).toContain(`# Feature QA Plan — ${FEATURE_ID}`)
    expect(written).not.toMatch(/Feature QA Plan \(/)
    expect(written).toContain('Coverage Lens Dispositions')
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })
})

describe('comprehensive Phase 7 consume still emits a sidecar', () => {
  it('writes qa_execution_contract.json when risk machinery is present', async () => {
    const runDir = makeManagedRunDir('20260818T000000Z-s4comp')
    writeDraft(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), RISK_PLAN_BODY)
    writeRiskLedger(runDir)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ generator: 'comprehensive' }))
    const state = { task: { generator: 'comprehensive', latest_draft_path: null }, run: {} }

    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state, pendingReview: null, classifyFn: classifyFormB,
    })

    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(true)
  })
})
