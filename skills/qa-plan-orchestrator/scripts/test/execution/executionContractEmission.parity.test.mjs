// P1 surface-collapse fix: a parity-port + capability-required run is legitimate
// grounds to emit the qa_execution_contract.json sidecar (built from scenarios),
// even when the coverage ledger carries no risk_vectors[]. Without this, such a
// run is legacy-inert -> no sidecar -> the qa-browser-test consumer fans every
// Applies-to surface coordinate into a full master (surface triplication). The
// sidecar's campaign model collapses each scenario's surfaces to 1 master + canaries.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareExecutionContract } from '../../lib/execution/executionContractEmission.mjs'
import { isParityCapabilityRun } from '../../lib/execution/executionContractParity.mjs'
import { validateExecutionContract } from '../../lib/execution/executionContractSchema.mjs'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { ingestExecutionGateAssignments } from '../../lib/execution/executionGateAssignmentsInput.mjs'

const FEATURE_ID = 'TEST-1'
const ASSIGNMENT_EXAMPLE_URL = new URL('../../../references/execution-gate-assignments.example.json', import.meta.url)

// One P2 scenario listing TWO Library surfaces on its Applies-to line. The collapse
// turns this into 1 master + 1 canary. The dependency classifier explicitly
// records that the scenario needs no typed prerequisites.
// Indentation is load-bearing: parseQaPlan reads level = round(spaces/4), with
// category=0, subcategory=4, scenario=8, Applies-to=12, action=16, expected=20.
const PLAN = [
  'Feature QA Plan (TEST-1)',
  '',
  '- Subscription',
  '    - History List',
  '        * <P2> Snapshot type appears in the delivery selector',
  '            - Applies to: Library-Report/consumption; Library-Dashboard/consumption',
  '                - Open the subscription dialog and inspect the delivery type selector',
  '                    - The snapshot type is listed alongside Email',
  '',
  '## Pre-Requisites',
  '',
  'No additional fixtures required.',
  '',
].join('\n')

const PARITY_SPINE = { feature_type: 'parity-port', capability_applicability: 'required', dimensions: [], platform_matrix: [] }
const ENH_SPINE = { feature_type: 'enhancement', capability_applicability: 'not-applicable', dimensions: [], platform_matrix: [] }

function makeRunDir(spine, { withRiskVectors = false } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'parity-emission-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(spine))
  const ledger = { feature_id: FEATURE_ID, candidates: [] }
  if (withRiskVectors) ledger.risk_vectors = []
  writeFileSync(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.json`), JSON.stringify(ledger))
  const draftPath = join(runDir, 'drafts', 'qa_plan_phase6_r1.md')
  writeFileSync(draftPath, PLAN)
  return { runDir, draftPath }
}

describe('isParityCapabilityRun', () => {
  it('is true only for parity-port + capability_applicability required', () => {
    expect(isParityCapabilityRun({ feature_type: 'parity-port', capability_applicability: 'required' })).toBe(true)
    expect(isParityCapabilityRun({ feature_type: 'enhancement', capability_applicability: 'required' })).toBe(false)
    expect(isParityCapabilityRun({ feature_type: 'parity-port', capability_applicability: 'not-applicable' })).toBe(false)
    expect(isParityCapabilityRun(null)).toBe(false)
    expect(isParityCapabilityRun({})).toBe(false)
  })
})

describe('prepareExecutionContract — parity capability carve-out', () => {
  const dirs = []
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

  it('sanity: the fixture plan parses to one scenario with a 2-surface matrix', () => {
    const { scenarios } = parseQaPlan(PLAN)
    expect(scenarios.length).toBe(1)
    expect(scenarios[0].matrix.length).toBe(2)
  })

  it('emits a scenario-built contract for a parity run with NO risk_vectors, collapsing surfaces to 1 master + 1 canary', async () => {
    const { runDir, draftPath } = makeRunDir(PARITY_SPINE)
    dirs.push(runDir)
    const classifyFn = async ({ outputPath }) => {
      writeFileSync(outputPath, JSON.stringify({
        standalone_files: [],
        strategy_objects: [],
        environment_prerequisites: [],
        scenario_dependencies: [{
          scenario: 'Snapshot type appears in the delivery selector',
          status: 'none_required',
          prerequisites: [],
        }],
      }))
      return { written: true }
    }
    const contract = await prepareExecutionContract({
      featureId: FEATURE_ID,
      runDir,
      planText: PLAN,
      sourcePath: draftPath,
      classifyFn,
    })
    expect(contract).not.toBeNull()
    expect(validateExecutionContract(contract).ok).toBe(true)
    expect(contract.campaigns.length).toBeGreaterThan(0)
    const campaign = contract.campaigns[0]
    expect(campaign.master?.surface).toBeTruthy()
    expect(campaign.canaries.length).toBe(1) // 2 surfaces -> 1 master + 1 canary
  })

  it('still returns null (legacy-inert) for a NON-parity run with no risk_vectors', async () => {
    const { runDir, draftPath } = makeRunDir(ENH_SPINE)
    dirs.push(runDir)
    const contract = await prepareExecutionContract({ featureId: FEATURE_ID, runDir, planText: PLAN, sourcePath: draftPath })
    expect(contract).toBeNull()
  })

  it('refuses a canonical assignment whose provenance digest changed immediately before build', async () => {
    const { runDir, draftPath } = makeRunDir(PARITY_SPINE)
    dirs.push(runDir)
    const sourcePath = join(runDir, 'operator-gates.json')
    writeFileSync(sourcePath, readFileSync(ASSIGNMENT_EXAMPLE_URL))
    const ingested = await ingestExecutionGateAssignments({ sourcePath, runDir, featureId: FEATURE_ID })
    const provenance = JSON.parse(readFileSync(ingested.provenancePath, 'utf8'))
    writeFileSync(ingested.provenancePath, JSON.stringify({ ...provenance, sha256: '0'.repeat(64) }))
    const classifyFn = async ({ outputPath }) => {
      writeFileSync(outputPath, JSON.stringify({
        standalone_files: [], strategy_objects: [], environment_prerequisites: [],
        scenario_dependencies: [{
          scenario: 'Snapshot type appears in the delivery selector', status: 'none_required', prerequisites: [],
        }],
      }))
      return { written: true }
    }

    await expect(prepareExecutionContract({
      featureId: FEATURE_ID, runDir, planText: PLAN, sourcePath: draftPath, classifyFn,
    })).rejects.toThrow(
      /canonical digest changed.*restore the complete canonical\/provenance pair.*start a new run/i,
    )
  })
})
