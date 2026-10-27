import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { planSha256 } from '../../../../qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { parseArgs } from '../../lib/cli/parseArgs.mjs'
import { promoteDraft } from '../../lib/analyze/promoteDraft.mjs'
import { automationRequirementsPath, contractDraftPath, contractPath } from '../../lib/contract/paths.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const CONFIG = loadAuthorConfig()
const SOURCE_TEXT = 'First open shows a stamp\nOpen the catalog item the first time\nThe stamp is a valid timestamp\n'
const SOURCE_STEP = { action: 'Open the catalog item the first time', expected: 'The stamp is a valid timestamp' }

describe('QPO sidecar source procedure promotion', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'wdio-qpo-sidecar-promotion-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  async function promoteWith(procedureSteps) {
    const planPath = join(dir, 'sidecar-plan.md')
    writeFileSync(planPath, SOURCE_TEXT)
    const sidecar = JSON.parse(readFileSync(new URL('../inputs/fixtures/qpo-sidecar-mixed.json', import.meta.url)))
    sidecar.plan_sha256 = planSha256(SOURCE_TEXT)
    writeFileSync(join(dir, 'qa_automation_requirements.json'), JSON.stringify(sidecar))
    const parsed = parseArgs(['FEAT-1', '--qa-plan', planPath, '--automation-user', 'eligible'], CONFIG)
    const intake = await confirmInputs({ task: defaultTask('FEAT-1', parsed), parsed, runDir: dir })
    const source = intake.task.plan_input.enrichment.requirements[0]
    const requirement = { ...source, steps: source.steps.map(({ action, expected }) => ({ action, expected })) }
    const contract = structuredClone(loadContractFixture('v2-actionable'))
    contract.head = 'codex/feat-1-report-sql-view'
    contract.ci.head = contract.head
    contract.requirements = [requirement]
    contract.coverage_map[0].requirement_id = requirement.id
    contract.selected_cases[0].source_requirement_ids = [requirement.id]
    contract.selected_cases[0].procedure.steps = procedureSteps
    await writeJsonAtomic(join(dir, 'context', 'plan_normalization.draft.json'), {
      plan_sha256: intake.task.plan_input.text_sha256,
      requirements: [requirement],
      source_refs: [{ requirement_id: requirement.id, start_line: 1, end_line: 3, quote: SOURCE_TEXT.trimEnd() }],
      gaps: [],
    })
    await writeJsonAtomic(contractDraftPath(dir), contract)
    return { intake, requirement, result: await promoteDraft({ runDir: dir, feature: 'FEAT-1' }) }
  }

  it('rejects unrelated procedure content while preserving optional sidecar source identity', async () => {
    const { intake, requirement, result } = await promoteWith([
      { action: 'Open unrelated report', expected: 'Unrelated grid' },
    ])

    expect(intake.missing).toEqual([])
    expect(intake.task.plan_input.contract_schema_version).toBe('wdio-author-contract/v2')
    expect(intake.task.plan_input.clarification_sha256).toBeUndefined()
    expect(existsSync(join(dir, 'qa_clarification_closure.json'))).toBe(false)
    expect(requirement.source_kind).toBe('qpo_sidecar')
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/source action.*expectation/i)
    expect(await readJson(automationRequirementsPath(dir), null)).toBeNull()
    expect(existsSync(contractPath(dir))).toBe(false)
  })

  it('promotes a procedure that preserves the retained sidecar action and expected result', async () => {
    const { requirement, result } = await promoteWith([SOURCE_STEP])

    expect(requirement.source_kind).toBe('qpo_sidecar')
    expect(result.ok).toBe(true)
    expect(existsSync(contractPath(dir))).toBe(true)
  })
})
