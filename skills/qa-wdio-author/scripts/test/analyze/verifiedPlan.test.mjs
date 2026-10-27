import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import { planSha256 } from '../../../../qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
import { defaultTask, saveState } from '../../lib/pipeline/runState.mjs'
import { fillPlannerTask } from '../../lib/analyze/fillPlannerTask.mjs'
import { promoteDraft } from '../../lib/analyze/promoteDraft.mjs'
import { contractDraftPath } from '../../lib/contract/paths.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

describe('verified clarification capability', () => {
  let dir, task, fixture, text
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'wdio-verified-plan-'))
    fixture = structuredClone(loadContractFixture('v3-actionable'))
    text = 'First open shows a stamp\nOpen the catalog item the first time\nThe stamp is a valid timestamp\n'
    const plan = join(dir, 'custom-plan.md')
    writeFileSync(plan, text)
    const sidecar = JSON.parse(readFileSync(new URL('../inputs/fixtures/qpo-sidecar-mixed.json', import.meta.url)))
    sidecar.plan_sha256 = planSha256(text)
    sidecar.requirements[0].steps[0].claim_keys = ['clk_widget_1']
    await writeJsonAtomic(join(dir, 'qa_automation_requirements.json'), sidecar)
    const closure = buildClarificationClosure({ featureId: 'FEAT-1', planSha256: planSha256(text), claims: [], now: '2026-09-03T12:00:00Z' })
    await writeJsonAtomic(join(dir, 'qa_clarification_closure.json'), closure)
    const parsed = { feature: 'FEAT-1', qaPlan: plan, automationUser: 'eligible' }
    task = (await confirmInputs({ task: defaultTask('FEAT-1'), parsed, runDir: dir })).task
    await writeJsonAtomic(join(dir, 'context', 'plan_normalization.draft.json'), {
      plan_sha256: task.plan_input.text_sha256, requirements: fixture.requirements,
      source_refs: [{ requirement_id: 'req_aaaaaaa1', start_line: 1, end_line: 3, quote: text.trimEnd() }], gaps: [],
    })
    await writeJsonAtomic(contractDraftPath(dir), fixture)
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('uses one verified v3 digest in task, run, planner and promotion', async () => {
    expect(task.plan_input.contract_schema_version).toBe('wdio-author-contract/v3')
    expect(task.plan_input.clarification_sha256).toBe(fixture.clarification_sha256)
    await saveState(dir, { task, run: { contract_schema_version: 'wdio-author-contract/v2' } })
    const run = await readJson(join(dir, 'run.json'))
    expect(run.plan_input).toEqual(task.plan_input)
    expect(run.contract_schema_version).toBe('wdio-author-contract/v3')
    const prompt = fillPlannerTask({ planInput: task.plan_input })
    expect(prompt).toContain('wdio-author-contract/v3')
    expect(prompt).toContain(fixture.clarification_sha256)
    expect((await promoteDraft({ runDir: dir, feature: 'FEAT-1' })).ok).toBe(true)
  })

  it('accepts a verified-plan planning gap without executable contract fields', async () => {
    const path = join(dir, 'context', 'plan_normalization.draft.json')
    const normalized = await readJson(path)
    await writeJsonAtomic(path, { ...normalized, gaps: ['No deterministic fixture is available.'] })
    await writeJsonAtomic(contractDraftPath(dir), { outcome: 'planning_gap' })
    const result = await promoteDraft({ runDir: dir, feature: 'FEAT-1' })
    expect(result.gap).toBe(true)
    expect(result.errors.join('\n')).toContain('No deterministic fixture')
  })

  it('refuses changed claim expectations even when the contract remains structurally valid', async () => {
    fixture.selected_cases[0].procedure.steps[0].expected = 'Invented expected value'
    await writeJsonAtomic(contractDraftPath(dir), fixture)
    const result = await promoteDraft({ runDir: dir, feature: 'FEAT-1' })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/expected must equal source expected/)
  })
})
