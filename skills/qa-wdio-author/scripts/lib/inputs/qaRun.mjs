import { readAutomationInput } from '../../../../../lib/qa-plans/automation/input.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { UsageError } from '../cli/parseArgs.mjs'
import { automationRequirementsPath, e2eSuggestionsExtractPath } from '../contract/paths.mjs'

const purpose = (item) => `${item.id}: ${item.title}`

export async function consumeQaRun({ task, parsed, feature, runDir, environments }) {
  if (parsed.qaPlan || (task.qa_plan && !task.qa_run)) {
    throw new UsageError('--qa-run and --qa-plan are mutually exclusive')
  }
  const stamped = applyFirstWins(task, { qa_run: parsed.qaRun }, { environments })
  try {
    const prior = task.qa_run && runDir ? await readJson(e2eSuggestionsExtractPath(runDir), null) : null
    const previous = prior?.selected_cases
    const input = await readAutomationInput({ runDir: stamped.qa_run, feature,
      allowCompleted: Boolean(previous), caseIds: previous?.map(item => item.source_case.id) })
    if (previous) assertUnchangedSource(previous, input)
    else if (runDir) await persistInput(runDir, input)
    return { task: { ...stamped, qa_plan: input.plan.filePath }, errors: [],
      planText: input.selected.map(item => item.case.rawBlock).join('\n') }
  } catch (error) {
    return { task: stamped, errors: [error.message] }
  }
}

async function persistInput(runDir, input) {
  const selected_cases = input.selected.map(({ case: item, objects }) => ({
    purpose: purpose(item), objects: objects.map(object => object.object),
    source_case: item, test_objects: objects,
  }))
  const requirements = input.selected.map(({ case: item }) => ({
    id: item.id, source_kind: 'operator_request',
    title: purpose(item), priority: item.priority,
    targets: [{ surface: item.surface, mode: item.mode }],
    steps: requirementSteps(item),
  }))
  await writeJsonAtomic(e2eSuggestionsExtractPath(runDir), { selected_cases, skips: [] })
  await writeJsonAtomic(automationRequirementsPath(runDir), { requirements })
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
