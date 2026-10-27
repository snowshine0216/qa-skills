import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { parseArgs } from '../../lib/cli/parseArgs.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { promoteDraft } from '../../lib/analyze/promoteDraft.mjs'
import { normalizationDraftPath } from '../../lib/analyze/planNormalization.mjs'
import { automationRequirementsPath, contractDraftPath, contractPath } from '../../lib/contract/paths.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const CONFIG = loadAuthorConfig()
const TEXT = 'Feature plan\nOpen the report\nThe updated grid is displayed\n'

describe('frozen supplied-plan contract boundary', () => {
  let dir, parsed, task, contract
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'wdio-frozen-contract-'))
    const planPath = join(dir, 'plan.md')
    writeFileSync(planPath, TEXT)
    parsed = parseArgs(['BCIN-9122', '--qa-plan', planPath, '--automation-user', 'eligible'], CONFIG)
    task = (await confirmInputs({ task: defaultTask(parsed.feature, parsed), parsed, runDir: dir })).task
    contract = structuredClone(loadContractFixture('v2-actionable'))
    contract.requirements[0].source_kind = 'plan'
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  const normalization = (requirements = contract.requirements) => ({
    plan_sha256: task.plan_input.text_sha256,
    requirements,
    source_refs: requirements.map(row => ({
      requirement_id: row.id, start_line: 1, end_line: 3, quote: TEXT.trimEnd(),
    })),
    gaps: [],
  })

  async function promote(draft = contract, normalized = normalization()) {
    await writeJsonAtomic(normalizationDraftPath(dir), normalized)
    await writeJsonAtomic(contractDraftPath(dir), draft)
    return promoteDraft({ runDir: dir, feature: parsed.feature })
  }

  it('rejects empty normalization for an otherwise valid executable source contract without publishing', async () => {
    const result = await promote(contract, normalization([]))

    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/at least one normalized source requirement/i)
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
    expect(await readJson(contractPath(dir))).toBeNull()
    expect(await readJson(contractDraftPath(dir))).toEqual(contract)
    expect(existsSync(contractPath(dir))).toBe(false)
  })

  it('rejects a source requirement added to the contract but omitted from normalization', async () => {
    const draft = structuredClone(contract)
    const invented = { ...draft.requirements[0], id: 'req_aaaaaaa2', source_kind: 'qpo_sidecar', title: 'Unnormalized source' }
    draft.requirements.push(invented)
    draft.selected_cases[0].source_requirement_ids.push(invented.id)
    draft.coverage_map.push({ ...draft.coverage_map[0], requirement_id: invented.id })

    const result = await promote(draft)

    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/absent from frozen normalization/i)
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
    expect(await readJson(contractPath(dir))).toBeNull()
  })

  it('rejects conflicting duplicate contract requirement IDs before ID lookup can hide them', async () => {
    const draft = structuredClone(contract)
    draft.requirements.push({ ...draft.requirements[0], title: 'Conflicting duplicate source' })

    const result = await promote(draft)

    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/contract requirement ids must be unique/i)
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
    expect(await readJson(contractPath(dir))).toBeNull()
  })

  it('allows an operator-request supplement alongside unchanged normalized source', async () => {
    const draft = structuredClone(contract)
    const supplement = { ...draft.requirements[0], id: 'operator-request-05', source_kind: 'operator_request', title: 'Operator supplement' }
    draft.requirements.push(supplement)
    draft.coverage_map.push({ requirement_id: supplement.id, disposition: 'deferred', case_ids: [], evidence_refs: [],
      rationale: 'No deterministic fixture is available yet.' })

    const normalized = normalization()
    const result = await promote(draft, normalized)

    expect(result.ok).toBe(true)
    expect(await readJson(automationRequirementsPath(dir))).toMatchObject(normalized)
    expect(await readJson(contractPath(dir))).toEqual(result.value)
  })

  it('returns an explicit planning gap with empty normalized requirements', async () => {
    const gap = { ...normalization([]), gaps: ['No deterministic fixture is available.'] }
    const result = await promote({ outcome: 'planning_gap' }, gap)

    expect(result).toEqual({ ok: false, gap: true, errors: ['Planning gap: No deterministic fixture is available.'] })
    expect(await readJson(automationRequirementsPath(dir))).toBeNull()
    expect(await readJson(contractPath(dir))).toBeNull()
  })
})
