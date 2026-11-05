import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { confirmInputs } from '../../lib/inputs/confirmInputs.mjs'
import { parseArgs } from '../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'
import { seedQaRun } from './fixtures/qaRun.mjs'

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-author-input-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('accepts approved passed detailed cases and their explicit or referenced objects', async () => {
  const fixture = seedQaRun(root)
  const parsed = parseArgs([fixture.feature, '--qa-run', fixture.qaRun,
    '--automation-user', 'eligible'], loadAuthorConfig())
  const result = await confirmInputs({ task: defaultTask(fixture.feature, parsed),
    parsed, feature: fixture.feature, mainRoot: root, runDir: root })
  expect(result.missing).toEqual([])
  expect(result.task.qa_run).toBe(fixture.qaRun)
  const extract = await readJson(e2eSuggestionsExtractPath(root))
  expect(extract.selected_cases).toHaveLength(1)
  expect(extract.selected_cases[0]).toMatchObject({
    source_case: { id: 'TC-01', priority: 'P0', surface: 'Library Report', mode: 'authoring',
      pre: 'signed in as `usr_ob_author`; `RPT_OB_CORE` open in authoring.' },
    objects: ['RPT_OB_CORE', 'FLD_OB_MIXED', 'usr_ob_author'],
  })
  expect(extract.selected_cases[0].source_case.steps).toHaveLength(3)
  expect(extract.selected_cases[0].source_case.rawBlock).toContain('→ The newest object is first')
  expect(extract.selected_cases[0].test_objects[1]).toMatchObject({
    kind: 'folder', status: 'to-create', usedBy: 'TC-01, TC-02, TC-04, TC-09' })
})

async function confirmFixture(fixture, feature = fixture.feature) {
  const parsed = parseArgs([feature, '--qa-run', fixture.qaRun,
    '--automation-user', 'eligible'], loadAuthorConfig())
  return confirmInputs({ task: defaultTask(feature, parsed), parsed, feature,
    mainRoot: root, runDir: root })
}

it.each(['', '[ ]', 'true', 'unapproved'])('refuses approval %j', async approve => {
  const fixture = seedQaRun(root, { approve })
  expect((await confirmFixture(fixture)).missing.join(' ')).toContain('no approved actionable')
})

it.each([
  ['plan approval', 'plan', 'Status: approved', 'Status: detailed', 'plan must be approved'],
  ['passed result', 'results', '| TC-01 | P0 | E2E / Object selection journey | pass |',
    '| TC-01 | P0 | E2E / Object selection journey | fail |', 'must have a pass result'],
  ['automate decision', 'plan', 'authoring; automate: yes)', 'authoring; automate: no: manual)', 'must be automate: yes'],
  ['detailed steps', 'plan', '##### TC-01', '- TC-01', 'requires a detailed case block'],
  ['feature identity', 'plan', 'Jira: BCIN-8171', 'Jira: OTHER-1', 'does not match feature'],
  ['plan target', 'results', '../../test-plan.md', '../../../test-plan.md', 'plan link must resolve to the configured feature/test-plan.md'],
])('refuses invalid %s', async (_label, document, before, after, problem) => {
  const fixture = seedQaRun(root)
  writeFileSync(document === 'plan' ? fixture.planPath : fixture.resultsPath,
    fixture[document].replace(before, after))
  expect((await confirmFixture(fixture)).missing.join(' ')).toContain(problem)
})

it('skips completed rows and accepts another approved row in document order', async () => {
  const fixture = seedQaRun(root)
  writeFileSync(fixture.resultsPath, fixture.results
    .replace('| yes | |', '| yes | tests/wdio/done.spec.js |')
    .replace("| Parent sort comes back after opening an attribute's children | | |",
      "| Parent sort comes back after opening an attribute's children | [x] | |"))
  expect((await confirmFixture(fixture)).missing).toEqual([])
  expect((await readJson(e2eSuggestionsExtractPath(root))).selected_cases.map(item => item.source_case.id))
    .toEqual(['TC-03'])
})

it('rejects a plan symlink outside its feature', async () => {
  const fixture = seedQaRun(root)
  const other = join(root, 'other.md')
  writeFileSync(other, fixture.plan)
  unlinkSync(fixture.planPath)
  symlinkSync(other, fixture.planPath)
  expect((await confirmFixture(fixture)).missing.join(' ')).toContain('outside feature folder')
})

it('retains its run identity on resume and rejects replacing it', async () => {
  const fixture = seedQaRun(root)
  const first = await confirmFixture(fixture)
  const parsed = parseArgs([fixture.feature, '--resume'], loadAuthorConfig())
  expect((await confirmInputs({ task: first.task, parsed, feature: fixture.feature, runDir: root })).missing)
    .toEqual([])
  await expect(confirmInputs({ task: first.task, parsed: { ...parsed, qaRun: join(root, 'elsewhere') },
    feature: fixture.feature, runDir: root })).rejects.toThrow('first persisted value wins')
})

it('keeps the original selection on resume and permits downstream stages after Spec writeback', async () => {
  const fixture = seedQaRun(root)
  const first = await confirmFixture(fixture)
  const original = await readJson(e2eSuggestionsExtractPath(root))
  writeFileSync(fixture.resultsPath, fixture.results.replace('| yes | |', '| yes | tests/wdio/done.spec.js |')
    .replace("| Parent sort comes back after opening an attribute's children | | |",
      "| Parent sort comes back after opening an attribute's children | yes | |"))
  const parsed = parseArgs([fixture.feature, '--resume'], loadAuthorConfig())
  const result = await confirmInputs({ task: { ...first.task, stages: { author: { status: 'completed' } } },
    parsed, feature: fixture.feature, runDir: root })
  expect(result.missing).toEqual([])
  expect(await readJson(e2eSuggestionsExtractPath(root))).toEqual(original)
})

it('feeds golden cases with setup-only steps into the existing v2 promotion seam', async () => {
  const fixture = seedQaRun(root, { approve: '' })
  writeFileSync(fixture.resultsPath, fixture.results.replace(
    "| Parent sort comes back after opening an attribute's children | | |",
    "| Parent sort comes back after opening an attribute's children | yes | |"))
  expect((await confirmFixture(fixture)).missing).toEqual([])
  const { automationRequirementsPath, contractDraftPath } = await import('../../lib/contract/paths.mjs')
  const { loadContractFixture } = await import('../contract/loadFixture.mjs')
  const { writeJsonAtomic } = await import('../../../../../lib/json-io.mjs')
  const { promoteDraft } = await import('../../lib/analyze/promoteDraft.mjs')
  const { requirements } = await readJson(automationRequirementsPath(root))
  expect(requirements[0].steps).toEqual([{
    action: 'Sort by Owner, ascending. Note the top row.\nOpen the child list of attribute `Category`, then go back.',
    expected: 'Owner is still ascending, the same top row shows, and there is no second sort.',
  }])
  const contract = structuredClone(loadContractFixture('v2-actionable'))
  contract.requirements = requirements
  contract.selected_cases[0].source_requirement_ids = [requirements[0].id]
  contract.coverage_map[0].requirement_id = requirements[0].id
  await writeJsonAtomic(contractDraftPath(root), contract)
  expect(await promoteDraft({ runDir: root })).toMatchObject({ ok: true })
})

it('refuses an action after the final explicit outcome instead of inventing an oracle', async () => {
  const fixture = seedQaRun(root)
  writeFileSync(fixture.planPath, fixture.plan.replace('#### Developer parity',
    '4. Change another setting.\n\n#### Developer parity'))
  expect((await confirmFixture(fixture)).missing.join(' ')).toContain('no following explicit expected result')
})
