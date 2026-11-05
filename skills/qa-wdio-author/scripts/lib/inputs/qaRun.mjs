import { isDeepStrictEqual } from 'node:util'
import { readAutomationInput } from '../../../../../lib/qa-plans/automation/input.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { UsageError } from '../cli/parseArgs.mjs'
import { automationRequirementsPath, e2eSuggestionsExtractPath } from '../contract/paths.mjs'

const purpose = (item) => `${item.id}: ${item.title}`

export async function consumeQaRun({ task, parsed, feature, planDir, runDir, environments }) {
  if (parsed.qaPlan || (task.qa_plan && !task.qa_run)) {
    throw new UsageError('--qa-run and --qa-plan are mutually exclusive')
  }
  const stamped = applyFirstWins(task, { qa_run: parsed.qaRun }, { environments })
  try {
    const prior = task.qa_run && runDir ? await readJson(e2eSuggestionsExtractPath(runDir), null) : null
    const previous = persistedSelection(prior, task)
    const input = await readAutomationInput({ runDir: stamped.qa_run, feature, planDir,
      allowCompleted: Boolean(previous), caseIds: previous?.map(item => item.source_case.id) })
    if (previous) {
      assertUnchangedSource(previous, input)
      await ensureRequirements(runDir, input)
    } else if (runDir) await persistInput(runDir, input)
    return { task: { ...stamped, qa_plan: input.plan.filePath }, errors: [],
      planText: input.selected.map(item => item.case.rawBlock).join('\n') }
  } catch (error) {
    return { task: stamped, errors: [error.message] }
  }
}

function persistedSelection(prior, task) {
  if (prior === null && !task.qa_plan) return null
  const selected = prior?.selected_cases
  if (!Array.isArray(selected) || !selected.length
    || !selected.every(item => typeof item?.source_case?.id === 'string' && Array.isArray(item.test_objects))) {
    throw new Error('persisted source selection is incomplete; start a new author run')
  }
  return selected
}

async function persistInput(runDir, input) {
  const selected_cases = input.selected.map(({ case: item, objects }) => ({
    purpose: purpose(item), objects: objects.map(object => object.object),
    source_case: item, test_objects: objects,
  }))
  const requirements = sourceRequirements(input)
  await writeJsonAtomic(e2eSuggestionsExtractPath(runDir), { selected_cases, skips: [] })
  await writeJsonAtomic(automationRequirementsPath(runDir), { requirements })
}

function sourceRequirements(input) {
  return input.selected.map(({ case: item }) => ({
    id: item.id, source_kind: 'operator_request',
    title: purpose(item), priority: item.priority,
    targets: [{ surface: item.surface, mode: item.mode }],
    steps: requirementSteps(item),
  }))
}

async function ensureRequirements(runDir, input) {
  const path = automationRequirementsPath(runDir)
  const expected = { requirements: sourceRequirements(input) }
  const current = await readJson(path, null).catch(error => {
    if (error instanceof SyntaxError) return null
    throw error
  })
  if (!isDeepStrictEqual(current, expected)) await writeJsonAtomic(path, expected)
}

function assertUnchangedSource(previous, input) {
  const current = input.selected.map(({ case: source_case, objects: test_objects }) => ({ source_case, test_objects }))
  const original = previous.map(({ source_case, test_objects }) => ({ source_case, test_objects }))
  if (JSON.stringify(current) !== JSON.stringify(original)) {
    throw new Error('approved source cases or objects changed; start a new author run')
  }
}

function requirementSteps(item) {
  const grouped = item.steps.reduce(({ rows, pending }, step) => {
    const actions = [...pending, step.text]
    if (!step.expected.length) return { rows, pending: actions }
    return { rows: [...rows, { action: actions.join('\n'), expected: step.expected.join('\n') }], pending: [] }
  }, { rows: [], pending: [] })
  if (grouped.pending.length) {
    throw new Error(`${item.id} has an action with no following explicit expected result`)
  }
  return grouped.rows
}
