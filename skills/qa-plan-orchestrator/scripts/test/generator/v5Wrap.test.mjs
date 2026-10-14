import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { runPhaseV5Generate } from '../../lib/generator/runPhaseV5Generate.mjs'
import { buildOutlineMarkdown } from '../../lib/outline/outlineMarkdown.mjs'
import { cleanProposal } from '../outline/fixtures.mjs'
import { lensIds } from '../../../benchmarks/dynamic-template-v5/test/fixtures.mjs'
import {
  LIBRARY_REPORT_MATRIX,
  pr1655Row,
  traceabilityTable,
} from '../changeImpact/fixtures/traceabilityTable.mjs'

const dirs = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-v5-wrap-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

const LAYERS = [
  'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks',
  'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience',
  'Out of Scope / Assumptions', 'Platform', 'Upgrade', 'UI Responsive', 'Pendo',
]

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function writeJson(path, value) {
  write(path, `${JSON.stringify(value, null, 2)}\n`)
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function liveBrief(featureId, families) {
  return {
    schema_version: '1.0.0',
    feature_id: featureId,
    source_families: families.map((id) => ({ id, disposition: 'used', source_refs: [`${id}:artifact`] })),
    risks: [{
      id: 'RISK-001', priority: 'P0', statement: 'Delivery integrity risk.',
      source_refs: ['jira:AC2'], surfaces: ['Library'], lens_ids: ['bounded-recovery'],
    }],
    lens_dispositions: lensIds.map((lens_id) => ({
      lens_id, status: 'covered', reason: 'Evidence-backed.', source_refs: ['jira:AC2'],
    })),
  }
}

function livePlan(featureId, templateSha, families) {
  return [
    `Feature QA Plan (${featureId})`,
    `<!-- template_sha256: ${templateSha} -->`,
    '## Pre-Requisites',
    '> No additional fixtures required — existing objects are sufficient.',
    '## Coverage Draft',
    ...LAYERS.flatMap((layer, index) => [
      `- ${layer}`,
      '    - Coverage disposition',
      `        * <P2> ${index === 0 ? 'Snapshot happy path' : `${layer} disposition`}`,
      ...(layer === 'Out of Scope / Assumptions'
        ? ['            - Not an executable scenario: this coverage layer is deferred.']
        : [
          '            - Open the saved Library report and select Snapshot delivery.',
          '                - The subscription editor displays Snapshot as the selected delivery type.',
        ]),
      `            <!-- RISK-001; lens:${lensIds[index % lensIds.length]}; source:jira:AC2 -->`,
    ]),
    '## Coverage Lens Dispositions',
    '| lens_id | status | scenario_or_exclusion | reason | source_refs |',
    '|---|---|---|---|---|',
    ...lensIds.map((id) => `| ${id} | covered | ${id} disposition | evidence-backed | jira:AC2 |`),
    '## Source Traceability Audit',
    '| source_family | disposition | scenario_or_exclusion_refs |',
    '|---|---|---|',
    ...families.map((id) => `| ${id} | used | Snapshot happy path |`),
    '## Journey Synthesis Table',
    '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
    '|---|---|---|---|---|---|',
    '| Snapshot delivery | Snapshot happy path | — | — | jira:AC2 | source-backed N/A |',
  ].join('\n')
}

function listTree(root) {
  const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [relative(root, path)]
  })
  return walk(root).sort()
}

function productionRunDir(featureId) {
  const workspace = tempDir()
  const runDir = join(workspace, 'output', 'qa-plan-orchestrator', featureId, 'runs', 'r1')
  write(join(runDir, 'context', `jira_issue_${featureId}.md`), 'jira evidence\n')
  write(join(runDir, 'context', `github_diff_${featureId}.md`), 'github evidence\n')
  writeJson(join(runDir, 'task.json'), {
    feature_id: featureId,
    generator: 'simplified',
    requested_source_families: ['jira', 'github'],
    run_key: 'prod-run-key',
    current_phase: 'phase_2_5_coverage_spine',
    seed_confluence_url: null,
    seed_figma_url: null,
    provided_figma_frames_manifest: null,
  })
  writeJson(join(runDir, 'run.json'), { run_key: 'prod-run-key', generator: 'simplified' })
  return { workspace, runDir }
}

async function catchSpawn(fn) {
  try {
    await fn()
    throw new Error('expected OrchestratorSpawnSignal')
  } catch (error) {
    if (!(error instanceof OrchestratorSpawnSignal)) throw error
    return error
  }
}

describe('runPhaseV5Generate live wrap', () => {
  it('dispatches one production spawn per resume, writes the production runDir, and aliases the draft', async () => {
    const featureId = 'WRAP-1'
    const families = ['jira', 'github']
    const { workspace, runDir } = productionRunDir(featureId)

    const analyzeSignal = await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    const analyzeManifest = readJson(analyzeSignal.manifestPath)
    expect(analyzeManifest.requests).toHaveLength(1)
    expect(analyzeManifest.requests[0].dispatch.args).toMatchObject({
      task: expect.stringContaining('Analyze WRAP-1'),
      output_file: join(runDir, 'coverage_brief.json'),
      dispatch_receipt_path: `${join(runDir, 'coverage_brief.json')}.dispatch-receipt.json`,
    })

    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()
    const afterAnalyze = readJson(join(runDir, 'task.json'))
    expect(afterAnalyze.current_phase).toBe('phase_v5_analyze')
    expect(afterAnalyze.pending_action).toBeNull()
    expect(afterAnalyze.dynamic_state.calls.map(({ action }) => action)).toEqual(['analyze'])
    expect(existsSync(join(runDir, 'draft.prompt.md'))).toBe(false)

    const draftSignal = await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    const draftManifest = readJson(draftSignal.manifestPath)
    expect(draftManifest.requests[0].dispatch.args.output_file).toBe(join(runDir, 'qa_plan_final.md'))
    expect(draftManifest.requests[0].dispatch.args.dispatch_receipt_path).toBe(
      `${join(runDir, 'qa_plan_final.md')}.dispatch-receipt.json`,
    )
    expect(draftManifest.requests[0].dispatch.args.task).toContain('Change-impact mint brief')
    expect(readFileSync(join(runDir, 'change_impact_mint_brief.md'), 'utf8')).toContain(
      'No Change-impact findings minted from generator-visible GitHub',
    )

    const templateSha = createHash('sha256').update(readFileSync(join(runDir, 'qa-plan-coverage-boilerplate.md'))).digest('hex')
    write(join(runDir, 'qa_plan_final.md'), livePlan(featureId, templateSha, families))
    await expect(runPhaseV5Generate('phase_v5_draft', featureId, runDir)).resolves.toBeUndefined()

    const task = readJson(join(runDir, 'task.json'))
    expect(task.generator).toBe('simplified')
    expect(task.requested_source_families).toEqual(['jira', 'github'])
    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase4b_r1.md')
    expect(task.latest_draft_phase).toBe('phase4b')
    expect(existsSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))).toBe(true)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    const aliased = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), 'utf8')
    expect(aliased).toContain('## Change-impact findings')
    expect(aliased).toContain('No Change-impact findings minted')
    expect(aliased.indexOf('## Change-impact findings')).toBeLessThan(aliased.indexOf('## Journey Synthesis Table'))
    expect(aliased.indexOf('## Journey Synthesis Table')).toBeLessThan(aliased.indexOf('## Automation suggestions'))
    expect(aliased).toContain('### Unit-coverage suggestions')
    expect(aliased).toContain('### E2e-coverage suggestions')
    expect(aliased).toContain('No unit-coverage suggestions')
    expect(aliased).toContain('No e2e-coverage suggestions')
    expect(existsSync(join(workspace, 'output', 'qa-plan-orchestrator-dynamic-template-v5'))).toBe(false)

    await expect(runPhaseV5Generate('phase_v5_review', featureId, runDir)).resolves.toBeUndefined()
    await expect(runPhaseV5Generate('phase_v5_refactor', featureId, runDir)).resolves.toBeUndefined()
    expect(existsSync(join(runDir, 'review.prompt.md'))).toBe(false)
    expect(existsSync(join(runDir, 'refactor.prompt.md'))).toBe(false)

    process.stdout.write(`STAGE3_WRAP_RUNDIR=${runDir}\n`)
    process.stdout.write(`STAGE3_WRAP_TREE=\n${listTree(runDir).join('\n')}\n`)
  })

  it('dispatches a production review envelope when the draft has blocking_gaps', async () => {
    const featureId = 'WRAP-GAPS'
    const families = ['jira', 'github']
    const { workspace, runDir } = productionRunDir(featureId)

    await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()

    await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    const templateSha = createHash('sha256')
      .update(readFileSync(join(runDir, 'qa-plan-coverage-boilerplate.md')))
      .digest('hex')
    write(
      join(runDir, 'qa_plan_final.md'),
      livePlan(featureId, templateSha, families).replace('## Pre-Requisites', '## Setup'),
    )
    await expect(runPhaseV5Generate('phase_v5_draft', featureId, runDir)).resolves.toBeUndefined()
    expect(readJson(join(runDir, 'task.json')).dynamic_state.validation.blocking_gaps)
      .toContain('missing ## Pre-Requisites')
    expect(readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')).toContain('## Change-impact findings')

    const reviewSignal = await catchSpawn(() => runPhaseV5Generate('phase_v5_review', featureId, runDir))
    const reviewManifest = readJson(reviewSignal.manifestPath)
    const reviewPath = join(runDir, 'review_findings.md')
    expect(reviewManifest.requests).toHaveLength(1)
    expect(reviewManifest.requests[0].dispatch.args).toMatchObject({
      task: expect.stringMatching(/Review the WRAP-GAPS candidate|review_findings\.md/),
      output_file: reviewPath,
      dispatch_receipt_path: `${reviewPath}.dispatch-receipt.json`,
    })
    expect(existsSync(join(workspace, 'output', 'qa-plan-orchestrator-dynamic-template-v5'))).toBe(false)
  })

  it('inserts a Change-impact findings table from fixture traceability rows', async () => {
    const featureId = 'WRAP-CIF'
    const families = ['jira', 'github']
    const { runDir } = productionRunDir(featureId)
    write(join(runDir, 'context', `github_traceability_${featureId}.md`), traceabilityTable([pr1655Row()]))
    writeJson(join(runDir, 'coverage_spine.json'), { platform_matrix: LIBRARY_REPORT_MATRIX })

    await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()

    const draftSignal = await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    const draftManifest = readJson(draftSignal.manifestPath)
    expect(draftManifest.requests[0].dispatch.args.task).toContain('Library-Report/authoring')
    expect(readFileSync(join(runDir, 'change_impact_mint_brief.md'), 'utf8')).toContain('named-coordinate-drop')

    const templateSha = createHash('sha256')
      .update(readFileSync(join(runDir, 'qa-plan-coverage-boilerplate.md')))
      .digest('hex')
    write(join(runDir, 'qa_plan_final.md'), livePlan(featureId, templateSha, families))
    await expect(runPhaseV5Generate('phase_v5_draft', featureId, runDir)).resolves.toBeUndefined()

    const plan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    expect(plan).toContain('## Change-impact findings')
    expect(plan).toContain('| change_id | kind | subject | mint | state | status | covers | reason |')
    expect(plan).toContain('Library-Report/authoring')
    expect(plan.indexOf('## Source Traceability Audit')).toBeLessThan(plan.indexOf('## Change-impact findings'))
    expect(plan.indexOf('## Change-impact findings')).toBeLessThan(plan.indexOf('## Journey Synthesis Table'))
    const recordedValidation = readJson(join(runDir, 'plan_validation.json'))
    expect(JSON.stringify(recordedValidation)).not.toMatch(/Change-impact/)
    expect(JSON.stringify(recordedValidation)).not.toMatch(/Automation/)
    expect(plan.indexOf('## Journey Synthesis Table')).toBeLessThan(plan.indexOf('## Automation suggestions'))
    expect(plan).toContain('### Unit-coverage suggestions')
    expect(plan).toContain('### E2e-coverage suggestions')
    expect(readJson(join(runDir, 'task.json')).dynamic_state.validation.blocking_gaps.some(
      (gap) => gap.includes('merged unmet Change-impact finding'),
    )).toBe(true)
  })

  it('inserts unit and e2e suggestion tables from a patch plus github_diff narrative', async () => {
    const featureId = 'WRAP-AUTO'
    const families = ['jira', 'github']
    const { runDir } = productionRunDir(featureId)
    write(join(runDir, 'context', `github_traceability_${featureId}.md`), traceabilityTable([pr1655Row()]))
    writeJson(join(runDir, 'coverage_spine.json'), { platform_matrix: LIBRARY_REPORT_MATRIX })
    write(join(runDir, 'context', `github_diff_${featureId}.md`), [
      `## PR-1655`,
      '',
      '- Repository: mstr-modules/react-report-editor',
      '- URL: https://github.com/mstr-modules/react-report-editor/pull/1655',
    ].join('\n'))
    write(join(runDir, 'context', `github_raw_diff_${featureId}`, 'PR-1655.patch'), [
      'diff --git a/production/src/store/doc-view-slice/doc-view-slice.ts b/production/src/store/doc-view-slice/doc-view-slice.ts',
      '--- a/production/src/store/doc-view-slice/doc-view-slice.ts',
      '+++ b/production/src/store/doc-view-slice/doc-view-slice.ts',
      '@@ -1,3 +1,6 @@',
      ' export const slice = {',
      '+function updateDossierBulk(dossierData) {',
      '+  state.executionTime = dossierData.executionTime',
      '+}',
    ].join('\n'))

    await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()
    await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    const templateSha = createHash('sha256')
      .update(readFileSync(join(runDir, 'qa-plan-coverage-boilerplate.md')))
      .digest('hex')
    write(join(runDir, 'qa_plan_final.md'), livePlan(featureId, templateSha, families))
    await expect(runPhaseV5Generate('phase_v5_draft', featureId, runDir)).resolves.toBeUndefined()

    const plan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    const automation = plan.slice(plan.indexOf('## Automation suggestions'))
    expect(plan.indexOf('## Journey Synthesis Table')).toBeLessThan(plan.indexOf('## Automation suggestions'))
    expect(automation).toContain('### Unit-coverage suggestions')
    expect(automation).toContain('### E2e-coverage suggestions')
    expect(automation).toContain('production/src/store/doc-view-slice/doc-view-slice.ts')
    expect(automation).toContain('updateDossierBulk')
    expect(automation).toContain('Library-Report')
    expect(automation).not.toMatch(/\* <P\d+>/)
    expect(JSON.stringify(readJson(join(runDir, 'plan_validation.json')))).not.toMatch(/Automation/)
  })

  it('fans a >10-subcategory Core Functional Flows outline out to qa-outline-section-drafter through the spawn manifest (#965)', async () => {
    const featureId = 'WRAP-FANOUT'
    const families = ['jira', 'github']
    const { runDir } = productionRunDir(featureId)
    await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()
    const cff = Array.from({ length: 11 }, (_, i) => ({ layer: 'Core Functional Flows', title: `Flow ${i + 1}`, intent: 'i', evidence: [] }))
    const outline = buildOutlineMarkdown({ featureId, evidence: [], proposal: cleanProposal({ subcategories: [{ layer: 'EndToEnd', title: 'Journey', intent: 'j', evidence: [] }, ...cff] }) })
    write(join(runDir, 'plan_outline.md'), outline)
    const task = readJson(join(runDir, 'task.json'))
    writeJson(join(runDir, 'task.json'), { ...task, plan_outline: { path: join(runDir, 'plan_outline.md'), sha256: createHash('sha256').update(outline).digest('hex') } })

    const signal = await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    expect(signal.manifestPath).toBe(join(runDir, 'drafts', 'outline_parts', '.orch-phase_v5_draft-parts-manifest.json'))
    const { requests } = readJson(signal.manifestPath)
    expect(requests).toHaveLength(11)
    expect(new Set(requests.map((r) => r.dispatch.agentName))).toEqual(new Set(['qa-outline-section-drafter']))
    expect(requests.every((r) => r.dispatch.args.output_file.startsWith(join(runDir, 'drafts', 'outline_parts', '')))).toBe(true)
  })

  it('does not import recorded verify or compare on the live wrap path', () => {
    const generatorDir = join(dirname(fileURLToPath(import.meta.url)), '../../lib/generator')
    const files = readdirSync(generatorDir).filter((name) => name.endsWith('.mjs'))
    for (const name of files) {
      const source = readFileSync(join(generatorDir, name), 'utf8')
      expect(source, name).not.toMatch(/verification\.mjs|comparison\.mjs|verifyExperiment|compareTrial/)
    }
  })
})
