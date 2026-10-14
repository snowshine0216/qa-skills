// Stage 4: simplified runs do not emit qa_execution_contract.json, even when
// a coverage ledger carries risk_vectors[]. Comprehensive emission is unchanged.
import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareExecutionContract } from '../../lib/execution/executionContractEmission.mjs'
import { promoteAndWriteFinalPlan } from '../../lib/final/phase7PlanPromotion.mjs'
import { riskVectorSemanticId } from '../../lib/risk/semanticId.mjs'
import {
  AUTOMATION_REQUIREMENTS_FILENAME,
  planSha256,
} from '../../lib/automationRequirements/schema.mjs'
import { validateAutomationRequirements } from '../../lib/automationRequirements/validate.mjs'
import { withCanonicalLayers } from '../fixtures/planTree/withCanonicalLayers.mjs'

const FEATURE_ID = 'TEST-1'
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
const PLAN = [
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

const classifyFn = async ({ outputPath }) => {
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

function makeRiskRunDir(task) {
  const runDir = mkdtempSync(join(tmpdir(), 'simplified-emission-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.json`), JSON.stringify({
    risk_vectors: [{ ...RISK, id: riskId, display_id: 'RISK-1' }],
    coordinate_universe: { supported: ['Library-Report'], evidence_named: ['Library-Report'] },
  }))
  const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
  writeFileSync(draftPath, withCanonicalLayers(PLAN))
  if (task) writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  return { runDir, draftPath }
}

describe('prepareExecutionContract — simplified generator skip', () => {
  const dirs = []
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

  it('returns null on simplified even when the ledger has risk_vectors[]', async () => {
    const { runDir, draftPath } = makeRiskRunDir({ generator: 'simplified' })
    dirs.push(runDir)
    const contract = await prepareExecutionContract({
      featureId: FEATURE_ID, runDir, planText: PLAN, sourcePath: draftPath, classifyFn,
      task: { generator: 'simplified' },
    })
    expect(contract).toBeNull()
  })

  it('still returns a contract for the same fixture stamped comprehensive', async () => {
    const { runDir, draftPath } = makeRiskRunDir({ generator: 'comprehensive' })
    dirs.push(runDir)
    const contract = await prepareExecutionContract({
      featureId: FEATURE_ID, runDir, planText: PLAN, sourcePath: draftPath, classifyFn,
      task: { generator: 'comprehensive' },
    })
    expect(contract).not.toBeNull()
    expect(contract.feature_id).toBe(FEATURE_ID)
  })

  it('unstamped task.json with risk machinery still returns a contract', async () => {
    const { runDir, draftPath } = makeRiskRunDir({})
    dirs.push(runDir)
    const contract = await prepareExecutionContract({
      featureId: FEATURE_ID, runDir, planText: PLAN, sourcePath: draftPath, classifyFn,
    })
    expect(contract).not.toBeNull()
  })

  it('loads generator from task.json when task is omitted', async () => {
    const { runDir, draftPath } = makeRiskRunDir({ generator: 'simplified' })
    dirs.push(runDir)
    const contract = await prepareExecutionContract({
      featureId: FEATURE_ID, runDir, planText: PLAN, sourcePath: draftPath, classifyFn,
    })
    expect(contract).toBeNull()
  })
})

describe('promoteAndWriteFinalPlan — simplified still emits automation requirements', () => {
  const dirs = []
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

  it('writes qa_automation_requirements.json and still omits qa_execution_contract.json', async () => {
    const { runDir } = makeRiskRunDir({ generator: 'simplified' })
    dirs.push(runDir)
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID,
      runDir,
      state: { task: { generator: 'simplified', latest_draft_path: null }, run: {} },
      pendingReview: null,
      classifyFn,
    })
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
    const planText = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    const sidecar = JSON.parse(readFileSync(join(runDir, AUTOMATION_REQUIREMENTS_FILENAME), 'utf8'))
    expect(sidecar.plan_sha256).toBe(planSha256(planText))
    expect(validateAutomationRequirements(sidecar, { planText, featureId: FEATURE_ID }))
      .toEqual({ ok: true, failures: [] })
    expect(sidecar.requirements).toHaveLength(1)
  })
})
