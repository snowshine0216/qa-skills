import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OrchestratorSpawnSignal } from "../../lib/spawnAgents.mjs"
import { runPhaseV5Generate } from "../../lib/generator/runPhaseV5Generate.mjs"
import { buildOutlineMarkdown } from "../../lib/outline/outlineMarkdown.mjs"
import { cleanProposal } from "../outline/fixtures.mjs"
import { lensIds } from "../../../benchmarks/dynamic-template-v5/test/fixtures.mjs"
import {
  LIBRARY_REPORT_MATRIX,
  pr1655Row,
  traceabilityTable,
} from "../changeImpact/fixtures/traceabilityTable.mjs"
import { write, writeJson, readJson, liveBrief, livePlan, listTree, productionRunDir, catchSpawn } from "./fixtures/v5Wrap.mjs"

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
})
