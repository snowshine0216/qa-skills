// New coverage (batch-7, step 8) for lib/refine/assembleRefinedPlan.mjs —
// previously inlined in runRefine with no direct unit test (only end-to-end
// exercise via ../../refine.spineResolve.test.mjs's dispatch subprocess test,
// ../../refine.runSmoke.test.mjs's dispatch/apply smokes, and
// ../../cliMatrix.refine.test.mjs's REFINE_DISPOSITIONS_INVALID exit-1 pin —
// all unchanged and re-verified green after this extraction).
import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from '../../lib/automationSuggestions/renderAutomationSuggestions.mjs'
import { insertChangeImpactSection, renderFindings } from '../../lib/changeImpact/renderFindings.mjs'
import { overlaySpine, proposal } from '../clarification/fixtures.mjs'
import {
  assembleRefinedPlan,
  clarificationRunsBeforeDispositions,
} from '../../lib/refine/assembleRefinedPlan.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { prepareAutomationRequirements } from '../../lib/automationRequirements/emission.mjs'
import { planSha256 } from '../../lib/automationRequirements/schema.mjs'

const FEATURE_ID = 'BCIN-ASSEMBLE1'
const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - step one',
].join('\n')

const DECISION_CONTEXT = {
  decision: { capability_applicability: 'not-applicable', feature_type: 'enhancement' },
  mapEntry: null, capabilitySlug: null, capabilityMatrixPaths: [],
}

function seedAuthorityTransaction(runDir, currentSpine = '{ malformed promoted spine') {
  const transactionDir = join(runDir, '.staging', 'refine-authority-transaction')
  mkdirSync(transactionDir, { recursive: true })
  const prior = {
    spine: '{"marker":"prior-spine"}\n',
    bindings: '{"marker":"prior-bindings"}\n',
    receipt: '{"status":"accepted","marker":"prior-receipt"}\n',
  }
  writeFileSync(join(transactionDir, 'prior_coverage_spine.json'), prior.spine)
  writeFileSync(join(transactionDir, 'prior_spine_obligation_bindings.json'), prior.bindings)
  writeFileSync(join(transactionDir, 'prior_spine_coverage_receipt.json'), prior.receipt)
  writeFileSync(join(transactionDir, 'active.json'), '{}\n')
  writeFileSync(join(runDir, 'coverage_spine.json'), currentSpine)
  writeFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'), '{"marker":"promoted-bindings"}\n')
  writeFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'), '{"status":"accepted","marker":"promoted-receipt"}\n')
  return prior
}

function expectAuthorityRestored(runDir, prior) {
  expect(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8')).toBe(prior.spine)
  expect(readFileSync(join(runDir, 'context', 'spine_obligation_bindings.json'), 'utf8')).toBe(prior.bindings)
  expect(readFileSync(join(runDir, 'context', 'spine_coverage_receipt.json'), 'utf8')).toBe(prior.receipt)
}

describe('assembleRefinedPlan', () => {
  let runDir, savedEnv
  afterEach(() => {
    if (savedEnv) { process.env = savedEnv; savedEnv = undefined }
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  // SIGNAL PROPAGATION: no cached refine_dispositions.json -> the qa-refine-diff
  // dispatch (runSingleAgent) throws OrchestratorSpawnSignal under
  // SPAWN_BRIDGE=orchestrator; this function has no try/catch around that call, so it
  // must propagate uncaught.
  it('SIGNAL PROPAGATION: dispatches qa-refine-diff (OrchestratorSpawnSignal) when no refine_dispositions.json exists yet', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-sig-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_spine.json'), '{}') // any parseable spine (or omit -> 'absent', either degrades)
    savedEnv = { ...process.env }
    process.env.SPAWN_BRIDGE = 'orchestrator'

    const finalPath = join(runDir, 'qa_plan_final.md')

    await expect(assembleRefinedPlan({
      featureId: FEATURE_ID, runDir, finalPath, baseline: BASELINE_PLAN, decisionContext: DECISION_CONTEXT,
      clarificationProposals: [],
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('a malformed refine_dispositions.json (unknown disposition value) throws REFINE_DISPOSITIONS_INVALID, baseline untouched (nothing written by this function)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-invalid-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [{ scenario_title: '<P1> Existing scenario A', disposition: 'delete', reason: 'x' }],
    }, null, 2))
    const prior = seedAuthorityTransaction(runDir)

    const finalPath = join(runDir, 'qa_plan_final.md')

    await expect(assembleRefinedPlan({
      featureId: FEATURE_ID, runDir, finalPath, baseline: BASELINE_PLAN, decisionContext: DECISION_CONTEXT,
      clarificationProposals: [],
    })).rejects.toThrow(/REFINE_DISPOSITIONS_INVALID/)
    expectAuthorityRestored(runDir, prior)
  })

  it('a resolved no-change disposition set applies cleanly and returns {plan, auditSidecar, dispositionsPath}', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-ok-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    writeFileSync(dispositionsPath, JSON.stringify({
      dispositions: [{ scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' }],
    }, null, 2))

    const finalPath = join(runDir, 'qa_plan_final.md')

    const result = await assembleRefinedPlan({
      featureId: FEATURE_ID, runDir, finalPath, baseline: BASELINE_PLAN, decisionContext: DECISION_CONTEXT,
      clarificationProposals: [],
    })

    expect(result.plan).toContain('## Change-impact findings')
    expect(result.plan).toContain('## Automation suggestions')
    expect(result.plan).toContain('### Unit-coverage suggestions')
    expect(result.plan).toContain('### E2e-coverage suggestions')
    expect(result.plan).toBe(insertAutomationSuggestionsSection(
      insertChangeImpactSection(BASELINE_PLAN, renderFindings([])),
      renderAutomationSuggestions({ unitRows: [], e2eRows: [] }),
    ))
    expect(result.auditSidecar.removed).toEqual([])
    expect(result.dispositionsPath).toBe(dispositionsPath)
  })

  it('merge-into still inserts CIF/Automation and does not false-fail coverage preservation', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-merge-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'untouched' },
        {
          scenario_title: '<P2> Existing scenario B',
          disposition: 'merge-into',
          target_title: '<P1> Existing scenario A',
          reason: 'late figma capture shows B folded into A',
        },
      ],
    }, null, 2))
    const mergeBaseline = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        - <P1> Existing scenario A',
      '            - step one',
      '        - <P2> Existing scenario B',
      '            - step one',
    ].join('\n')

    const result = await assembleRefinedPlan({
      featureId: FEATURE_ID,
      runDir,
      finalPath: join(runDir, 'qa_plan_final.md'),
      baseline: mergeBaseline,
      decisionContext: DECISION_CONTEXT,
      clarificationProposals: [],
    })
    expect(result.plan).toContain('<P1> Existing scenario A')
    expect(result.plan).not.toContain('<P2> Existing scenario B')
    expect(result.plan).toContain('## Change-impact findings')
    expect(result.plan).toContain('## Automation suggestions')
    expect(result.auditSidecar.removed).toEqual([expect.objectContaining({
      removed_title: '<P2> Existing scenario B',
      disposition: 'merged-into',
    })])
  })

  it('rejects assembled output that duplicates a top-level section before preservation gates', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-lint-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [{ scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' }],
    }, null, 2))
    const duplicateBaseline = [
      '- Core Functional Flows',
      '    - Delivery',
      '        * <P1> Existing scenario A',
      '            - Verify delivery',
      '- Core Functional Flows',
    ].join('\n')

    await expect(assembleRefinedPlan({
      featureId: FEATURE_ID, runDir, finalPath: join(runDir, 'qa_plan_final.md'),
      baseline: duplicateBaseline, decisionContext: DECISION_CONTEXT,
      clarificationProposals: [],
    })).rejects.toThrow(/REFINE_VALIDATION_FAILED: Duplicate top-level section/)
  })

  it('assembled Library paired plan projects a sidecar digest matching planSha256(result.plan)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-auto-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [{
        scenario_title: '<P1> First-open consumption shows a stamp',
        disposition: 'no-change',
        reason: 'unchanged',
      }],
    }, null, 2))
    const libraryBaseline = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        - <P1> First-open consumption shows a stamp',
      '            - Applies to: Library-Report/consumption',
      '                - Open the catalog item the first time',
      '                    - The stamp is a valid timestamp',
    ].join('\n')

    const result = await assembleRefinedPlan({
      featureId: FEATURE_ID,
      runDir,
      finalPath: join(runDir, 'qa_plan_final.md'),
      baseline: libraryBaseline,
      decisionContext: DECISION_CONTEXT,
      clarificationProposals: [],
    })
    const sidecar = prepareAutomationRequirements({ featureId: FEATURE_ID, planText: result.plan })
    expect(sidecar.plan_sha256).toBe(planSha256(result.plan))
    expect(sidecar.requirements.map((row) => row.source.title))
      .toEqual(['First-open consumption shows a stamp'])
  })

  it('dispatches clarification analysis when candidate claims are missing and TEST_SPAWN_OUTPUT_MODE is unset', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-claims-spawn-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    savedEnv = { ...process.env }
    delete process.env.TEST_SPAWN_OUTPUT_MODE

    let signal
    try {
      await assembleRefinedPlan({
        featureId: FEATURE_ID, runDir, finalPath: join(runDir, 'qa_plan_final.md'),
        baseline: BASELINE_PLAN, decisionContext: DECISION_CONTEXT,
      })
    } catch (error) {
      signal = error
    }
    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
    const manifest = JSON.parse(readFileSync(signal.manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-clarification-analyzer')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(join(runDir, 'clarification', 'candidate_claims.json'))
  })

  it('fails closed under materialize when candidate claims are missing and there is no outstanding round', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-claims-missing-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    savedEnv = { ...process.env }
    process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'

    await expect(assembleRefinedPlan({
      featureId: FEATURE_ID, runDir, finalPath: join(runDir, 'qa_plan_final.md'),
      baseline: BASELINE_PLAN, decisionContext: DECISION_CONTEXT,
    })).rejects.toThrow(/candidate claims are missing.*fail closed/i)
  })

  it('runs the clarification gate after spine refresh and before dispositions', async () => {
    const source = readFileSync(new URL('../../lib/refine/assembleRefinedPlan.mjs', import.meta.url), 'utf8')
    expect(clarificationRunsBeforeDispositions(source)).toBe(true)

    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-assemble-gate-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(overlaySpine(['compose', 'consume'])))
    const prior = seedAuthorityTransaction(runDir, JSON.stringify(overlaySpine(['compose', 'consume'])))
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), '{}\n')
    const dispositionsPath = join(runDir, 'refine_dispositions.json')
    await expect(assembleRefinedPlan({
      featureId: FEATURE_ID,
      runDir,
      finalPath: join(runDir, 'qa_plan_final.md'),
      baseline: BASELINE_PLAN,
      decisionContext: DECISION_CONTEXT,
      clarificationProposals: [proposal({ proposed_closing_values: [] })],
    })).rejects.toMatchObject({ code: 9 })
    expect(existsSync(dispositionsPath)).toBe(false)
    expectAuthorityRestored(runDir, prior)
  })
})
