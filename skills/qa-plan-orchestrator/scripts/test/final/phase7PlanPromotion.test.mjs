// Direct unit coverage for promoteAndWriteFinalPlan and writeFinalizationCompanions
// (batch-9 Finding 1 — these two runPhase7 helpers had ZERO direct unit
// coverage: selectPromotionSource in this same module already has it via
// scripts/test/final/phase7Finalization.smoke.test.mjs and the Defect C
// regression test in scripts/test/runPhase.test.mjs, but the promote-write
// and companion-write halves were previously exercised only end-to-end
// through the runPhase7 CLI subprocess in
// scripts/test/capability/featureTypeResolutionPersist.test.mjs's "runPhase7
// wiring" test, whose own assertions target the parity-map/refine-evidence
// side effects, not these two functions' own behavior).
//
// These tests use real temp dirs and real leaf implementations throughout
// (buildFinalizationLineage, generateFinalPlanSummaryFromRunDir,
// emitObjectsManifest, writeXmindmarkCompanion) rather than mocks — the
// project convention for I/O-boundary integration tests. The plan fixture
// carries a "no additional fixtures required" Pre-Requisites section so
// emitObjectsManifest takes its documented no-agent early-return path,
// keeping the whole test deterministic and offline.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promoteAndWriteFinalPlan, writeFinalizationCompanions } from '../../lib/final/phase7PlanPromotion.mjs'
import { riskVectorSemanticId } from '../../lib/risk/semanticId.mjs'
import { validateExecutionContract } from '../../lib/execution/executionContractSchema.mjs'

const FEATURE_ID = 'BCIN-9001'
const PLAN_BODY = [
  '# LLM-generated title (must be stripped)',
  '',
  'Feature QA Plan',
  '- EndToEnd',
  '    * <P1> scenario one',
  '',
  '## Pre-Requisites',
  '',
  'No additional fixtures required.',
  '',
].join('\n')

function makeRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'phase7-plan-promotion-'))
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  return runDir
}

function baseState() {
  return {
    task: { latest_draft_path: null },
    run: {},
  }
}

describe('promoteAndWriteFinalPlan', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('copies the source draft to qa_plan_final.md, strips the leading H1, and prepends the deterministic header', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    const state = baseState()

    const result = await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(result.sourcePath).toBe(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'))
    expect(result.finalPath).toBe(join(runDir, 'qa_plan_final.md'))
    expect(typeof result.archiveTimestamp).toBe('string')
    expect(existsSync(result.finalPath)).toBe(true)

    const written = readFileSync(result.finalPath, 'utf8')
    expect(written).not.toContain('LLM-generated title (must be stripped)')
    expect(written).toContain(`| Feature ID | ${FEATURE_ID} |`)
    expect(written).toContain('Feature QA Plan')
  })

  it('sets state.run.finalized_at as a side effect (consumed by the header it just wrote)', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    const state = baseState()
    expect(state.run.finalized_at).toBeUndefined()

    await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(state.run.finalized_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    const written = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    expect(written).toContain(`| Plan Generated | ${state.run.finalized_at} |`)
  })

  it('archives a pre-existing qa_plan_final.md under a timestamped name instead of silently overwriting it', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    writeFileSync(join(runDir, 'qa_plan_final.md'), '# stale prior final plan\n')
    const state = baseState()

    const result = await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    const archivedPath = join(runDir, `qa_plan_final_${result.archiveTimestamp}.md`)
    expect(existsSync(archivedPath)).toBe(true)
    expect(readFileSync(archivedPath, 'utf8')).toBe('# stale prior final plan\n')
    // The new final plan is the FRESH promotion, not the stale one.
    expect(readFileSync(result.finalPath, 'utf8')).toContain('Feature QA Plan')
  })

  it('injects the capability pending-review notice into the written plan when pendingReview is set', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    const state = baseState()
    const pendingReview = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }

    const result = await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview })

    const written = readFileSync(result.finalPath, 'utf8')
    expect(written).toContain(pendingReview.slug)
  })

  it('prefers task.latest_draft_path over a phase-scan when it resolves to an existing file', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '# newer phase, must be ignored\n')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), PLAN_BODY)
    const state = { task: { latest_draft_path: 'drafts/qa_plan_phase4b_r1.md' }, run: {} }

    const result = await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })

    expect(result.sourcePath).toBe(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))
    expect(readFileSync(result.finalPath, 'utf8')).toContain('Feature QA Plan')
  })
})

describe('writeFinalizationCompanions', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  async function promoteThenWriteCompanions(pendingReview = null) {
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    const state = baseState()
    const promoted = await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview })
    const companions = await writeFinalizationCompanions({ featureId: FEATURE_ID, runDir, pendingReview, ...promoted })
    return { promoted, companions }
  }

  it('writes the finalization record with the source path and "none" lineage sections when no supporting/research artifacts exist', async () => {
    runDir = makeRunDir()
    const { promoted } = await promoteThenWriteCompanions()

    const recordPath = join(runDir, 'context', `finalization_record_${FEATURE_ID}.md`)
    expect(existsSync(recordPath)).toBe(true)
    const record = readFileSync(recordPath, 'utf8')
    expect(record).toContain(`- Source: ${promoted.sourcePath}`)
    expect(record).toContain('## Supporting Context Lineage\n- none')
    expect(record).toContain('## Deep Research Lineage\n- none')
  })

  it('lists the real supporting-issue and deep-research artifacts in the lineage sections when present', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'context', `supporting_issue_summary_${FEATURE_ID}.md`), '# supporting\n')
    writeFileSync(join(runDir, 'context', `deep_research_synthesis_report_editor_${FEATURE_ID}.md`), '# research\n')

    await promoteThenWriteCompanions()

    const record = readFileSync(join(runDir, 'context', `finalization_record_${FEATURE_ID}.md`), 'utf8')
    expect(record).toContain(`context/supporting_issue_summary_${FEATURE_ID}.md`)
    expect(record).toContain(`context/deep_research_synthesis_report_editor_${FEATURE_ID}.md`)
  })

  it('writes the final plan summary via generateFinalPlanSummaryFromRunDir', async () => {
    runDir = makeRunDir()
    await promoteThenWriteCompanions()

    const summaryPath = join(runDir, 'context', `final_plan_summary_${FEATURE_ID}.md`)
    expect(existsSync(summaryPath)).toBe(true)
    expect(readFileSync(summaryPath, 'utf8')).toContain(FEATURE_ID)
  })

  it('skips objects_to_create.json (with a stated reason) when the plan declares no additional fixtures required', async () => {
    runDir = makeRunDir()
    await promoteThenWriteCompanions()

    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false)
  })

  it('writes the XMindMark companion and reports it in the returned result', async () => {
    runDir = makeRunDir()
    const { companions } = await promoteThenWriteCompanions()

    expect(companions.xmindmarkWritten).toBe(true)
    expect(companions.xmindmarkPath).toBe(join(runDir, 'qa_plan_final.xmindmark'))
    expect(existsSync(companions.xmindmarkPath)).toBe(true)
    const record = readFileSync(join(runDir, 'context', `finalization_record_${FEATURE_ID}.md`), 'utf8')
    expect(record).toContain('## XMindMark companion')
  })
})

// --- Task 6: qa_execution_contract.json emission + Phase-7 refusal rules ----
// Handoff obligations: (1) refuse promotion when Jira names implementation
// changes and GitHub evidence is `unavailable` (Task 2's
// isFinalizationBlockedByGithubEvidence, read from the run's
// context/evidence_state_<KEY>.json); (2) run the priority-aware
// value-equivalence check with the run's frozen evidence inventory (the same
// gate machinery postValidatePhase5a uses). Legacy runs (no risk_vectors[])
// skip contract emission entirely and promote as before.
describe('promoteAndWriteFinalPlan — execution contract sidecar', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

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
    '            - From Common Setup CS-su-p2-3',
    '            - Toggle the hierarchical checkbox and apply',
    '                - Grid rows re-sort by the saved definition',
    '',
    '## Pre-Requisites',
    '',
    'No additional fixtures required.',
    '',
  ].join('\n')

  function makeRiskRunDir({ planBody = RISK_PLAN_BODY } = {}) {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), planBody)
    writeFileSync(join(runDir, 'context', `coverage_ledger_${FEATURE_ID}.json`), JSON.stringify({
      risk_vectors: [{ ...RISK, id: riskId, display_id: 'RISK-1' }],
      coordinate_universe: { supported: ['Library-Report'], evidence_named: ['Library-Report'] },
    }))
    return runDir
  }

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

  const promote = () => promoteAndWriteFinalPlan({
    featureId: FEATURE_ID,
    runDir,
    state: baseState(),
    pendingReview: null,
    classifyFn: classifyFormB,
  })

  it('legacy-inert: a run without risk machinery promotes as before and writes NO sidecar', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    await promote()
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  it('emits a valid sidecar next to qa_plan_final.md with the sha-256 of the final plan bytes', async () => {
    makeRiskRunDir()
    await promote()

    const sidecarPath = join(runDir, 'qa_execution_contract.json')
    expect(existsSync(sidecarPath)).toBe(true)
    const contract = JSON.parse(readFileSync(sidecarPath, 'utf8'))
    expect(contract.execution_contract_schema_version).toBe(3)
    expect(contract.browser_coverage_contract_version).toBe(3)
    expect(contract.feature_id).toBe(FEATURE_ID)
    const finalBytes = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    expect(contract.plan_sha256).toBe(createHash('sha256').update(finalBytes).digest('hex'))
    expect(validateExecutionContract(contract)).toEqual({ ok: true, failures: [] })
    expect(contract.campaigns).toHaveLength(1)
    expect(contract.campaigns[0].risk_refs).toEqual([riskId])
    expect(contract.campaigns[0].master.surface).toBe('Library-Report')
    expect(contract.campaigns[0].reset_strategy).toEqual({ kind: 'restore_fixture', evidence_ref: 'setup/CS-su-p2-3' })
    expect(contract.campaigns[0].canaries).toEqual([
      { surface: 'Library-Dashboard', mode: 'consumption', kind: 'mandatory', unlock_when: 'master_pass' },
    ])
    // The Form-B plan (no fixtures required) is the ONLY state that licenses
    // none_required — see Fix round 1 / Finding 1(b).
    expect(contract.campaigns[0].fixture_binding).toBe('none_required')
  })

  it('keeps Out of Scope stubs in the final plan but excludes them from execution campaigns', async () => {
    const planBody = [
      RISK_PLAN_BODY.trimEnd(),
      '- Out of Scope / Assumptions',
      '    - Evidence gaps',
      '        - <P3> Recoverable delivery recovery remains unconfirmed',
      '            - No approved recovery oracle was captured, so this is not an executable scenario.',
      '',
    ].join('\n')
    makeRiskRunDir({ planBody })

    await promote()

    const finalPlan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    const contract = JSON.parse(readFileSync(join(runDir, 'qa_execution_contract.json'), 'utf8'))
    expect(finalPlan).toContain('Recoverable delivery recovery remains unconfirmed')
    expect(contract.campaigns).toHaveLength(1)
    expect(contract.campaigns[0].scenario_titles).toEqual(['Toggle hierarchical sort and apply'])
  })

  // --- Fix round 1 / Finding 1(a): the primary first-run path binds real
  // fixtures instead of shipping fixture: null + empty probes. RISK_PLAN_BODY_FORM_A
  // carries a real Pre-Requisites fixture (Form A) matching the P0 scenario's
  // title; a fake classifyFn stands in for the qa-dep-classifier agent dispatch
  // (never available offline) and writes objects_to_create.json synchronously,
  // exactly like a resumed/idempotent real dispatch would.
  const RISK_PLAN_BODY_FORM_A = [
    `${FEATURE_ID} Advanced Sort QA Plan`,
    '- Core Functional Flows',
    '    - Hierarchical sorting',
    '        - <P0> Toggle hierarchical sort and apply',
    '            - Applies to: Library-Report/authoring; Library-Dashboard/consumption',
    `            - Risk refs: ${riskId}`,
    '            - From Common Setup CS-su-p2-3',
    '            - Toggle the hierarchical checkbox and apply',
    '                - Grid rows re-sort by the saved definition',
    '',
    '## Pre-Requisites',
    '',
    '### Test Reports',
    '| Fixture Name | Shape Description | Purpose |',
    '| --- | --- | --- |',
    '| RPT_ADV_SORT | grid with a saved hierarchical sort | baseline for the sort scenario |',
    '',
  ].join('\n')

  const fakeClassifier = (fixtureName, scenarioTitle) => async ({ outputPath }) => {
    writeFileSync(outputPath, JSON.stringify({
      standalone_files: [],
      strategy_objects: [{ name: fixtureName, kind: 'strategy_object', scenarios: [scenarioTitle], created: false, env_info: {} }],
    }))
    return { written: true }
  }

  it('Finding 1(a): binds real fixtures on the primary first-run path (Form-A plan) — non-null fixture + non-empty probes', async () => {
    makeRiskRunDir({ planBody: RISK_PLAN_BODY_FORM_A })
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state: baseState(), pendingReview: null,
      classifyFn: fakeClassifier('RPT_ADV_SORT', 'Toggle hierarchical sort and apply'),
    })

    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(true)
    const contract = JSON.parse(readFileSync(join(runDir, 'qa_execution_contract.json'), 'utf8'))
    expect(validateExecutionContract(contract)).toEqual({ ok: true, failures: [] })
    expect(contract.campaigns[0].fixture).toBe('RPT_ADV_SORT')
    expect(contract.campaigns[0].fixture_binding).toBe('bound')
    expect(contract.knowledge_feedback.length).toBeGreaterThan(0)
    expect(contract.knowledge_feedback[0].fixture).toBe('RPT_ADV_SORT')
  })

  it('binds a P0 scenario through a typed environment prerequisite without reclassifying it as a strategy object', async () => {
    makeRiskRunDir({ planBody: RISK_PLAN_BODY_FORM_A })
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state: baseState(), pendingReview: null,
      classifyFn: async ({ outputPath }) => {
        writeFileSync(outputPath, JSON.stringify({
          standalone_files: [],
          strategy_objects: [],
          environment_prerequisites: [{
            name: 'AUTH_Editor', kind: 'account', scenarios: ['Toggle hierarchical sort and apply'],
          }],
        }))
        return { written: true }
      },
    })

    const manifest = JSON.parse(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8'))
    const contract = JSON.parse(readFileSync(join(runDir, 'qa_execution_contract.json'), 'utf8'))
    expect(manifest.strategy_objects).toEqual([])
    expect(manifest.environment_prerequisites[0].kind).toBe('account')
    expect(contract.campaigns[0].dependency_binding).toEqual(expect.objectContaining({
      status: 'bound',
      prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
    }))
  })

  it('classifies Form-B typed dependencies without turning them into object fixtures', async () => {
    makeRiskRunDir()
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state: baseState(), pendingReview: null,
      classifyFn: async ({ outputPath }) => {
        writeFileSync(outputPath, JSON.stringify({
          standalone_files: [],
          strategy_objects: [],
          environment_prerequisites: [{
            name: 'AUTH_Editor', kind: 'account', scenarios: ['Toggle hierarchical sort and apply'],
          }],
          scenario_dependencies: [{
            scenario: 'Toggle hierarchical sort and apply', status: 'bound',
            prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
          }],
        }))
        return { written: true }
      },
    })

    const contract = JSON.parse(readFileSync(join(runDir, 'qa_execution_contract.json'), 'utf8'))
    expect(contract.campaigns[0].fixture_binding).toBe('none_required')
    expect(contract.campaigns[0].dependency_binding).toEqual(expect.objectContaining({
      status: 'bound',
      prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
    }))
  })

  it('refuses Form-B promotion when dependency classification reports no output', async () => {
    makeRiskRunDir()
    await expect(promoteAndWriteFinalPlan({
      featureId: FEATURE_ID,
      runDir,
      state: baseState(),
      pendingReview: null,
      classifyFn: async () => ({ written: false, error: 'classifier unavailable' }),
    })).rejects.toThrow(/unbound.*P0\/P1/i)

    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  it('refuses Form-B promotion when classifier output is malformed', async () => {
    makeRiskRunDir()
    await expect(promoteAndWriteFinalPlan({
      featureId: FEATURE_ID,
      runDir,
      state: baseState(),
      pendingReview: null,
      classifyFn: async ({ outputPath }) => {
        writeFileSync(outputPath, 'not json')
        return { written: true }
      },
    })).rejects.toThrow(/not parsable JSON/i)

    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  it('refuses promotion when a missing Pre-Requisites section leaves a stale manifest behind', async () => {
    makeRiskRunDir({ planBody: RISK_PLAN_BODY.replace(/\n## Pre-Requisites[\s\S]*$/, '\n') })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [],
      environment_prerequisites: [{
        name: 'AUTH_Editor', kind: 'account', scenarios: ['Toggle hierarchical sort and apply'],
      }],
      scenario_dependencies: [{
        scenario: 'Toggle hierarchical sort and apply', status: 'bound',
        prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
      }],
    }))

    await expect(promote()).rejects.toThrow(/unbound.*P0\/P1/i)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
  })

  it('refuses Form-B promotion for conflicting duplicate dependency dispositions', async () => {
    makeRiskRunDir()
    await expect(promoteAndWriteFinalPlan({
      featureId: FEATURE_ID,
      runDir,
      state: baseState(),
      pendingReview: null,
      classifyFn: async ({ outputPath }) => {
        writeFileSync(outputPath, JSON.stringify({
          standalone_files: [],
          strategy_objects: [],
          environment_prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
          scenario_dependencies: [
            {
              scenario: 'Toggle hierarchical sort and apply', status: 'bound',
              prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
            },
            { scenario: 'Toggle hierarchical sort and apply', status: 'none_required', prerequisites: [] },
          ],
        }))
        return { written: true }
      },
    })).rejects.toThrow(/unbound.*P0\/P1/i)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
  })

  it('ignores an erroneous strategy-object row emitted for Form B', async () => {
    makeRiskRunDir()
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID,
      runDir,
      state: baseState(),
      pendingReview: null,
      classifyFn: async ({ outputPath }) => {
        writeFileSync(outputPath, JSON.stringify({
          standalone_files: [],
          strategy_objects: [{
            name: 'RPT_STALE', kind: 'strategy_object',
            scenarios: ['Toggle hierarchical sort and apply'],
          }],
          environment_prerequisites: [],
          scenario_dependencies: [{
            scenario: 'Toggle hierarchical sort and apply', status: 'none_required', prerequisites: [],
          }],
        }))
        return { written: true }
      },
    })

    const contract = JSON.parse(readFileSync(join(runDir, 'qa_execution_contract.json'), 'utf8'))
    expect(contract.campaigns[0].fixture).toBeNull()
    expect(contract.campaigns[0].fixture_binding).toBe('none_required')
    expect(contract.knowledge_feedback).toEqual([])
  })

  it('accepts an explicit per-scenario none_required disposition in a Form-A plan', async () => {
    makeRiskRunDir({ planBody: RISK_PLAN_BODY_FORM_A })
    await promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state: baseState(), pendingReview: null,
      classifyFn: async ({ outputPath }) => {
        writeFileSync(outputPath, JSON.stringify({
          standalone_files: [],
          strategy_objects: [],
          environment_prerequisites: [],
          scenario_dependencies: [{
            scenario: 'Toggle hierarchical sort and apply', status: 'none_required', prerequisites: [],
          }],
        }))
        return { written: true }
      },
    })

    const contract = JSON.parse(readFileSync(join(runDir, 'qa_execution_contract.json'), 'utf8'))
    expect(contract.campaigns[0].dependency_binding).toEqual({
      status: 'none_required',
      prerequisites: [],
      reason: 'every scenario explicitly requires no prerequisites',
    })
  })

  it('Finding 1(b): refuses promotion when a P0 campaign fixture is declared plan-wide but never resolved (unbound)', async () => {
    makeRiskRunDir({ planBody: RISK_PLAN_BODY_FORM_A })
    await expect(promoteAndWriteFinalPlan({
      featureId: FEATURE_ID, runDir, state: baseState(), pendingReview: null,
      // The classifier names a fixture for a DIFFERENT scenario — this campaign's
      // fixture never resolves, so fixture_binding stays "unbound" on a P0 campaign.
      classifyFn: fakeClassifier('RPT_UNRELATED', 'Some other scenario'),
    })).rejects.toThrow(/unbound.*P0\/P1/)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  // --- Fix round 1 / Finding 3: a zero-scenario risk-machinery run must
  // refuse promotion rather than ship a schema-valid empty sidecar.
  it('Finding 3: refuses promotion for a zero-scenario risk-machinery run (likely parse drift), nothing written', async () => {
    makeRiskRunDir({
      planBody: [
        `${FEATURE_ID} Advanced Sort QA Plan`,
        '',
        '## Pre-Requisites',
        '',
        'No additional fixtures required.',
        '',
      ].join('\n'),
    })
    await expect(promote()).rejects.toThrow(/campaigns\[\] is empty.*parse drift/i)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  it('HANDOFF 1: refuses promotion when Jira names implementation changes and GitHub evidence is unavailable', async () => {
    makeRiskRunDir()
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`),
      '# Jira\n\nImplementation PR: https://github.com/org/repo/pull/1234\n')
    writeFileSync(join(runDir, 'context', `evidence_state_${FEATURE_ID}.json`), JSON.stringify({
      feature_id: FEATURE_ID,
      sources: { github: { status: 'unavailable', failure_reason: 'fetch_error: 401' } },
    }))

    await expect(promote()).rejects.toThrow(/GitHub evidence.*unavailable/i)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  it('HANDOFF 1 counter-case: legitimately empty GitHub evidence does NOT refuse promotion', async () => {
    makeRiskRunDir()
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`),
      '# Jira\n\nImplementation PR: https://github.com/org/repo/pull/1234\n')
    writeFileSync(join(runDir, 'context', `evidence_state_${FEATURE_ID}.json`), JSON.stringify({
      feature_id: FEATURE_ID,
      sources: { github: { status: 'legitimately_empty' } },
    }))
    await promote()
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(true)
  })

  it('HANDOFF 2: refuses promotion when a P0/P1 collapse does not resolve against the frozen evidence inventory', async () => {
    makeRiskRunDir()
    writeFileSync(join(runDir, 'context', `github_traceability_${FEATURE_ID}.md`),
      '## Change Impact Inventory\n\n| change_id | files |\n| --- | --- |\n| CHG-7 | comparator.ts |\n')
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      dimensions: [{
        id: 'metric-data-type',
        priority: 'P1',
        values: [
          { value: 'Integer', class_id: 'numeric', role: 'representative', authorable: true, equivalence_status: 'verified', observability: { status: 'verified', oracle_kind: 'order_delta', required_probe: 'distinct_values', threshold: 2, preflight_evidence_ref: 'fixture-probe/CHK-12' } },
          { value: 'Long', class_id: 'numeric', role: 'collapsed', collapsed_into: 'Integer', covered_by_class: 'numeric', equivalence_status: 'verified', evidence_ids: ['CHG-404'], collapse_supports: 'shared-path' },
        ],
      }],
    }))

    await expect(promote()).rejects.toThrow(/frozen evidence inventory/)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    expect(existsSync(join(runDir, 'qa_execution_contract.json'))).toBe(false)
  })

  it('refuses promotion when a campaign has zero executable checks (empty actions/oracles)', async () => {
    makeRiskRunDir({
      planBody: [
        `${FEATURE_ID} Advanced Sort QA Plan`,
        '- Core Functional Flows',
        '    - Hierarchical sorting',
        '        - <P0> Toggle hierarchical sort and apply',
        '            - Applies to: Library-Report/authoring',
        `            - Risk refs: ${riskId}`,
        '            - Toggle the hierarchical checkbox and apply',
        '',
      ].join('\n'),
    })
    await expect(promote()).rejects.toThrow(/zero checks/)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
  })

  it('a present but INVALID sidecar is a hard error, never a legacy fallback', async () => {
    makeRiskRunDir()
    writeFileSync(join(runDir, 'qa_execution_contract.json'), JSON.stringify({ execution_contract_schema_version: 99 }))
    await expect(promote()).rejects.toThrow(/invalid/i)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
  })

  it('a sidecar on a run WITHOUT risk machinery is a hard error (stale, would fail closed downstream)', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PLAN_BODY)
    writeFileSync(join(runDir, 'qa_execution_contract.json'), JSON.stringify({ execution_contract_schema_version: 99 }))
    await expect(promote()).rejects.toThrow(/invalid|risk machinery/i)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
  })
})

// BCIN-8194 backtest fix 3 — the phase-7 objects-manifest livelock, reproduced
// at the level it actually bit. writeFinalizationCompanions handed
// qa_plan_final.md to emitObjectsManifest as the staleness comparand, but
// promoteAndWriteFinalPlan had just rewritten that file (and normalizeManifestFile
// rewrites the manifest just before it) — so an already-correct manifest read as
// stale on EVERY pass, was deleted, and the classifier re-dispatched forever.
// Reproduced on three consecutive passes in the backtest; three passes here.
const FORM_A_PLAN_BODY = [
  '# LLM-generated title (must be stripped)',
  '',
  'Feature QA Plan',
  '- EndToEnd',
  '    * <P1> scenario one',
  '',
  '## Pre-Requisites',
  '',
  '### Test Reports',
  '| Fixture Name | Shape Description | Purpose |',
  '| --- | --- | --- |',
  '| RPT_X | grid | baseline |',
  '',
].join('\n')

describe('writeFinalizationCompanions — objects manifest survives repeated passes (BCIN-8194)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  async function onePass() {
    const state = baseState()
    const promoted = await promoteAndWriteFinalPlan({ featureId: FEATURE_ID, runDir, state, pendingReview: null })
    return writeFinalizationCompanions({ featureId: FEATURE_ID, runDir, pendingReview: null, ...promoted })
  }

  it('reuses an existing manifest across three consecutive passes instead of re-dispatching the classifier', async () => {
    runDir = makeRunDir()
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), FORM_A_PLAN_BODY)
    const objectsPath = join(runDir, 'objects_to_create.json')
    writeFileSync(objectsPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X', kind: 'strategy_object', created: false, env_info: {}, scenarios: [] }] }, null, 2))

    for (const pass of [1, 2, 3]) {
      await expect(onePass(), `pass ${pass} must not re-dispatch the classifier`).resolves.toBeTruthy()
      expect(existsSync(objectsPath), `pass ${pass} must leave objects_to_create.json on disk`).toBe(true)
      expect(JSON.parse(readFileSync(objectsPath, 'utf8')).strategy_objects[0].name).toBe('RPT_X')
    }
  })
})
