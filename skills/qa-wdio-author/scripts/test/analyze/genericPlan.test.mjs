import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic, readJson } from '../../../../../lib/json-io.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { parseArgs } from '../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { driveAnalyze } from '../../lib/analyze/driveAnalyze.mjs'
import { promoteDraft } from '../../lib/analyze/promoteDraft.mjs'
import { contractDraftPath, contractPath, automationRequirementsPath } from '../../lib/contract/paths.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const CONFIG = loadAuthorConfig()
const TEXT = 'BCIN-9416_01\nAlter a report filter in authoring mode and execute the report\nThe grid changes and Last Updated remains a valid timestamp\n'
describe('generic plan analysis and contract promotion', () => {
  let dir, task, parsed, fixture
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'wdio-generic-analyze-'))
    const path = join(dir, 'specific-plan.md')
    writeFileSync(path, TEXT)
    parsed = parseArgs(['BCIN-9122', '--qa-plan', path, '--automation-user', 'eligible'], CONFIG)
    task = (await confirmInputs({ task: defaultTask(parsed.feature, parsed), parsed, runDir: dir })).task
    fixture = structuredClone(loadContractFixture('v2-actionable'))
    fixture.requirements = [{ ...fixture.requirements[0], source_kind: 'plan' }]
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })
  const normalizationPath = () => join(dir, 'context', 'plan_normalization.draft.json')
  const normalization = () => ({
    plan_sha256: task.plan_input.text_sha256,
    requirements: fixture.requirements,
    source_refs: [{ requirement_id: fixture.requirements[0].id, start_line: 1, end_line: 3, quote: TEXT.trimEnd() }],
    gaps: [],
  })
  const drive = () => driveAnalyze({ runDir: dir, runId: 'generic', parsed, task,
    save: async next => { task = next }, checkoutRoot: '/tmp/wdio' })

  it('dispatches whole-plan normalization with frozen source identity and the v2 capability', async () => {
    const result = await drive()
    const prompt = JSON.parse(readFileSync(result.spawn.manifestPath)).requests[0].dispatch.args.task
    expect(prompt).toContain(task.plan_input.text_path)
    expect(prompt).toContain(task.plan_input.text_sha256)
    expect(prompt).toContain('wdio-author-contract/v2')
    expect(prompt).toContain(normalizationPath())
    expect(prompt).toMatch(/whole plan/i)
    expect(prompt).not.toContain('Do not infer `selected_cases` from the whole QA plan')
  })

  it('validates and persists agent normalization, then promotes an executable v2 plan contract', async () => {
    await writeJsonAtomic(normalizationPath(), normalization())
    await writeJsonAtomic(contractDraftPath(dir), fixture)
    const result = await drive()
    expect(result.halt).toBeUndefined()
    expect(result.task.stages.analyze.status).toBe('completed')
    expect(await readJson(automationRequirementsPath(dir))).toMatchObject(normalization())
    expect(await readJson(contractPath(dir))).toMatchObject({ version: 'wdio-author-contract/v2' })
  })

  it('rejects fabricated source references and never promotes the draft', async () => {
    const invalid = normalization()
    invalid.source_refs[0].quote = 'Invented requirement outside the source'
    await writeJsonAtomic(normalizationPath(), invalid)
    await writeJsonAtomic(contractDraftPath(dir), fixture)
    const result = await promoteDraft({ runDir: dir, feature: parsed.feature })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/source reference/i)
    expect(existsSync(contractPath(dir))).toBe(false)
  })

  it('rejects a v3 draft for a generic capability even with a plausible fabricated digest', async () => {
    await writeJsonAtomic(normalizationPath(), normalization())
    await writeJsonAtomic(contractDraftPath(dir), { ...fixture, version: 'wdio-author-contract/v3', clarification_sha256: 'a'.repeat(64) })
    const result = await promoteDraft({ runDir: dir, feature: parsed.feature })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/capability.*version/i)
  })

  it('rejects selected procedures that drop source actions or expectations', async () => {
    await writeJsonAtomic(normalizationPath(), normalization())
    fixture.selected_cases[0].procedure.steps = [{ action: 'Unrelated operation', expected: 'Unrelated result' }]
    await writeJsonAtomic(contractDraftPath(dir), fixture)
    const result = await promoteDraft({ runDir: dir, feature: parsed.feature })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/source action.*expectation/i)
    expect(existsSync(contractPath(dir))).toBe(false)
  })

  it('requires a separate procedure step for each repeated source action', async () => {
    const repeated = structuredClone(fixture.requirements[0].steps[0])
    fixture.requirements[0].steps = [repeated, { ...repeated }]
    await writeJsonAtomic(normalizationPath(), normalization())
    await writeJsonAtomic(contractDraftPath(dir), fixture)

    const result = await promoteDraft({ runDir: dir, feature: parsed.feature })

    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/source action.*expectation/i)
    expect(existsSync(contractPath(dir))).toBe(false)
  })

  it('accepts repeated source actions only when procedure steps preserve both copies', async () => {
    const repeated = structuredClone(fixture.requirements[0].steps[0])
    fixture.requirements[0].steps = [repeated, { ...repeated }]
    fixture.selected_cases[0].procedure.steps = [
      { action: 'Open the report', expected: 'The report is ready' },
      repeated,
      { ...repeated },
    ]
    await writeJsonAtomic(normalizationPath(), normalization())
    await writeJsonAtomic(contractDraftPath(dir), fixture)

    const result = await promoteDraft({ runDir: dir, feature: parsed.feature })

    expect(result.ok).toBe(true)
  })

  it('keeps source ordering while allowing extra setup steps before the source actions', async () => {
    const [first] = fixture.requirements[0].steps
    const second = { action: 'Open the report results', expected: 'The updated grid is displayed' }
    fixture.requirements[0].steps = [first, second]
    fixture.selected_cases[0].procedure.steps = [
      { action: 'Sign in as an authorized operator', expected: 'The library home page is displayed' },
      first,
      second,
    ]
    await writeJsonAtomic(normalizationPath(), normalization())
    await writeJsonAtomic(contractDraftPath(dir), fixture)

    const result = await promoteDraft({ runDir: dir, feature: parsed.feature })

    expect(result.ok).toBe(true)
    fixture.selected_cases[0].procedure.steps = [second, first]
    await writeJsonAtomic(contractDraftPath(dir), fixture)
    expect((await promoteDraft({ runDir: dir, feature: parsed.feature })).ok).toBe(false)
  })

  it('cannot invent executable steps for a source requirement with no action/expectation pairs', async () => {
    fixture.requirements[0].steps = []
    await writeJsonAtomic(normalizationPath(), normalization())
    await writeJsonAtomic(contractDraftPath(dir), fixture)
    const result = await promoteDraft({ runDir: dir, feature: parsed.feature })
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(/no explicit action/)
  })

  it('returns analysis feedback for malformed normalization JSON or rows', async () => {
    await writeJsonAtomic(contractDraftPath(dir), fixture)
    writeFileSync(normalizationPath(), '{broken')
    expect((await promoteDraft({ runDir: dir, feature: parsed.feature })).ok).toBe(false)
    await writeJsonAtomic(normalizationPath(), { ...normalization(), requirements: [null] })
    expect((await promoteDraft({ runDir: dir, feature: parsed.feature })).ok).toBe(false)
  })

  it('reports zero automatable cases as a planning gap without an executable contract', async () => {
    await writeJsonAtomic(normalizationPath(), { ...normalization(), gaps: ['Manual visual exploration needs a deterministic oracle.'] })
    await writeJsonAtomic(contractDraftPath(dir), { outcome: 'planning_gap' })
    const result = await drive()
    expect(result.spawn).toBeUndefined()
    expect(result.halt).toMatch(/planning gap/i)
    expect(result.halt).not.toMatch(/inputs-unconfirmed/)
    expect(readFileSync(join(dir, 'halt_analyze.md'), 'utf8')).toContain('deterministic oracle')
    expect(existsSync(contractPath(dir))).toBe(false)
  })
})
